/**
 * Start batch (E46). The form sends `batch_create`
 * (`POST /v1/workspaces/{workspace_id}/batches`) and adds nothing to the request
 * body: the server calculates the batch quantities. With the stock module on, a second
 * action sends `shopping_from_recipe`: the server makes the missing items.
 */
import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/errors';
import { Button, Callout, StateView } from '../../kit';
import { useModuleAccess } from '../../modules/ModulesProvider';
import { startShoppingText, type StartShoppingText } from '../text';
import {
  createBatch,
  listVersions,
  shoppingFromRecipe,
  type Batch,
  type NewBatch,
  type RecipeVersion,
  type ShoppingResult,
} from './api';
import './start.css';
import {
  FieldSet,
  Form,
  Heading,
  Input,
  Label,
  List,
  ListItem,
  Option,
  SelectBox,
  TextLink,
} from '../../kit/Elements/Elements';

export interface StartBatchLabels {
  title: string;
  version: string;
  versionNumber: (number: number) => string;
  name: string;
  plannedDate: string;
  targetVolume: string;
  invalidVolume: string;
  create: string;
  retry: string;
  loading: string;
  empty: string;
  loadError: string;
  denied: string;
  readOnly: string;
  conflict: string;
  workCommitted: string;
  error: string;
  submitting: string;
  created: string;
}

export interface StartBatchFormProps {
  workspaceId: string;
  recipeId: string;
  canWrite: boolean;
  labels: StartBatchLabels;
  onCreated: (batch: Batch) => void;
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' | 'denied' | 'readOnly' }
  | { kind: 'ready'; versions: RecipeVersion[] };
type SubmitState =
  | 'idle'
  | 'submitting'
  | 'error'
  | 'validation'
  | 'conflict'
  | 'versionRejected'
  | 'workCommitted'
  | 'denied'
  | 'readOnly'
  | 'created';
type Intent = { body: NewBatch; key: string };
/** `input` is the version and volume of the request. A result for other values does not show. */
type ShoppingState = { input: string } & (
  | { kind: 'adding' }
  | { kind: 'denied' | 'invalid' | 'error' }
  | { kind: 'done'; result: ShoppingResult }
);

export default function StartBatchForm(props: StartBatchFormProps) {
  return (
    <StartBatchFormInstance key={JSON.stringify([props.workspaceId, props.recipeId])} {...props} />
  );
}

function StartBatchFormInstance({
  workspaceId,
  recipeId,
  canWrite,
  labels,
  onCreated,
}: StartBatchFormProps) {
  const id = useId();
  const [load, setLoad] = useState<LoadState>({ kind: 'loading' });
  const [reload, setReload] = useState(0);
  const [selected, setSelected] = useState('');
  const [name, setName] = useState('');
  const [plannedDate, setPlannedDate] = useState('');
  const [volume, setVolume] = useState('');
  const [invalidVolume, setInvalidVolume] = useState(false);
  const [submit, setSubmit] = useState<SubmitState>('idle');
  const intent = useRef<Intent | null>(null);
  const inFlight = useRef(false);
  const shoppingLabels = startShoppingText();
  const stockAccess = useModuleAccess('stock');
  const [shopping, setShopping] = useState<ShoppingState | null>(null);
  const shoppingInFlight = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    listVersions(workspaceId, recipeId, controller.signal).then(
      (versions) => {
        if (controller.signal.aborted) return;
        // The server starts a batch from an approved or a released version (#1837).
        const approved = versions.filter(
          (version) => version.status === 'approved' || version.status === 'released',
        );
        setSelected(approved[0]?.id ?? '');
        setLoad({ kind: 'ready', versions: approved });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: accessError(error) ?? 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, recipeId, reload]);

  /** The volume of the form. `null` shows the field error. */
  function readVolume(): { value: number | undefined } | null {
    const value = volume === '' ? undefined : Number(volume);
    if (value !== undefined && (!Number.isFinite(value) || value <= 0)) {
      setInvalidVolume(true);
      return null;
    }
    return { value };
  }

  const shoppingInput = JSON.stringify([selected, volume]);

  async function addToShoppingList() {
    if (!canWrite || shoppingInFlight.current) return;
    const target = readVolume();
    if (!target) return;
    const input = shoppingInput;
    shoppingInFlight.current = true;
    setShopping({ input, kind: 'adding' });
    try {
      const result = await shoppingFromRecipe(workspaceId, selected, target.value);
      if (mounted.current) setShopping({ input, kind: 'done', result });
    } catch (error) {
      const status = error instanceof ApiError ? error.status : null;
      const kind = status === 403 ? 'denied' : status === 422 ? 'invalid' : 'error';
      if (mounted.current) setShopping({ input, kind });
    }
    shoppingInFlight.current = false;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      !canWrite ||
      inFlight.current ||
      submit === 'created' ||
      submit === 'versionRejected' ||
      submit === 'workCommitted' ||
      submit === 'denied' ||
      submit === 'readOnly' ||
      load.kind !== 'ready' ||
      !load.versions.some((version) => version.id === selected)
    )
      return;
    const target = readVolume();
    if (!target) return;
    const targetVolume = target.value;
    inFlight.current = true;
    setSubmit('submitting');
    let batch: Batch;
    try {
      if (!intent.current) {
        intent.current = {
          key: crypto.randomUUID(),
          body: {
            recipe_version_id: selected,
            ...(name.trim() ? { name: name.trim() } : {}),
            ...(plannedDate ? { planned_date: plannedDate } : {}),
            ...(targetVolume !== undefined ? { target_volume_l: targetVolume } : {}),
          },
        };
      }
      batch = await createBatch(workspaceId, intent.current.body, intent.current.key);
    } catch (error) {
      if (mounted.current) {
        const access = accessError(error);
        const validation =
          error instanceof ApiError && error.status === 422 && error.code === 'validation_failed';
        if (validation) {
          intent.current = null;
        }
        const rejected =
          error instanceof ApiError &&
          error.status === 409 &&
          error.errors.some(
            (issue) =>
              issue.field === '/recipe_version_id' && issue.code === 'version_not_approved',
          );
        const workCommitted =
          error instanceof ApiError &&
          error.status === 409 &&
          error.errors.some(
            (issue) => issue.field === 'Idempotency-Key' && issue.code === 'work_already_committed',
          );
        setSubmit(
          access ??
            (validation
              ? 'validation'
              : workCommitted
                ? 'workCommitted'
                : rejected
                  ? 'versionRejected'
                  : error instanceof ApiError && error.status === 409
                    ? 'conflict'
                    : 'error'),
        );
      }
      inFlight.current = false;
      return;
    }
    if (mounted.current) {
      setSubmit('created');
      onCreated(batch);
    }
  }

