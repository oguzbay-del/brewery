import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { ApiError, type ApiFieldIssue } from '../../api/errors';
import { Button, Callout, StateView } from '../../kit';
import {
  countStock,
  listStockLots,
  receiveStock,
  type StockLot,
  type StockMovementResult,
  type StockUnit,
  type StockWarning,
} from './api';
import './receiving.css';
import {
  FieldSet,
  Form,
  Heading,
  Input,
  Label,
  Option,
  SelectBox,
} from '../../kit/Elements/Elements';

export interface StockIngredientOption {
  id: string;
  name: string;
}

export interface StockReceivingLabels {
  title: string;
  receiptTitle: string;
  countTitle: string;
  ingredient: string;
  selectIngredient: string;
  quantity: string;
  unit: string;
  units: Record<StockUnit, string>;
  lotCode: string;
  stockLot: string;
  selectLot: string;
  lotOption: (lot: StockLot) => string;
  currentStock: (lot: StockLot) => string;
  receive: string;
  count: string;
  retry: string;
  loading: string;
  loadError: string;
  noLots: string;
  noIngredients: string;
  denied: string;
  readOnly: string;
  staleWorkspace: string;
  changeWorkspace: string;
  conflict: string;
  alreadyCommitted: string;
  refresh: string;
  newOperation: string;
  validation: string;
  validationErrors: (issues: ApiFieldIssue[]) => string[];
  invalidQuantity: string;
  error: string;
  submitting: string;
  completed: string;
  receiptResult: (result: StockMovementResult) => string;
  countResult: (result: StockMovementResult) => string;
  negativeStock: (warning: StockWarning) => string;
}

export interface StockReceivingProps {
  workspaceId: string;
  canWrite: boolean;
  ingredients: StockIngredientOption[];
  labels: StockReceivingLabels;
  onSaved: (result: StockMovementResult) => void;
  onWorkspaceStale: () => void;
}

type LotLoad =
  | { kind: 'loading' }
  | { kind: 'error' | 'staleWorkspace' | 'denied' | 'readOnly' }
  | { kind: 'ready'; lots: StockLot[] };

type SubmitState =
  | 'idle'
  | 'submitting'
  | 'error'
  | 'validation'
  | 'invalidQuantity'
  | 'conflict'
  | 'alreadyCommitted'
  | 'staleWorkspace'
  | 'denied'
  | 'readOnly'
  | 'success';

interface Intent<T> {
  signature: string;
  body: T;
  key: string;
}

export default function StockReceiving(props: StockReceivingProps) {
  return <StockReceivingInstance key={props.workspaceId} {...props} />;
}

function StockReceivingInstance({
  workspaceId,
  canWrite,
  ingredients,
  labels,
  onSaved,
  onWorkspaceStale,
}: StockReceivingProps) {
  const id = useId();
  const [load, setLoad] = useState<LotLoad>({ kind: 'loading' });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    listStockLots(workspaceId, controller.signal).then(
      (lots) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', lots });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: loadError(error) });
      },
    );
    return () => controller.abort();
  }, [workspaceId, reload]);

  function refreshLots() {
    setReload((value) => value + 1);
  }

  function retryLots() {
    setLoad({ kind: 'loading' });
    refreshLots();
  }

  function handleSaved(result: StockMovementResult) {
    refreshLots();
    onSaved(result);
  }

  return (
    <section className="stock-receiving" aria-labelledby={`${id}-title`}>
      <Heading level={1} id={`${id}-title`}>
        {labels.title}
      </Heading>
      {load.kind === 'loading' && <StateView kind="loading" title={labels.loading} />}
      {load.kind === 'error' && (
        <StateView
          kind="error"
          title={labels.loadError}
          action={
            <Button variant="secondary" onPress={retryLots}>
              {labels.retry}
            </Button>
          }
        />
      )}
      {load.kind === 'staleWorkspace' && (
        <Callout
          tone="warning"
          title={labels.staleWorkspace}
          action={
            <Button variant="secondary" onPress={onWorkspaceStale}>
              {labels.changeWorkspace}
            </Button>
          }
        />
      )}
      {(load.kind === 'denied' || load.kind === 'readOnly') && (
        <Callout tone="warning" title={labels[load.kind]} />
      )}
      {load.kind === 'ready' && (
        <>
          {!canWrite && <Callout tone="warning" title={labels.readOnly} />}
          <ReceiptForm
            workspaceId={workspaceId}
            canWrite={canWrite && ingredients.length > 0}
            ingredients={ingredients}
            labels={labels}
            onSaved={handleSaved}
            onRefresh={refreshLots}
            onWorkspaceStale={onWorkspaceStale}
          />
          {ingredients.length === 0 && <Callout tone="info" title={labels.noIngredients} />}
          {load.lots.length === 0 ? (
            <StateView kind="empty" title={labels.noLots} />
          ) : (
            <CountForm
              workspaceId={workspaceId}
              canWrite={canWrite}
              lots={load.lots}
              labels={labels}
              onSaved={handleSaved}
              onRefresh={refreshLots}
              onWorkspaceStale={onWorkspaceStale}
            />
          )}
        </>
      )}
    </section>
  );
}

