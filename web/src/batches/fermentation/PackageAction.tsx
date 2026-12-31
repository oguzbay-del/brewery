import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { newUuid } from '../../api/client';
import { ApiError } from '../../api/errors';
import { resolveLocale } from '../../i18n/catalog';
import { Dialog } from '../../kit';
import { Button } from '../../kit/Button/Button';
import { Form, Input, Label, Option, SelectBox } from '../../kit/Elements/Elements';
import {
  createPackagingRun,
  createPackagingRunLine,
  listPackageTypes,
  type PackageType,
} from '../../screens/e22/api';
import { runTool } from '../../tools/api';
import { parseAmount } from '../amounts';
import { getBatch, transitionBatch, type Batch } from '../api';
import { packageText, type PackageText } from '../text';
import './fermentation.css';

interface Props {
  workspaceId: string;
  batchId: string;
  /** True: the production module is on and the user may record a packaging run. */
  countable: boolean;
}

type Container = 'bottle' | 'keg';
type Sugar = 'corn_sugar' | 'table_sugar' | 'dme';

/** The `PackageType.kind` values of each container choice. */
const KINDS: Record<Container, string[]> = { bottle: ['bottle', 'can'], keg: ['keg', 'cask'] };
const SUGARS: Sugar[] = ['corn_sugar', 'table_sugar', 'dme'];

function failureText(cause: unknown, fallback: string, text: PackageText): string {
  const status = cause instanceof ApiError ? cause.status : null;
  if (status === 403) return text.forbidden;
  if (status === 400 || status === 422) return text.rejected;
  return fallback;
}

/** `fermenting` goes through `conditioning`: the server accepts only the next stage. */
async function moveToPackaging(workspaceId: string, batchId: string): Promise<Batch> {
  let batch = await getBatch(workspaceId, batchId);
  if (batch.stage === 'fermenting') {
    batch = await transitionBatch(workspaceId, batchId, 'conditioning', batch.version);
  }
  if (batch.stage !== 'conditioning') return batch;
  return transitionBatch(workspaceId, batchId, 'packaging', batch.version);
}

