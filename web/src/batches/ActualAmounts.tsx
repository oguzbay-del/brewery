import { useCallback, useEffect, useRef, useState } from 'react';
import { useModuleAccess } from '../modules/useModuleAccess';
import {
  deductStock,
  listActuals,
  newIdempotencyKey,
  putActual,
  type ActualLine,
  type StockDeductionResponse,
} from './actualsApi';
import { batchText, type BatchText } from './text';

export interface ActualAmountsProps {
  workspaceId: string;
  batchId: string;
  stockEnabled?: boolean;
}

function lineKey(line: Pick<ActualLine, 'line_kind' | 'line_id'>): string {
  return `${line.line_kind}:${line.line_id}`;
}

function initialDrafts(lines: ActualLine[]): Record<string, string> {
  const drafts: Record<string, string> = {};
  for (const line of lines) {
    drafts[lineKey(line)] = line.actual_amount === null ? '' : String(line.actual_amount);
  }
  return drafts;
}

function initialDeviations(lines: ActualLine[]): Record<string, boolean> {
  const marks: Record<string, boolean> = {};
  for (const line of lines) {
    if (line.deviation_record_id !== null) marks[lineKey(line)] = true;
  }
  return marks;
}

function statusOf(error: unknown): number | null {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const value = (error as { status?: unknown }).status;
    if (typeof value === 'number') return value;
  }
  return null;
}

function saveErrorMessage(error: unknown, labels: BatchText): string {
  const status = statusOf(error);
  if (status === 403) return labels.actualsForbidden;
  if (status === 409) return labels.actualsConflict;
  if (status === 422) return labels.actualsInvalidAmount;
  return labels.actualsSaveError;
}

function deductErrorMessage(error: unknown, labels: BatchText): string {
  const status = statusOf(error);
  if (status === 403) return labels.stockDeductForbidden;
  if (status === 409) return labels.stockDeductConflict;
  if (status === 422) return labels.stockDeductInvalid;
  return labels.stockDeductError;
}