interface OperationFormProps {
  workspaceId: string;
  canWrite: boolean;
  labels: StockReceivingLabels;
  onSaved: (result: StockMovementResult) => void;
  onRefresh: () => void;
  onWorkspaceStale: () => void;
}

function ReceiptForm({
  workspaceId,
  canWrite,
  ingredients,
  labels,
  onSaved,
  onRefresh,
  onWorkspaceStale,
}: OperationFormProps & { ingredients: StockIngredientOption[] }) {
  const id = useId();
  const [ingredientId, setIngredientId] = useState('');
  const [quantity, setQuantity] = useState('');
  const [unit, setUnit] = useState<StockUnit>('kg');
  const [lotCode, setLotCode] = useState('');
  const [state, setState] = useState<SubmitState>('idle');
  const [issues, setIssues] = useState<ApiFieldIssue[]>([]);
  const [invalidQuantity, setInvalidQuantity] = useState(false);
  const [result, setResult] = useState<StockMovementResult | null>(null);
  const intent = useRef<Intent<Parameters<typeof receiveStock>[1]> | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || inFlight.current || submitBlocked(state)) return;
    const amount = Number(quantity);
    if (!Number.isFinite(amount) || amount <= 0) {
      setInvalidQuantity(true);
      setState('invalidQuantity');
      return;
    }

    const body = {
      ingredient_id: ingredientId,
      quantity: amount,
      unit,
      lot_code: lotCode.trim() || null,
    };
    const currentIntent = getIntent(intent, body);
    if (!currentIntent) {
      setState('alreadyCommitted');
      return;
    }
    inFlight.current = true;
    setState('submitting');
    setIssues([]);
    setInvalidQuantity(false);
    let saved: StockMovementResult;
    try {
      saved = await receiveStock(workspaceId, currentIntent.body, currentIntent.key);
    } catch (error) {
      if (!mounted.current) {
        inFlight.current = false;
        return;
      }
      const failure = submitError(error);
      if (isConfirmedValidationRejection(error)) intent.current = null;
      setIssues(error instanceof ApiError ? error.errors : []);
      setState(failure);
      inFlight.current = false;
      return;
    }
    inFlight.current = false;
    if (!mounted.current) return;
    setResult(saved);
    setState('success');
    onSaved(saved);
  }

  function changed() {
    if (state === 'validation' || state === 'invalidQuantity') setState('idle');
    setIssues([]);
    setInvalidQuantity(false);
  }

  function startNewOperation() {
    intent.current = null;
    setIngredientId('');
    setQuantity('');
    setUnit('kg');
    setLotCode('');
    setResult(null);
    setIssues([]);
    setInvalidQuantity(false);
    setState('idle');
    onRefresh();
  }

  return (
    <section className="stock-receiving-card" aria-labelledby={`${id}-title`}>
      <Heading level={2} id={`${id}-title`}>
        {labels.receiptTitle}
      </Heading>
      <Form onSubmit={(event) => void submit(event)}>
        <FieldSet disabled={!canWrite || fieldsLocked(state)}>
          <Label htmlFor={`${id}-ingredient`}>{labels.ingredient}</Label>
          <SelectBox
            id={`${id}-ingredient`}
            value={ingredientId}
            onChange={(event) => {
              if (fieldsLocked(state)) return;
              setIngredientId(event.target.value);
              changed();
            }}
            required
          >
            <Option value="">{labels.selectIngredient}</Option>
            {ingredients.map((ingredient) => (
              <Option key={ingredient.id} value={ingredient.id}>
                {ingredient.name}
              </Option>
            ))}
          </SelectBox>
          <Label htmlFor={`${id}-quantity`}>{labels.quantity}</Label>
          <Input
            id={`${id}-quantity`}
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            value={quantity}
            aria-invalid={invalidQuantity}
            aria-describedby={invalidQuantity ? `${id}-quantity-error` : undefined}
            onChange={(event) => {
              if (fieldsLocked(state)) return;
              setQuantity(event.target.value);
              changed();
            }}
            required
          />
          {invalidQuantity && (
            <span id={`${id}-quantity-error`} className="stock-receiving-error">
              {labels.invalidQuantity}
            </span>
          )}
          <Label htmlFor={`${id}-unit`}>{labels.unit}</Label>
          <SelectBox
            id={`${id}-unit`}
            value={unit}
            onChange={(event) => {
              if (fieldsLocked(state)) return;
              setUnit(event.target.value as StockUnit);
              changed();
            }}
            required
          >
            {(['kg', 'l', 'count'] as const).map((value) => (
              <Option key={value} value={value}>
                {labels.units[value]}
              </Option>
            ))}
          </SelectBox>
          <Label htmlFor={`${id}-lot-code`}>{labels.lotCode}</Label>
          <Input
            id={`${id}-lot-code`}
            value={lotCode}
            onChange={(event) => {
              if (fieldsLocked(state)) return;
              setLotCode(event.target.value);
              changed();
            }}
          />
        </FieldSet>
        <Feedback
          state={state}
          issues={issues}
          result={result}
          resultText={labels.receiptResult}
          labels={labels}
          onRefresh={onRefresh}
          onNewOperation={startNewOperation}
          onWorkspaceStale={onWorkspaceStale}
        />
        <Button variant="primary" type="submit" isDisabled={!canWrite || submitBlocked(state)}>
          {submitLabel(state, labels.receive, labels.retry)}
        </Button>
      </Form>
    </section>
  );
}