  const locked = !canWrite || (submit !== 'idle' && submit !== 'validation');
  const access = !canWrite
    ? 'readOnly'
    : submit === 'denied' || submit === 'readOnly'
      ? submit
      : null;

  return (
    <section className="start-batch" aria-labelledby={`${id}-title`}>
      <Heading level={2} id={`${id}-title`}>
        {labels.title}
      </Heading>
      {access && <Callout tone="warning" title={labels[access]} />}
      {load.kind === 'loading' && <StateView kind="loading" title={labels.loading} />}
      {load.kind === 'error' && (
        <StateView
          kind="error"
          title={labels.loadError}
          action={
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                setLoad({ kind: 'loading' });
                setReload((value) => value + 1);
              }}
            >
              {labels.retry}
            </Button>
          }
        />
      )}
      {(load.kind === 'denied' || load.kind === 'readOnly') && (
        <Callout tone="warning" title={labels[load.kind]} />
      )}
      {load.kind === 'ready' && load.versions.length === 0 && (
        <StateView kind="empty" title={labels.empty} />
      )}
      {load.kind === 'ready' && load.versions.length > 0 && (
        <Form onSubmit={(event) => void handleSubmit(event)}>
          <FieldSet disabled={locked}>
            <Label htmlFor={`${id}-version`}>{labels.version}</Label>
            <SelectBox
              id={`${id}-version`}
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
              required
            >
              {load.versions.map((version) => (
                <Option key={version.id} value={version.id}>
                  {labels.versionNumber(version.number)}
                </Option>
              ))}
            </SelectBox>
            <Label htmlFor={`${id}-name`}>{labels.name}</Label>
            <Input
              id={`${id}-name`}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
            <Label htmlFor={`${id}-date`}>{labels.plannedDate}</Label>
            <Input
              id={`${id}-date`}
              type="date"
              value={plannedDate}
              onChange={(event) => setPlannedDate(event.target.value)}
            />
            <Label htmlFor={`${id}-volume`}>{labels.targetVolume}</Label>
            <Input
              id={`${id}-volume`}
              type="number"
              min="0"
              step="any"
              value={volume}
              aria-invalid={invalidVolume}
              aria-describedby={invalidVolume ? `${id}-volume-error` : undefined}
              onChange={(event) => {
                setVolume(event.target.value);
                setInvalidVolume(false);
              }}
            />
            {invalidVolume && <span id={`${id}-volume-error`}>{labels.invalidVolume}</span>}
          </FieldSet>
          {(submit === 'error' || submit === 'validation' || submit === 'conflict') && (
            <Callout tone="error" title={submit === 'conflict' ? labels.conflict : labels.error} />
          )}
          {submit === 'versionRejected' && (
            <Callout
              tone="error"
              title={labels.conflict}
              action={
                <Button
                  variant="secondary"
                  type="button"
                  onClick={() => {
                    intent.current = null;
                    setSubmit('idle');
                    setLoad({ kind: 'loading' });
                    setReload((value) => value + 1);
                  }}
                >
                  {labels.retry}
                </Button>
              }
            />
          )}
          {submit === 'workCommitted' && <Callout tone="warning" title={labels.workCommitted} />}
          {submit === 'submitting' && <p role="status">{labels.submitting}</p>}
          {submit === 'created' && <p role="status">{labels.created}</p>}
          <Button
            variant="primary"
            type="submit"
            isDisabled={
              !canWrite ||
              submit === 'submitting' ||
              submit === 'created' ||
              submit === 'versionRejected' ||
              submit === 'workCommitted' ||
              !!access
            }
          >
            {submit === 'error' || submit === 'validation' || submit === 'conflict'
              ? labels.retry
              : labels.create}
          </Button>
        </Form>
      )}
      {load.kind === 'ready' && load.versions.length > 0 && stockAccess === 'on' && (
        <div className="start-batch__shopping">
          <Button
            variant="secondary"
            isDisabled={!canWrite}
            // Pending, not disabled: the button keeps the keyboard focus during the request.
            isPending={shopping?.kind === 'adding'}
            onPress={() => void addToShoppingList()}
          >
            {shoppingLabels.add}
          </Button>
          <ShoppingOutcome
            state={shopping?.input === shoppingInput ? shopping : null}
            labels={shoppingLabels}
          />
        </div>
      )}
    </section>
  );
}

