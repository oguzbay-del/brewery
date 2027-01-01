import { useEffect, useId, useState, type FormEvent } from 'react';
import { ApiError, type ApiFieldIssue } from '../../api/errors';
import { useTranslate } from '../../i18n/useText';
import { Button, Callout, StateView } from '../../kit';
import {
  correctStock,
  countStock,
  listStockLots,
  receiveStock,
  type StockLot,
  type StockMovementResult,
  type StockUnit,
  type StockWarning,
  type StockWriteResult,
} from './api';
import { NO_RECEIPT_DETAILS, ReceiptDetails, receiptDetails } from './ReceiptDetails';
import { submitBlocked, useStockSubmit, type SubmitState } from './useStockSubmit';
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
  /** Shows the stock correction form (permission `stock.move`). */
  canCorrect?: boolean;
  correctionLotId?: string;
  ingredients: StockIngredientOption[];
  labels: StockReceivingLabels;
  onSaved: (result: StockWriteResult) => void;
  onWorkspaceStale: () => void;
}

type LotLoad =
  | { kind: 'loading' }
  | { kind: 'error' | 'staleWorkspace' | 'denied' | 'readOnly' }
  | { kind: 'ready'; lots: StockLot[] };

export default function StockReceiving(props: StockReceivingProps) {
  return <StockReceivingInstance key={props.workspaceId} {...props} />;
}