function CountForm({
  workspaceId,
  canWrite,
  lots,
  labels,
  onSaved,
  onRefresh,
  onWorkspaceStale,
}: OperationFormProps & { lots: StockLot[] }) {
  const id = useId();
  const [lotId, setLotId] = useState(lots[0]?.id ?? '');
  const [quantity, setQuantity] = useState('');
  const [state, setState] = useState<SubmitState>('idle');
  const [issues, setIssues] = useState<ApiFieldIssue[]>([]);
  const [invalidQuantity, setInvalidQuantity] = useState(false);
  const [result, setResult] = useState<StockMovementResult | null>(null);
  const intent = useRef<Intent<{ lotId: string; quantity: number }> | null>(null);
  const inFlight = useRef(false);
  const mounted = useRef(false);
  const selectedLot = lots.find((lot) => lot.id === lotId);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || inFlight.current || submitBlocked(state) || !selectedLot) return;
    const amount = Number(quantity);
    if (!Number.isFinite(amount) || amount < 0) {
      setInvalidQuantity(true);
      setState('invalidQuantity');
      return;
    }

    const intentBody = { lotId: selectedLot.id, quantity: amount };
    const currentIntent = getIntent(intent, intentBody);
    if (!currentIntent) {
      setState('alreadyCommitted');
      return;
    }
    inFlight.current = true;
    setState('submitting');
    setIssues([]);
    setInvalidQuantity(false);
    let saved: StockMovementResult;
    try {
      saved = await countStock(
        workspaceId,
        currentIntent.body.lotId,
        currentIntent.body.quantity,
        currentIntent.key,
      );
    } catch (error) {
      if (!mounted.current) {
        inFlight.current = false;
        return;
      }
      const failure = submitError(error);
      if (isConfirmedValidationRejection(error)) intent.current = null;
      setIssues(error instanceof ApiError ? error.errors : []);
      setState(failure);
      inFlight.current = false;
      return;
    }
    inFlight.current = false;
    if (!mounted.current) return;
    setResult(saved);
    setState('success');
    onSaved(saved);
  }

  function changed() {
    if (state === 'validation' || state === 'invalidQuantity') setState('idle');
    setIssues([]);
    setInvalidQuantity(false);
  }

  function startNewOperation() {
    intent.current = null;
    setQuantity('');
    setResult(null);
    setIssues([]);
    setInvalidQuantity(false);
    setState('idle');
    onRefresh();
  }

  return (
    <section className="stock-receiving-card" aria-labelledby={`${id}-title`}>
      <Heading level={2} id={`${id}-title`}>
        {labels.countTitle}
      </Heading>
      <Form onSubmit={(event) => void submit(event)}>
        <FieldSet disabled={!canWrite || fieldsLocked(state)}>
          <Label htmlFor={`${id}-lot`}>{labels.stockLot}</Label>
          <SelectBox
            id={`${id}-lot`}
            value={lotId}
            onChange={(event) => {
              if (fieldsLocked(state)) return;
              setLotId(event.target.value);
              changed();
            }}
            required
          >
            {lots.map((lot) => (
              <Option key={lot.id} value={lot.id}>
                {labels.lotOption(lot)}
              </Option>
            ))}
          </SelectBox>
          {selectedLot && (
            <p className="stock-receiving-current">{labels.currentStock(selectedLot)}</p>
          )}
          <Label htmlFor={`${id}-quantity`}>{labels.quantity}</Label>
          <Input
            id={`${id}-quantity`}
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            value={quantity}
            aria-invalid={invalidQuantity}
            aria-describedby={invalidQuantity ? `${id}-quantity-error` : undefined}
            onChange={(event) => {
              if (fieldsLocked(state)) return;
              setQuantity(event.target.value);
              changed();
            }}
            required
          />
          {invalidQuantity && (
            <span id={`${id}-quantity-error`} className="stock-receiving-error">
              {labels.invalidQuantity}
            </span>
          )}
        </FieldSet>
        <Feedback
          state={state}
          issues={issues}
          result={result}
          resultText={labels.countResult}
          labels={labels}
          onRefresh={onRefresh}
          onNewOperation={startNewOperation}
          onWorkspaceStale={onWorkspaceStale}
        />
        <Button
          variant="secondary"
          type="submit"
          isDisabled={!canWrite || submitBlocked(state) || !selectedLot}
        >
          {submitLabel(state, labels.count, labels.retry)}
        </Button>
      </Form>
    </section>
  );
}