/** One status region from "adding" to the result, so a screen reader announces the change. */
function ShoppingOutcome({
  state,
  labels,
}: {
  state: ShoppingState | null;
  labels: StartShoppingText;
}) {
  if (!state) return null;
  if (state.kind !== 'adding' && state.kind !== 'done')
    return <Callout tone="error" title={labels[state.kind]} />;
  return (
    <div role="status">
      {state.kind === 'adding' ? (
        <p>{labels.adding}</p>
      ) : (
        <ShoppingSummary result={state.result} labels={labels} />
      )}
    </div>
  );
}

function ShoppingSummary({
  result,
  labels,
}: {
  result: ShoppingResult;
  labels: StartShoppingText;
}) {
  const { items, covered, unlinked } = result;
  return (
    <>
      <p>{labels.added(items.length)}</p>
      <p>{labels.covered(covered.length)}</p>
      {covered.length > 0 && (
        <List>
          {covered.map((line) => (
            <ListItem key={`${line.ingredient_id}-${line.unit}`}>{line.ingredient_name}</ListItem>
          ))}
        </List>
      )}
      <p>{labels.unlinked(unlinked.length)}</p>
      {unlinked.length > 0 && (
        <List>
          {unlinked.map((name, index) => (
            <ListItem key={`${index}-${name}`}>{name}</ListItem>
          ))}
        </List>
      )}
      <TextLink href="#/">{labels.openList}</TextLink>
    </>
  );
}

function accessError(error: unknown): 'denied' | 'readOnly' | null {
  if (!(error instanceof ApiError) || error.status !== 403) return null;
  return error.code === 'entitlement_required' ? 'readOnly' : 'denied';
}