function StockReceivingInstance({
  workspaceId,
  canWrite,
  canCorrect = false,
  correctionLotId,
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

  function handleSaved(result: StockWriteResult) {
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
          {canCorrect && load.lots.length > 0 && (
            <CorrectionForm
              workspaceId={workspaceId}
              canWrite={canWrite}
              lots={load.lots}
              initialLotId={correctionLotId}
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
  onSaved: (result: StockWriteResult) => void;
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
  const [details, setDetails] = useState(NO_RECEIPT_DETAILS);
  const { state, issues, invalidQuantity, result, submit, changed, reset } = useStockSubmit<
    Parameters<typeof receiveStock>[1]
  >((body, key) => receiveStock(workspaceId, body, key), onSaved);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite) return;
    void submit(() => {
      const amount = Number(quantity);
      if (!Number.isFinite(amount) || amount <= 0) return null;
      return {
        ingredient_id: ingredientId,
        quantity: amount,
        unit,
        lot_code: details.lotCode.trim() || null,
        ...receiptDetails(details),
      };
    });
  }

  function startNewOperation() {
    reset();
    setIngredientId('');
    setQuantity('');
    setUnit('kg');
    setDetails(NO_RECEIPT_DETAILS);
    onRefresh();
  }

  return (
    <section className="stock-receiving-card" aria-labelledby={`${id}-title`}>
      <Heading level={2} id={`${id}-title`}>
        {labels.receiptTitle}
      </Heading>
      <Form onSubmit={handleSubmit}>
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
          <ReceiptDetails
            lotCodeLabel={labels.lotCode}
            values={details}
            onChange={(next) => {
              if (fieldsLocked(state)) return;
              setDetails(next);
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
  const { state, issues, invalidQuantity, result, submit, changed, reset } = useStockSubmit<{
    lotId: string;
    quantity: number;
  }>((body, key) => countStock(workspaceId, body.lotId, body.quantity, key), onSaved);
  const selectedLot = lots.find((lot) => lot.id === lotId);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || !selectedLot) return;
    void submit(() => {
      const amount = Number(quantity);
      // A count of zero is valid: the lot is empty.
      if (!Number.isFinite(amount) || amount < 0) return null;
      return { lotId: selectedLot.id, quantity: amount };
    });
  }

  function startNewOperation() {
    reset();
    setQuantity('');
    onRefresh();
  }

  return (
    <section className="stock-receiving-card" aria-labelledby={`${id}-title`}>
      <Heading level={2} id={`${id}-title`}>
        {labels.countTitle}
      </Heading>
      <Form onSubmit={handleSubmit}>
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

type CorrectionKind = 'adjust' | 'count';

/** E07/E31: corrects a lot with a signed difference or the correct amount, and a reason. */
function CorrectionForm({
  workspaceId,
  canWrite,
  lots,
  initialLotId,
  labels,
  onSaved,
  onRefresh,
  onWorkspaceStale,
}: OperationFormProps & { lots: StockLot[]; initialLotId?: string }) {
  const id = useId();
  const t = useTranslate();
  const requested = lots.some((lot) => lot.id === initialLotId) ? initialLotId : undefined;
  const [lotId, setLotId] = useState(requested ?? lots[0]?.id ?? '');
  const [kind, setKind] = useState<CorrectionKind>('adjust');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const { state, issues, invalidQuantity, result, submit, changed, reset } = useStockSubmit<
    Parameters<typeof correctStock>[1],
    StockWriteResult
  >((body, key) => correctStock(workspaceId, body, key), onSaved);
  const selectedLot = lots.find((lot) => lot.id === lotId);
  const locked = fieldsLocked(state);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || !selectedLot || !reason.trim()) return;
    void submit(() => {
      const amount = Number(quantity);
      const valid = Number.isFinite(amount) && (kind === 'count' ? amount >= 0 : amount !== 0);
      if (quantity.trim() === '' || !valid) return null;
      return {
        lot_id: selectedLot.id,
        movement: { kind, quantity: amount, unit: selectedLot.unit },
        reason: reason.trim(),
      };
    });
  }

  function startNewOperation() {
    reset();
    setQuantity('');
    setReason('');
    onRefresh();
  }

  return (
    <section className="stock-receiving-card" aria-labelledby={`${id}-title`}>
      <Heading level={2} id={`${id}-title`}>
        {t('ui.stock_correction.title')}
      </Heading>
      <p className="stock-receiving-current">{t('ui.stock_correction.hint')}</p>
      <Form onSubmit={handleSubmit}>
        <FieldSet disabled={!canWrite || locked}>
          <Label htmlFor={`${id}-lot`}>{t('ui.stock_correction.lot')}</Label>
          <SelectBox
            id={`${id}-lot`}
            // A link from the inventory opens the page at this form.
            autoFocus={requested !== undefined}
            value={lotId}
            onChange={(event) => {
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
          <Label htmlFor={`${id}-kind`}>{t('ui.stock_correction.kind')}</Label>
          <SelectBox
            id={`${id}-kind`}
            value={kind}
            onChange={(event) => {
              setKind(event.target.value === 'count' ? 'count' : 'adjust');
              changed();
            }}
          >
            <Option value="adjust">{t('ui.stock_correction.kind_adjust')}</Option>
            <Option value="count">{t('ui.stock_correction.kind_count')}</Option>
          </SelectBox>
          <Label htmlFor={`${id}-amount`}>
            {t('ui.stock_correction.amount', { unit: selectedLot?.unit ?? '' })}
          </Label>
          <Input
            id={`${id}-amount`}
            type="number"
            step="any"
            value={quantity}
            aria-invalid={invalidQuantity}
            aria-describedby={invalidQuantity ? `${id}-amount-error` : undefined}
            onChange={(event) => {
              setQuantity(event.target.value);
              changed();
            }}
            required
          />
          {invalidQuantity && (
            <span id={`${id}-amount-error`} className="stock-receiving-error">
              {t('ui.stock_correction.invalid')}
            </span>
          )}
          <Label htmlFor={`${id}-reason`}>{t('ui.stock_correction.reason')}</Label>
          <Input
            id={`${id}-reason`}
            value={reason}
            onChange={(event) => {
              setReason(event.target.value);
              changed();
            }}
            required
          />
        </FieldSet>
        <Feedback
          state={state}
          issues={issues}
          result={result}
          resultText={({ movement }) =>
            t('ui.stock_correction.result', {
              quantity: movement.quantity,
              unit: selectedLot?.unit ?? '',
            })
          }
          labels={labels}
          onRefresh={onRefresh}
          onNewOperation={startNewOperation}
          onWorkspaceStale={onWorkspaceStale}
        />
        <Button
          variant="secondary"
          type="submit"
          isDisabled={!canWrite || submitBlocked(state) || !selectedLot || !reason.trim()}
        >
          {submitLabel(state, t('ui.stock_correction.save'), labels.retry)}
        </Button>
      </Form>
    </section>
  );
}

interface FeedbackProps<R extends StockWriteResult> {
  state: SubmitState;
  issues: ApiFieldIssue[];
  result: R | null;
  resultText: (result: R) => string;
  labels: StockReceivingLabels;
  onRefresh: () => void;
  onNewOperation: () => void;
  onWorkspaceStale: () => void;
}

function Feedback<R extends StockWriteResult>({
  state,
  issues,
  result,
  resultText,
  labels,
  onRefresh,
  onNewOperation,
  onWorkspaceStale,
}: FeedbackProps<R>) {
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

function submitLabel(state: SubmitState, primary: string, retry: string): string {
  return state === 'error' || state === 'validation' || state === 'conflict' ? retry : primary;
}