interface FeedbackProps {
  state: SubmitState;
  issues: ApiFieldIssue[];
  result: StockMovementResult | null;
  resultText: (result: StockMovementResult) => string;
  labels: StockReceivingLabels;
  onRefresh: () => void;
  onNewOperation: () => void;
  onWorkspaceStale: () => void;
}

function Feedback({
  state,
  issues,
  result,
  resultText,
  labels,
  onRefresh,
  onNewOperation,
  onWorkspaceStale,
}: FeedbackProps) {
  if (state === 'success' && result) {
    return (
      <>
        <Callout
          tone="success"
          title={labels.completed}
          action={
            <Button variant="secondary" type="button" onClick={onNewOperation}>
              {labels.newOperation}
            </Button>
          }
        >
          {resultText(result)}
        </Callout>
        {result.warnings
          .filter((warning) => warning.kind === 'negative_stock')
          .map((warning) => (
            <Callout
              key={`${warning.ingredient_id}-${warning.lot_id ?? 'ingredient'}`}
              tone="warning"
              title={labels.negativeStock(warning)}
            />
          ))}
      </>
    );
  }
  if (state === 'submitting') return <p role="status">{labels.submitting}</p>;
  if (state === 'denied' || state === 'readOnly') {
    return <Callout tone="warning" title={labels[state]} />;
  }
  if (state === 'staleWorkspace') {
    return (
      <Callout
        tone="warning"
        title={labels.staleWorkspace}
        action={
          <Button variant="secondary" type="button" onClick={onWorkspaceStale}>
            {labels.changeWorkspace}
          </Button>
        }
      />
    );
  }
  if (state === 'alreadyCommitted') {
    return (
      <Callout
        tone="warning"
        title={labels.alreadyCommitted}
        action={
          <Button variant="secondary" type="button" onClick={onRefresh}>
            {labels.refresh}
          </Button>
        }
      />
    );
  }
  if (state === 'conflict') return <Callout tone="error" title={labels.conflict} />;
  if (state === 'validation') {
    return (
      <Callout tone="error" title={labels.validation}>
        {labels.validationErrors(issues).map((message, index) => (
          <p key={`${index}-${message}`}>{message}</p>
        ))}
      </Callout>
    );
  }
  if (state === 'error') return <Callout tone="error" title={labels.error} />;
  return null;
}

