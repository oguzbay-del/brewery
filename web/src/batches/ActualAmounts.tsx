import { useEffect, useState } from 'react';
import { withUnit } from '../i18n/numbers';
import { ApiError } from '../api/errors';
import { resolveLocale } from '../i18n/catalog';
import { Button, Callout, TextField } from '../kit';
import { useModuleAccess } from '../modules/ModulesProvider';
import { getRecipeVersion, type RecipeVersion } from '../recipes/editor/api';
import {
  deductStock,
  findLots,
  getBatchRecord,
  listActuals,
  putActual,
  type Actual,
  type ActualLineKind,
  type BatchRecord,
  type DeductionResult,
  type StockLot,
} from './actualsApi';
import { parseAmount } from './amounts';
import { actualsText, type ActualsText } from './text';
import './actuals.css';
import {
  Form,
  HeaderCell,
  Heading,
  List,
  ListItem,
  PlainTable,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from '../kit/Elements/Elements';

/** A deviation of this size in percent, up or down, opens a deviation record on the server. */
const DEVIATION_NOTICE_PCT = 5;

interface Line {
  kind: ActualLineKind;
  id: string;
  ingredientId: string | null;
  name: string;
  planned: number | null;
  unit: string;
  /** Unit of the stock quantity of this line. */
  stockUnit: string;
}

type State =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; batch: BatchRecord; lines: Line[]; actuals: Actual[] };

function recipeLines(version: RecipeVersion, text: ActualsText): Line[] {
  const rows: (Omit<Line, 'id' | 'name' | 'ingredientId'> & {
    id?: string | null;
    name?: string | null;
    ingredientId?: string | null;
  })[] = [
    ...version.fermentables.map((line) => ({
      kind: 'fermentable' as const,
      id: line.id,
      ingredientId: line.ingredient_id,
      name: line.name,
      planned: line.amount_kg,
      unit: 'kg',
      stockUnit: 'kg',
    })),
    ...version.hops.map((line) => ({
      kind: 'hop' as const,
      id: line.id,
      ingredientId: line.ingredient_id,
      name: line.name,
      planned: line.amount_kg,
      unit: 'kg',
      stockUnit: 'kg',
    })),
    ...version.yeasts.map((line) => ({
      kind: 'yeast' as const,
      id: line.id,
      ingredientId: line.ingredient_id,
      name: line.name,
      // A yeast line in packs has no weight.
      planned: line.amount_kg || null,
      unit: 'kg',
      stockUnit: line.use_packages ? text.countUnit : 'kg',
    })),
    ...version.miscs.map((line) => ({
      kind: 'misc' as const,
      id: line.id,
      ingredientId: line.ingredient_id,
      name: line.name,
      planned: line.amount,
      unit: line.is_liquid ? 'L' : 'kg',
      stockUnit: line.is_liquid ? 'L' : 'kg',
    })),
  ];
  return rows.flatMap((row) =>
    row.id
      ? [
          {
            ...row,
            id: row.id,
            name: row.name || text.unknownIngredient,
            ingredientId: row.ingredientId ?? null,
          },
        ]
      : [],
  );
}

function formatter(digits: number, signed = false) {
  return new Intl.NumberFormat(resolveLocale() === 'tr' ? 'tr-TR' : 'en-US', {
    maximumFractionDigits: digits,
    useGrouping: false,
    signDisplay: signed ? 'exceptZero' : 'auto',
  });
}

function errorText(
  cause: unknown,
  texts: { forbidden: string; conflict: string; invalid: string; other: string },
): string {
  const status = cause instanceof ApiError ? cause.status : null;
  if (status === 403) return texts.forbidden;
  if (status === 409) return texts.conflict;
  if (status === 422) return texts.invalid;
  return texts.other;
}

interface RowProps {
  workspaceId: string;
  batchId: string;
  line: Line;
  actual: Actual | undefined;
  closed: boolean;
  text: ActualsText;
  onSaved: (actual: Actual) => void;
}