export default function ActualAmounts({ workspaceId, batchId, stockEnabled }: ActualAmountsProps) {
  const labels = batchText();
  const moduleStockEnabled = useModuleAccess(workspaceId, 'stock');
  const showStock = stockEnabled ?? moduleStockEnabled;

  const [lines, setLines] = useState<ActualLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [rowMessages, setRowMessages] = useState<Record<string, string>>({});
  const [deviations, setDeviations] = useState<Record<string, boolean>>({});

  const [deducting, setDeducting] = useState(false);
  const [deductError, setDeductError] = useState<string | null>(null);
  const [deduction, setDeduction] = useState<StockDeductionResponse | null>(null);
  const deductionKey = useRef<string | null>(null);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setLoadError(false);
      try {
        const response = await listActuals(workspaceId, batchId, signal);
        if (signal?.aborted) return;
        setLines(response.lines);
        setDrafts(initialDrafts(response.lines));
        setDeviations(initialDeviations(response.lines));
      } catch {
        if (signal?.aborted) return;
        setLoadError(true);
      } finally {
        if (!signal?.aborted) setLoading(false);
      }
    },
    [workspaceId, batchId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    deductionKey.current = null;
    setDeduction(null);
    setDeductError(null);
  }, [workspaceId, batchId]);

  const saveRow = async (line: ActualLine) => {
    const key = lineKey(line);
    const raw = (drafts[key] ?? '').trim();
    const amount = Number(raw.replace(',', '.'));
    if (raw === '' || !Number.isFinite(amount)) {
      setRowMessages((current) => ({ ...current, [key]: labels.actualsInvalid }));
      return;
    }
    setSavingKey(key);
    setRowMessages((current) => ({ ...current, [key]: labels.actualsSaving }));
    try {
      const response = await putActual(workspaceId, batchId, line.line_kind, line.line_id, amount);
      setLines((current) => current.map((item) => (lineKey(item) === key ? response.line : item)));
      setDrafts((current) => ({
        ...current,
        [key]: response.line.actual_amount === null ? '' : String(response.line.actual_amount),
      }));
      if (response.deviation_record !== null) {
        setDeviations((current) => ({ ...current, [key]: true }));
      }
      setRowMessages((current) => ({ ...current, [key]: labels.actualsSaved }));
    } catch (error) {
      setRowMessages((current) => ({
        ...current,
        [key]: saveErrorMessage(error, labels),
      }));
    } finally {
      setSavingKey(null);
    }
  };

  const runDeduction = async () => {
    setDeducting(true);
    setDeductError(null);
    if (deductionKey.current === null) {
      deductionKey.current = newIdempotencyKey();
    }
    try {
      const response = await deductStock(workspaceId, batchId, deductionKey.current);
      deductionKey.current = null;
      setDeduction(response);
    } catch (error) {
      setDeductError(deductErrorMessage(error, labels));
    } finally {
      setDeducting(false);
    }
  };

  const negativeWarnings =
    deduction?.warnings.filter((warning) => warning.code === 'negative_stock') ?? [];

  return (
    <section aria-label={labels.actuals}>
      <h3>{labels.actuals}</h3>
      {loading ? <p role="status">{labels.actualsLoading}</p> : null}
      {!loading && loadError ? <p role="alert">{labels.actualsError}</p> : null}
      {!loading && !loadError && lines.length === 0 ? <p>{labels.actualsEmpty}</p> : null}
      {!loading && !loadError && lines.length > 0 ? (
        <table>
          <thead>
            <tr>
              <th scope="col">{labels.actualsLine}</th>
              <th scope="col">{labels.actualsPlanned}</th>
              <th scope="col">{labels.actualsActual}</th>
              <th scope="col">{labels.actualsDeviation}</th>
              <th scope="col">{labels.actualsAction}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line) => {
              const key = lineKey(line);
              const saving = savingKey === key;
              const label = line.label ?? line.line_id;
              return (
                <tr key={key} data-testid={`actual-row-${key}`}>
                  <th scope="row">{label}</th>
                  <td>{`${line.planned_amount} ${line.unit}`}</td>
                  <td>
                    <input
                      data-testid={`actual-input-${key}`}
                      aria-label={`${labels.actualsActual} ${label}`}
                      inputMode="decimal"
                      value={drafts[key] ?? ''}
                      disabled={saving}
                      onChange={(event) =>
                        setDrafts((current) => ({
                          ...current,
                          [key]: event.target.value,
                        }))
                      }
                    />
                  </td>
                  <td>
                    {line.deviation === null
                      ? labels.actualsNoDeviation
                      : `${line.deviation} ${line.unit}`}
                  </td>
                  <td>
                    <button
                      type="button"
                      data-testid={`actual-save-${key}`}
                      disabled={saving}
                      onClick={() => void saveRow(line)}
                    >
                      {saving ? labels.actualsSaving : labels.actualsSave}
                    </button>
                    {rowMessages[key] ? <p role="status">{rowMessages[key]}</p> : null}
                    {deviations[key] ? <p role="note">{labels.actualsDeviationNotice}</p> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
      {!loading && !loadError && showStock ? (
        <div>
          <button
            type="button"
            data-testid="stock-deduct"
            disabled={deducting}
            onClick={() => void runDeduction()}
          >
            {deducting ? labels.stockDeducting : labels.stockDeduct}
          </button>
          {deductError ? <p role="alert">{deductError}</p> : null}
          {deduction ? (
            <div>
              <h4>{labels.stockMovements}</h4>
              <ul>
                {deduction.movements.map((movement) => (
                  <li key={movement.stock_item_id}>{`${movement.name ?? movement.stock_item_id}: ${
                    movement.quantity
                  } ${movement.unit}`}</li>
                ))}
              </ul>
              {deduction.skipped.length > 0 ? (
                <div>
                  <h4>{labels.stockSkipped}</h4>
                  <ul>
                    {deduction.skipped.map((item) => (
                      <li key={`${item.line_kind}:${item.line_id}`}>
                        {`${item.label ?? item.line_id} (${item.reason})`}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {negativeWarnings.length > 0 ? (
                <div>
                  <h4>{labels.stockNegative}</h4>
                  <ul>
                    {negativeWarnings.map((warning, index) => (
                      <li key={`${warning.stock_item_id ?? 'unknown'}-${index}`}>
                        {warning.message ?? warning.code}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