function getIntent<T>(ref: { current: Intent<T> | null }, body: T): Intent<T> | null {
  const signature = JSON.stringify(body);
  if (ref.current === null) {
    ref.current = { signature, body, key: crypto.randomUUID() };
  }
  if (ref.current.signature !== signature) return null;
  return ref.current;
}

function loadError(
  error: unknown,
): Extract<LotLoad, { kind: 'error' | 'staleWorkspace' | 'denied' | 'readOnly' }>['kind'] {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return error.code === 'entitlement_required' ? 'readOnly' : 'denied';
    }
    if (error.status === 404 || error.status === 410 || error.status === 412) {
      return 'staleWorkspace';
    }
  }
  return 'error';
}

function submitError(
  error: unknown,
): Extract<
  SubmitState,
  | 'error'
  | 'validation'
  | 'conflict'
  | 'alreadyCommitted'
  | 'staleWorkspace'
  | 'denied'
  | 'readOnly'
> {
  if (error instanceof ApiError) {
    if (error.status === 403) {
      return error.code === 'entitlement_required' ? 'readOnly' : 'denied';
    }
    if (error.status === 422 && String(error.code) === 'validation_failed') return 'validation';
    if (error.status === 422 && String(error.code) === 'idempotency_mismatch') {
      return 'alreadyCommitted';
    }
    if (
      error.status === 409 &&
      error.errors.some(
        (issue) => issue.field === 'Idempotency-Key' && issue.code === 'work_already_committed',
      )
    ) {
      return 'alreadyCommitted';
    }
    if (error.status === 404 || error.status === 410 || error.status === 412) {
      return 'staleWorkspace';
    }
    if (error.status === 409) return 'conflict';
  }
  return 'error';
}

function isConfirmedValidationRejection(error: unknown): boolean {
  return error instanceof ApiError && error.status === 422 && error.code === 'validation_failed';
}

function fieldsLocked(state: SubmitState): boolean {
  return (
    state === 'submitting' ||
    state === 'error' ||
    state === 'conflict' ||
    state === 'success' ||
    state === 'alreadyCommitted' ||
    state === 'staleWorkspace' ||
    state === 'denied' ||
    state === 'readOnly'
  );
}

function submitBlocked(state: SubmitState): boolean {
  return (
    state === 'submitting' ||
    state === 'success' ||
    state === 'alreadyCommitted' ||
    state === 'staleWorkspace' ||
    state === 'denied' ||
    state === 'readOnly'
  );
}

function submitLabel(state: SubmitState, primary: string, retry: string): string {
  return state === 'error' || state === 'validation' || state === 'conflict' ? retry : primary;
}
