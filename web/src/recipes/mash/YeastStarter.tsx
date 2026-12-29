import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/errors';
import { FIELDS } from '../../../../sozlesme/istemci/typescript/src/katalog';
import { StateView } from '../../kit/StateView/StateView';
import {
  calculateYeastStarter,
  listYeasts,
  type Ingredient,
  type StarterMethod,
  type YeastStarterPlan,
  type YeastStarterRequest,
} from './starterApi';
import {
  DescList,
  Detail,
  FieldSet,
  Form,
  HeaderCell,
  Heading,
  Input,
  Label,
  List,
  ListItem,
  Option,
  PlainTable,
  SelectBox,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableRow,
  Term,
} from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

export interface YeastStarterLabels {
  title: string;
  intro: string;
  yeast: string;
  yeastPlaceholder: string;
  noYeasts: string;
  yeastsError: string;
  loadingYeasts: string;
  packs: string;
  cellsPerPack: string;
  cellsPerPackHint: string;
  packagedOn: string;
  method: string;
  methods: Record<StarterMethod, string>;
  volume: string;
  og: string;
  targetCells: string;
  optional: string;
  calculate: string;
  calculating: string;
  viability: string;
  requiredCells: string;
  totalDme: string;
  steps: string;
  step: string;
  stepVolume: string;
  stepDme: string;
  stepCells: string;
  warnings: string;
  /** Text of the warning codes of the server (`no_starter_needed`, `target_not_reached`). */
  warningTexts: Record<string, string>;
  invalid: string;
  forbidden: string;
  error: string;
  /** Unit text: litres, grams and billion cells. */
  unitLitres: string;
  unitGrams: string;
  unitBillionCells: string;
}

export interface YeastStarterProps {
  workspaceId: string;
  labels: YeastStarterLabels;
  locale: 'tr' | 'en';
  /** Today in the user's time zone, as YYYY-MM-DD. Tests set it. */
  today?: string;
}

const METHODS: StarterMethod[] = ['stir_plate', 'shaken', 'still'];

type Yeasts = { kind: 'loading' } | { kind: 'ready'; items: Ingredient[] } | { kind: 'error' };

type Result =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'ready'; plan: YeastStarterPlan }
  | { kind: 'error'; status: number | null };