function ActualRow({ workspaceId, batchId, line, actual, closed, text, onSaved }: RowProps) {
  const [draft, setDraft] = useState(() =>
    actual ? formatter(6).format(actual.actual_amount_kg) : '',
  );
  const [status, setStatus] = useState<
    { kind: 'idle' } | { kind: 'saving' } | { kind: 'saved' } | { kind: 'error'; message: string }
  >({ kind: 'idle' });
  const [invalid, setInvalid] = useState(false);

  const planned = actual?.planned_amount_kg ?? line.planned;
  const deviationKg = actual?.deviation_kg;
  const deviationPct = actual?.deviation_pct;
  const deviates =
    typeof deviationPct === 'number' && Math.abs(deviationPct) >= DEVIATION_NOTICE_PCT;

  async function save() {
    const amount = parseAmount(draft, resolveLocale());
    if (amount === null) {
      setInvalid(true);
      setStatus({ kind: 'idle' });
      return;
    }
    setStatus({ kind: 'saving' });
    try {
      const saved = await putActual(
        workspaceId,
        batchId,
        line.kind,
        line.id,
        amount,
        actual?.notes,
      );
      onSaved(saved);
      setStatus({ kind: 'saved' });
    } catch (cause) {
      setStatus({
        kind: 'error',
        message: errorText(cause, {
          forbidden: text.saveForbidden,
          conflict: text.saveConflict,
          invalid: text.saveInvalid,
          other: text.saveError,
        }),
      });
    }
  }

  const deviation = [
    typeof deviationKg === 'number'
      ? withUnit(formatter(4, true).format(deviationKg), line.unit)
      : null,
    typeof deviationPct === 'number' ? `${formatter(1, true).format(deviationPct)}%` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <TableRow role="row">
      <HeaderCell scope="row" role="rowheader">
        {line.name}
      </HeaderCell>
      <TableCell role="cell" data-label={text.planned}>
        {planned === null ? '–' : withUnit(formatter(4).format(planned), line.unit)}
      </TableCell>
      <TableCell role="cell" className="actuals__entry">
        <Form
          className="actuals__form"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <TextField
            label={text.inputLabel(line.name, line.unit)}
            inputMode="decimal"
            autoComplete="off"
            value={draft}
            onChange={(value) => {
              setDraft(value);
              setInvalid(false);
              setStatus({ kind: 'idle' });
            }}
            isDisabled={closed}
            isInvalid={invalid}
            errorMessage={text.invalidAmount}
          />
          <span className="actuals__unit" aria-hidden="true">
            {line.unit}
          </span>
          <Button
            type="submit"
            variant="secondary"
            aria-label={text.saveLabel(line.name)}
            isDisabled={closed || status.kind === 'saving'}
          >
            {text.save}
          </Button>
        </Form>
        {status.kind === 'saving' && <p role="status">{text.saving}</p>}
        {status.kind === 'saved' && <p role="status">{text.saved}</p>}
        {status.kind === 'error' && <Callout tone="error" title={status.message} />}
        {deviates && <Callout tone="warning" title={text.deviationNotice} />}
      </TableCell>
      <TableCell role="cell" data-label={text.deviation}>
        {actual ? deviation || '–' : text.notRecorded}
      </TableCell>
    </TableRow>
  );
}

function StockDeduction({
  workspaceId,
  batchId,
  lines,
  text,
}: {
  workspaceId: string;
  batchId: string;
  lines: Line[];
  text: ActualsText;
}) {
  const [state, setState] = useState<
    | { kind: 'idle' }
    | { kind: 'busy' }
    | { kind: 'error'; message: string }
    | { kind: 'done'; result: DeductionResult; lots: Map<string, StockLot> }
  >({ kind: 'idle' });

  async function deduct() {
    setState({ kind: 'busy' });
    try {
      const result = await deductStock(workspaceId, batchId);
      // The deduction is done. A failed lot read only removes the lot names.
      const lots = await findLots(
        workspaceId,
        result.movements.map((movement) => movement.lot_id),
      ).catch(() => new Map<string, StockLot>());
      setState({ kind: 'done', result, lots });
    } catch (cause) {
      setState({
        kind: 'error',
        message: errorText(cause, {
          forbidden: text.deductForbidden,
          conflict: text.deductConflict,
          invalid: text.deductInvalid,
          other: text.deductError,
        }),
      });
    }
  }

  const amount = formatter(4);
  const lineOf = (ingredientId: string | null | undefined) =>
    ingredientId ? lines.find((line) => line.ingredientId === ingredientId) : undefined;
  const stockUnit = (unit: string) =>
    unit === 'count' ? text.countUnit : unit === 'l' ? 'L' : unit;

  return (
    <div className="actuals__deduction">
      <p className="actuals__hint">{text.deductHint}</p>
      <Button variant="secondary" isDisabled={state.kind === 'busy'} onPress={() => void deduct()}>
        {text.deduct}
      </Button>
      {state.kind === 'busy' && <p role="status">{text.deducting}</p>}
      {state.kind === 'error' && <Callout tone="error" title={state.message} />}
      {state.kind === 'done' && (
        <>
          {state.result.warnings.length > 0 && (
            <Callout tone="warning" title={text.negative}>
              <List>
                {state.result.warnings.map((warning) => (
                  <ListItem key={`${warning.ingredient_id}-${warning.lot_id ?? ''}`}>
                    {warning.ingredient_name}:{' '}
                    {withUnit(
                      amount.format(warning.quantity),
                      lineOf(warning.ingredient_id)?.stockUnit,
                    )}
                  </ListItem>
                ))}
              </List>
            </Callout>
          )}
          <Heading level={4}>{text.movements}</Heading>
          {state.result.movements.length === 0 ? (
            <p role="status">{text.noMovements}</p>
          ) : (
            <List aria-label={text.movements}>
              {state.result.movements.map((movement) => {
                const lot = state.lots.get(movement.lot_id);
                return (
                  <ListItem key={movement.id}>
                    {lot ? `${lot.ingredient_name} (${lot.lot_code})` : text.unknownIngredient}:{' '}
                    {withUnit(
                      amount.format(movement.quantity),
                      lot ? stockUnit(lot.unit) : undefined,
                    )}
                  </ListItem>
                );
              })}
            </List>
          )}
          {state.result.skipped.length > 0 && (
            <>
              <Heading level={4}>{text.skipped}</Heading>
              <List aria-label={text.skipped}>
                {state.result.skipped.map((skipped, index) => {
                  const line = lineOf(skipped.ingredient_id);
                  return (
                    <ListItem key={index}>
                      {line?.name ?? text.unknownIngredient}:{' '}
                      {withUnit(amount.format(skipped.amount), line?.stockUnit)} –{' '}
                      {text.reasons[skipped.reason] ?? skipped.reason}
                    </ListItem>
                  );
                })}
              </List>
            </>
          )}
        </>
      )}
    </div>
  );
}