export default function PackageAction({ workspaceId, batchId, countable }: Props) {
  const text = packageText();
  const id = useId();
  const [stage, setStage] = useState<Batch['stage'] | 'error' | null>(null);
  const [isOpen, setOpen] = useState(false);
  const [container, setContainer] = useState<Container>('bottle');
  const [volume, setVolume] = useState('');
  const [co2, setCo2] = useState('');
  const [temp, setTemp] = useState('');
  const [sugar, setSugar] = useState<Sugar>('corn_sugar');
  const [grams, setGrams] = useState<string | null>(null);
  const [types, setTypes] = useState<PackageType[] | 'error' | null>(null);
  const [typeId, setTypeId] = useState('');
  const [count, setCount] = useState('');
  const [pending, setPending] = useState(false);
  const [runId, setRunId] = useState<string | null>(null);
  const [lineSaved, setLineSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);
  const primingRequest = useRef(0);
  // A repeat with the same values sends the same key, so the server stores one record.
  const keys = useRef<Record<string, string>>({});

  useEffect(() => {
    const controller = new AbortController();
    getBatch(workspaceId, batchId, controller.signal).then(
      (batch) => {
        if (!controller.signal.aborted) setStage(batch.stage);
      },
      () => {
        if (!controller.signal.aborted) setStage('error');
      },
    );
    return () => controller.abort();
  }, [workspaceId, batchId]);

  useEffect(() => {
    if (!countable || !isOpen) return;
    const controller = new AbortController();
    listPackageTypes(workspaceId, controller.signal).then(
      (list) => {
        if (!controller.signal.aborted) setTypes(list.items);
      },
      () => {
        if (!controller.signal.aborted) setTypes('error');
      },
    );
    return () => controller.abort();
  }, [workspaceId, countable, isOpen]);

  if (stage === 'error') return <p role="alert">{text.loadError}</p>;
  if (stage === 'packaging') {
    return (
      <div className="fermentation-package">
        <p role="status">{text.done}</p>
      </div>
    );
  }
  if (stage !== 'fermenting' && stage !== 'conditioning') return null;

  const choices = Array.isArray(types)
    ? types.filter((type) => KINDS[container].includes(type.kind))
    : [];
  const locked = pending || runId !== null;

  /** A changed input makes the shown amount and a running calculation stale. */
  function clearPriming() {
    primingRequest.current += 1;
    setGrams(null);
  }

  async function calculate() {
    const locale = resolveLocale();
    const litres = parseAmount(volume, locale);
    const volumes = parseAmount(co2, locale);
    const celsius = parseAmount(temp, locale);
    setError(null);
    clearPriming();
    if (litres === null || litres <= 0 || volumes === null || celsius === null) {
      setError(text.invalidPriming);
      return;
    }
    const request = primingRequest.current;
    try {
      const result = await runTool(workspaceId, 'carbonation', {
        type: container === 'bottle' ? 'bottle' : 'keg_priming',
        co2_volumes: volumes,
        temp_c: celsius,
        volume_l: litres,
        agent: sugar,
      });
      if (request !== primingRequest.current) return;
      if (typeof result['priming_g'] !== 'number') {
        setError(text.primingError);
        return;
      }
      setGrams(
        new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(result['priming_g']),
      );
    } catch (cause) {
      if (request === primingRequest.current) {
        setError(failureText(cause, text.primingError, text));
      }
    }
  }

  function keyFor(signature: string): string {
    return (keys.current[signature] ??= newUuid());
  }

  /** Stores the run and its count. Returns false when the input is not complete. */
  async function record(): Promise<boolean> {
    if (lineSaved) return true;
    const litres = parseAmount(volume, resolveLocale());
    if (runId === null && (litres === null || litres <= 0)) {
      setError(text.invalidVolume);
      return false;
    }
    if (!choices.some((type) => type.id === typeId)) {
      setError(text.invalidType);
      return false;
    }
    const quantity = /^\d+$/.test(count.trim()) ? Number(count.trim()) : 0;
    if (quantity < 1 || quantity > 10_000) {
      setError(text.invalidCount);
      return false;
    }
    let run = runId;
    if (run === null) {
      const body = { batch_id: batchId, package_type_id: typeId, planned_volume: litres as number };
      const created = await createPackagingRun(workspaceId, body, {
        idempotencyKey: keyFor(JSON.stringify(body)),
      });
      run = created.id;
      setRunId(run);
    }
    await createPackagingRunLine(
      workspaceId,
      run,
      { quantity },
      { idempotencyKey: keyFor(`${run}|${quantity}`) },
    );
    setLineSaved(true);
    return true;
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    let recorded = !countable;
    try {
      if (countable) {
        recorded = await record();
        if (!recorded) return;
      }
      const batch = await moveToPackaging(workspaceId, batchId);
      setOpen(false);
      setStage(batch.stage);
    } catch (cause) {
      setError(failureText(cause, recorded ? text.moveError : text.runError, text));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <div className="fermentation-package">
      <Button variant="secondary" type="button" onClick={() => setOpen(true)}>
        {text.open}
      </Button>
      <Dialog title={text.title} closeLabel={text.cancel} isOpen={isOpen} onOpenChange={setOpen}>
        <Form
          className="fermentation-package__form"
          noValidate
          onSubmit={(event) => void save(event)}
        >
          <Label htmlFor={`${id}-container`}>{text.container}</Label>
          <SelectBox
            id={`${id}-container`}
            value={container}
            disabled={locked}
            onChange={(event) => {
              setContainer(event.target.value as Container);
              setTypeId('');
              clearPriming();
            }}
          >
            <Option value="bottle">{text.bottle}</Option>
            <Option value="keg">{text.keg}</Option>
          </SelectBox>
          <Label htmlFor={`${id}-volume`}>{text.volume}</Label>
          <Input
            id={`${id}-volume`}
            inputMode="decimal"
            value={volume}
            readOnly={locked}
            onChange={(event) => {
              setVolume(event.target.value);
              clearPriming();
            }}
          />
          <Label htmlFor={`${id}-co2`}>{text.co2}</Label>
          <Input
            id={`${id}-co2`}
            inputMode="decimal"
            value={co2}
            onChange={(event) => {
              setCo2(event.target.value);
              clearPriming();
            }}
          />
          <Label htmlFor={`${id}-temp`}>{text.temp}</Label>
          <Input
            id={`${id}-temp`}
            inputMode="decimal"
            value={temp}
            onChange={(event) => {
              setTemp(event.target.value);
              clearPriming();
            }}
          />
          <Label htmlFor={`${id}-sugar`}>{text.sugar}</Label>
          <SelectBox
            id={`${id}-sugar`}
            value={sugar}
            onChange={(event) => {
              setSugar(event.target.value as Sugar);
              clearPriming();
            }}
          >
            {SUGARS.map((value) => (
              <Option key={value} value={value}>
                {text.sugars[value]}
              </Option>
            ))}
          </SelectBox>
          <Button variant="secondary" type="button" onClick={() => void calculate()}>
            {text.calculate}
          </Button>
          {grams !== null && <p role="status">{text.result(grams)}</p>}
          {countable && (
            <>
              <Label htmlFor={`${id}-type`}>{text.packageType}</Label>
              <SelectBox
                id={`${id}-type`}
                value={typeId}
                disabled={locked}
                onChange={(event) => setTypeId(event.target.value)}
              >
                <Option value="">{text.choose}</Option>
                {choices.map((type) => (
                  <Option key={type.id} value={type.id}>
                    {type.name}
                  </Option>
                ))}
              </SelectBox>
              {types === 'error' && <p role="alert">{text.typesError}</p>}
              {Array.isArray(types) && choices.length === 0 && <p>{text.noTypes}</p>}
              <Label htmlFor={`${id}-count`}>{text.count}</Label>
              <Input
                id={`${id}-count`}
                inputMode="numeric"
                value={count}
                readOnly={lineSaved || pending}
                onChange={(event) => setCount(event.target.value)}
              />
              {lineSaved && <p role="status">{text.runSaved}</p>}
            </>
          )}
          {pending && <p role="status">{text.saving}</p>}
          {error !== null && <p role="alert">{error}</p>}
          <Button variant="primary" type="submit" aria-disabled={pending}>
            {text.save}
          </Button>
        </Form>
      </Dialog>
    </div>
  );
}