function localToday(): string {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function numberOrNull(value: string): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** E13 yeast starter part, bound into the mash screen (owner decision 2026-12-12). */
export function YeastStarter({ workspaceId, labels, locale, today }: YeastStarterProps) {
  const id = useId();
  const [yeasts, setYeasts] = useState<Yeasts>({ kind: 'loading' });
  const [yeastId, setYeastId] = useState('');
  const [packs, setPacks] = useState('1');
  const [packagedOn, setPackagedOn] = useState(() => today ?? localToday());
  const [method, setMethod] = useState<StarterMethod>('stir_plate');
  const [volume, setVolume] = useState('');
  const [og, setOg] = useState('');
  const [target, setTarget] = useState('');
  const [cellsPerPack, setCellsPerPack] = useState('');
  const [result, setResult] = useState<Result>({ kind: 'idle' });
  /** Number of input changes. A response counts only when its revision is current. */
  const revision = useRef(0);
  const number = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }),
    [locale],
  );

  useEffect(() => {
    const controller = new AbortController();
    listYeasts(workspaceId, controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) setYeasts({ kind: 'ready', items: page.items });
      },
      () => {
        if (!controller.signal.aborted) setYeasts({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId]);

  /**
   * Drop the plan of the last calculation and make a pending answer obsolete.
   * An error message stays on screen until the next submit.
   */
  function invalidatePlan() {
    revision.current += 1;
    setResult((current) =>
      current.kind === 'ready' || current.kind === 'pending' ? { kind: 'idle' } : current,
    );
  }

  const selected =
    yeasts.kind === 'ready' ? yeasts.items.find((item) => item.id === yeastId) : undefined;
  /**
   * The library has no usable cell count for this yeast (absent, or 0 or less): the user reads it
   * from the package.
   */
  const stored = (selected?.detail as Record<string, unknown> | undefined)?.total_cells_billion;
  const needsCells = selected !== undefined && !(typeof stored === 'number' && stored > 0);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (result.kind === 'pending' || yeastId === '') return;
    const body: YeastStarterRequest = {
      yeast_id: yeastId,
      quantity: Math.max(0, Math.trunc(numberOrNull(packs) ?? 0)),
      packaged_on: packagedOn,
      method,
      volume_l: numberOrNull(volume),
      og_sg: numberOrNull(og),
      target_cells_billion: numberOrNull(target),
      ...(needsCells ? { cells_per_pack_billion: numberOrNull(cellsPerPack) } : {}),
    };
    const requestRevision = revision.current;
    setResult({ kind: 'pending' });
    try {
      const plan = await calculateYeastStarter(workspaceId, body);
      if (revision.current === requestRevision) setResult({ kind: 'ready', plan });
    } catch (error) {
      if (revision.current === requestRevision) {
        setResult({ kind: 'error', status: error instanceof ApiError ? error.status : null });
      }
    }
  }

  const errorText =
    result.kind !== 'error'
      ? null
      : result.status === 403
        ? labels.forbidden
        : result.status === 400 || result.status === 422
          ? labels.invalid
          : labels.error;

  return (
    <section className="mash-starter" aria-labelledby={`${id}-title`}>
      <Heading level={2} id={`${id}-title`}>
        {labels.title}
      </Heading>
      <p>{labels.intro}</p>
      {yeasts.kind === 'loading' && <StateView kind="loading" title={labels.loadingYeasts} />}
      {yeasts.kind === 'error' && <p role="alert">{labels.yeastsError}</p>}
      {yeasts.kind === 'ready' && yeasts.items.length === 0 && (
        <StateView kind="empty" title={labels.noYeasts} />
      )}
      {yeasts.kind === 'ready' && yeasts.items.length > 0 && (
        <Form className="mash-editor" onSubmit={(event) => void submit(event)}>
          <FieldSet disabled={result.kind === 'pending'}>
            <div className="mash-editor__fields">
              <Label>
                {labels.yeast}
                <SelectBox
                  required
                  value={yeastId}
                  onChange={(event) => {
                    invalidatePlan();
                    setYeastId(event.target.value);
                    // The count belongs to the package of one yeast.
                    setCellsPerPack('');
                  }}
                >
                  <Option value="">{labels.yeastPlaceholder}</Option>
                  {yeasts.items.map((yeast) => (
                    <Option key={yeast.id} value={yeast.id}>
                      {yeast.manufacturer ? `${yeast.name} · ${yeast.manufacturer}` : yeast.name}
                    </Option>
                  ))}
                </SelectBox>
              </Label>
              <Label>
                {labels.packs}
                <Input
                  type="number"
                  min="1"
                  step="1"
                  required
                  value={packs}
                  onChange={(event) => {
                    invalidatePlan();
                    setPacks(event.target.value);
                  }}
                />
              </Label>
              {needsCells && (
                <Label>
                  {labels.cellsPerPack}
                  <Input
                    type="number"
                    min="0"
                    max={FIELDS['yeast.cells_per_pack_billion'].max}
                    step="any"
                    required
                    value={cellsPerPack}
                    aria-describedby={`${id}-cells-hint`}
                    onChange={(event) => {
                      invalidatePlan();
                      setCellsPerPack(event.target.value);
                    }}
                  />
                </Label>
              )}
              <Label>
                {labels.packagedOn}
                <Input
                  type="date"
                  required
                  value={packagedOn}
                  onChange={(event) => {
                    invalidatePlan();
                    setPackagedOn(event.target.value);
                  }}
                />
              </Label>
              <Label>
                {labels.method}
                <SelectBox
                  value={method}
                  onChange={(event) => {
                    invalidatePlan();
                    setMethod(event.target.value as StarterMethod);
                  }}
                >
                  {METHODS.map((value) => (
                    <Option key={value} value={value}>
                      {labels.methods[value]}
                    </Option>
                  ))}
                </SelectBox>
              </Label>
              <Label>
                {labels.volume}
                <Input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={volume}
                  onChange={(event) => {
                    invalidatePlan();
                    setVolume(event.target.value);
                  }}
                />
              </Label>
              <Label>
                {labels.og}
                <Input
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={og}
                  onChange={(event) => {
                    invalidatePlan();
                    setOg(event.target.value);
                  }}
                />
              </Label>
              <Label>
                {`${labels.targetCells} (${labels.optional})`}
                <Input
                  type="number"
                  min="0"
                  step="any"
                  value={target}
                  onChange={(event) => {
                    invalidatePlan();
                    setTarget(event.target.value);
                  }}
                />
              </Label>
            </div>
            {needsCells && <p id={`${id}-cells-hint`}>{labels.cellsPerPackHint}</p>}
            <div className="mash-editor__actions">
              <Button variant="secondary" type="submit" isDisabled={yeastId === ''}>
                {result.kind === 'pending' ? labels.calculating : labels.calculate}
              </Button>
            </div>
          </FieldSet>
        </Form>
      )}
      {errorText && <p role="alert">{errorText}</p>}
      {result.kind === 'ready' && (
        <div className="mash-starter__result" aria-live="polite">
          <DescList className="mash-starter__metrics">
            <div>
              <Term>{labels.viability}</Term>
              <Detail>{`${number.format(result.plan.viability_pct)}\u00A0%`}</Detail>
            </div>
            <div>
              <Term>{labels.requiredCells}</Term>
              <Detail>{`${number.format(result.plan.required_cells_billion)}\u00A0${labels.unitBillionCells}`}</Detail>
            </div>
            <div>
              <Term>{labels.totalDme}</Term>
              <Detail>{`${number.format(result.plan.total_dme_g)}\u00A0${labels.unitGrams}`}</Detail>
            </div>
          </DescList>
          {result.plan.steps.length > 0 && (
            <div className="mash-starter__scroll">
              <PlainTable>
                <TableCaption>{labels.steps}</TableCaption>
                <TableHead>
                  <TableRow>
                    <HeaderCell scope="col">{labels.step}</HeaderCell>
                    <HeaderCell scope="col">{labels.stepVolume}</HeaderCell>
                    <HeaderCell scope="col">{labels.stepDme}</HeaderCell>
                    <HeaderCell scope="col">{labels.stepCells}</HeaderCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {result.plan.steps.map((step, index) => (
                    <TableRow key={index}>
                      <HeaderCell scope="row">{index + 1}</HeaderCell>
                      <TableCell>{`${number.format(step.volume_l)}\u00A0${labels.unitLitres}`}</TableCell>
                      <TableCell>{`${number.format(step.dme_g)}\u00A0${labels.unitGrams}`}</TableCell>
                      <TableCell>{`${number.format(step.expected_cells_billion)}\u00A0${labels.unitBillionCells}`}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </PlainTable>
            </div>
          )}
          {result.plan.warnings.length > 0 && (
            <section aria-label={labels.warnings}>
              <Heading level={3}>{labels.warnings}</Heading>
              <List>
                {result.plan.warnings.map((warning) => (
                  <ListItem key={warning}>{labels.warningTexts[warning] ?? warning}</ListItem>
                ))}
              </List>
            </section>
          )}
        </div>
      )}
    </section>
  );
}