export default function ActualAmounts({
  workspaceId,
  batchId,
  canRecord,
  canMoveStock,
}: {
  workspaceId: string;
  batchId: string;
  /** Permission `batch.record`: the amounts are editable. */
  canRecord: boolean;
  /** Permission `stock.move`: the stock deduction shows. */
  canMoveStock: boolean;
}) {
  const text = actualsText();
  const stockAccess = useModuleAccess('stock');
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      const batch = await getBatchRecord(workspaceId, batchId, signal);
      const [version, actuals] = await Promise.all([
        getRecipeVersion(workspaceId, batch.recipe_version_id, signal),
        listActuals(workspaceId, batchId, signal),
      ]);
      return {
        kind: 'ready' as const,
        batch,
        lines: recipeLines(version, actualsText()),
        actuals: actuals.items,
      };
    }
    load().then(
      (ready) => {
        if (!signal.aborted) setState(ready);
      },
      () => {
        if (!signal.aborted) setState({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, batchId, reload]);

  // The server does not accept a new actual amount for these stages.
  const closed =
    state.kind === 'ready' &&
    (state.batch.stage === 'completed' || state.batch.stage === 'cancelled');
  const keep = (saved: Actual) =>
    setState((previous) =>
      previous.kind === 'ready'
        ? {
            ...previous,
            actuals: [...previous.actuals.filter((item) => item.id !== saved.id), saved],
          }
        : previous,
    );

  return (
    <section className="actuals" aria-label={text.title}>
      <Heading level={3}>{text.title}</Heading>
      {state.kind === 'loading' && <p role="status">{text.loading}</p>}
      {state.kind === 'error' && (
        <Callout
          tone="error"
          title={text.error}
          action={
            <Button
              variant="secondary"
              onPress={() => {
                setState({ kind: 'loading' });
                setReload((value) => value + 1);
              }}
            >
              {text.retry}
            </Button>
          }
        />
      )}
      {state.kind === 'ready' && (
        <>
          {closed && <p className="actuals__hint">{text.closed}</p>}
          {state.lines.length === 0 ? (
            <p>{text.empty}</p>
          ) : (
            <PlainTable className="actuals__table" role="table" aria-label={text.title}>
              <TableHead role="rowgroup">
                <TableRow role="row">
                  <HeaderCell scope="col" role="columnheader">
                    {text.line}
                  </HeaderCell>
                  <HeaderCell scope="col" role="columnheader">
                    {text.planned}
                  </HeaderCell>
                  <HeaderCell scope="col" role="columnheader">
                    {text.actual}
                  </HeaderCell>
                  <HeaderCell scope="col" role="columnheader">
                    {text.deviation}
                  </HeaderCell>
                </TableRow>
              </TableHead>
              <TableBody role="rowgroup">
                {state.lines.map((line) => (
                  <ActualRow
                    key={`${line.kind}-${line.id}`}
                    workspaceId={workspaceId}
                    batchId={batchId}
                    line={line}
                    actual={state.actuals.find(
                      (item) => item.line_kind === line.kind && item.line_id === line.id,
                    )}
                    closed={closed || !canRecord}
                    text={text}
                    onSaved={keep}
                  />
                ))}
              </TableBody>
            </PlainTable>
          )}
          {canMoveStock && stockAccess === 'on' && state.batch.stage !== 'cancelled' && (
            <StockDeduction
              workspaceId={workspaceId}
              batchId={batchId}
              lines={state.lines}
              text={text}
            />
          )}
        </>
      )}
    </section>
  );
}
