import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { useLocale } from '../../i18n/locale';
import { useTranslate } from '../../i18n/useText';
import { listActualAmounts } from '../../quality/deviations/api';
import {
  createBatchDeviation,
  decideBatchDeviation,
  getBatchDeviations,
  updateBatchDeviation,
  type BatchDeviation,
  type DeviationDecision,
  type NewBatchDeviation,
} from './api';
import { Button } from '../../kit';
import { DecisionForm, NewDeviationForm } from './HoldForms';
import { E43Screen, type DeviationRecord, type E43State, type E43Text } from './E43Screen';

export interface E43RouteProps {
  workspaceId: string;
  batchId: string;
  canRead: boolean;
  canWrite: boolean;
  /** The user has `release.approve`: the quality role ends a hold. */
  canDecide?: boolean;
}

interface Loaded {
  state: E43State;
  items: BatchDeviation[];
  /** Ingredient names by `line_ref`. */
  names: Record<string, string>;
}

const LOADING: Loaded = { state: 'loading', items: [], names: {} };
const LINE_KINDS = ['fermentable', 'hop', 'yeast', 'misc'] as const;

/** Ingredient names of the recorded amounts. The records stay usable without them. */
async function lineNames(
  workspaceId: string,
  batchId: string,
  signal: AbortSignal,
): Promise<Record<string, string>> {
  try {
    const page = await listActualAmounts(workspaceId, batchId, null, signal);
    return Object.fromEntries(
      page.items.flatMap((item) =>
        item.line_name ? [[`${item.line_kind}:${item.line_id}`, item.line_name]] : [],
      ),
    );
  } catch {
    return {};
  }
}

/** E43: the deviation records of one batch (Business mode). */
export function E43Route({
  workspaceId,
  batchId,
  canRead,
  canWrite,
  canDecide = false,
}: E43RouteProps) {
  const t = useTranslate();
  const locale = useLocale();
  const [loaded, setLoaded] = useState<Loaded>(LOADING);
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const createKey = useRef<{ body: string; key: string } | null>(null);

  useEffect(() => {
    if (!canRead) return;
    const controller = new AbortController();
    Promise.all([
      getBatchDeviations(workspaceId, batchId, undefined, controller.signal),
      lineNames(workspaceId, batchId, controller.signal),
    ]).then(
      ([list, names]) => {
        if (!controller.signal.aborted) setLoaded({ state: 'ready', items: list.items, names });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const denied = error instanceof ApiError && error.status === 403;
        setLoaded({ ...LOADING, state: denied ? 'permission' : 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, batchId, canRead, attempt]);

  const number = useCallback(
    (value: number) => new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(value),
    [locale],
  );

  function size(item: BatchDeviation): string {
    if (typeof item.percent === 'number') {
      return new Intl.NumberFormat(locale, {
        style: 'percent',
        signDisplay: 'exceptZero',
        maximumFractionDigits: 1,
      }).format(item.percent / 100);
    }
    if (typeof item.planned === 'number' && typeof item.actual === 'number') {
      return `${number(item.planned)} → ${number(item.actual)}`;
    }
    return '—';
  }

  function title(item: BatchDeviation): string {
    if (item.kind === 'ingredient_amount') return t('ui.e43.kind_ingredient_amount');
    return item.kind === 'manual' ? t('ui.e43.kind_manual') : t('ui.e43.kind_other');
  }

  function source(item: BatchDeviation): string {
    const ref = item.line_ref ?? '';
    const kind = LINE_KINDS.find((candidate) => ref.startsWith(`${candidate}:`));
    return loaded.names[ref] ?? t(`ui.e43.source_${kind ?? 'batch'}`);
  }

  function hold(item: BatchDeviation): string | undefined {
    if (item.decision === 'return') return t('ui.e43.decided_return');
    if (item.decision === 'dispose') return t('ui.e43.decided_dispose');
    return item.holds_batch ? t('ui.e43.holds') : undefined;
  }

  /** The description of a manual record, then the note of its resolution. */
  function note(item: BatchDeviation): string | undefined {
    return [item.description, item.note].filter(Boolean).join(' — ') || undefined;
  }

  function record(item: BatchDeviation): DeviationRecord {
    const open = item.status === 'open';
    return {
      id: item.id,
      title: title(item),
      source: source(item),
      magnitude: size(item),
      statusLabel: open ? t('ui.e43.status_open') : t('ui.e43.status_resolved'),
      statusTone: open ? 'warning' : 'success',
      hold: hold(item),
      note: note(item),
      date: new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
        new Date(item.opened_at),
      ),
      canResolve: open && (!item.holds_batch || canDecide),
      actionLabel: item.holds_batch ? t('ui.e43.decide') : undefined,
    };
  }

  /** Saves one record and shows its new state. The form stays open after a failure. */
  async function save(
    write: () => Promise<BatchDeviation>,
    message: (error: unknown) => string,
  ): Promise<boolean> {
    setBusy(true);
    setFailed(null);
    try {
      const saved = await write();
      setLoaded((current) => ({
        ...current,
        items: current.items.some((item) => item.id === saved.id)
          ? current.items.map((item) => (item.id === saved.id ? saved : item))
          : [saved, ...current.items],
      }));
      setSelected(null);
      setAdding(false);
      return true;
    } catch (error) {
      setFailed(message(error));
      return false;
    } finally {
      setBusy(false);
    }
  }

  const resolve = (id: string, text: string): Promise<boolean> =>
    save(
      () => updateBatchDeviation(workspaceId, batchId, id, { status: 'resolved', note: text }),
      () => t('ui.e43.save_error'),
    );

  function open(body: NewBatchDeviation): void {
    const stored = JSON.stringify(body);
    if (createKey.current?.body !== stored) {
      createKey.current = { body: stored, key: crypto.randomUUID() };
    }
    const { key } = createKey.current;
    void save(
      () => createBatchDeviation(workspaceId, batchId, body, key),
      (error) =>
        error instanceof ApiError && error.status === 409
          ? t('ui.e43.new_closed')
          : t('ui.e43.new_error'),
    ).then((saved) => {
      if (saved) createKey.current = null;
    });
  }

  function decide(id: string, body: DeviationDecision): void {
    void save(
      () => decideBatchDeviation(workspaceId, batchId, id, body),
      (error) =>
        error instanceof ApiError && error.errors.some((e) => e.code === 'has_finished_lots')
          ? t('ui.e43.decision_lots')
          : t('ui.e43.decision_error'),
    );
  }

  function closeForm(): void {
    setAdding(false);
    setSelected(null);
    setFailed(null);
  }

  const records = loaded.items.map(record);
  const target = records.find((item) => item.id === selected);
  const decides = loaded.items.some((item) => item.id === selected && item.holds_batch);
  const waits =
    canWrite &&
    !canDecide &&
    loaded.items.some((item) => item.holds_batch && item.status === 'open');
  let panel;
  if (adding) {
    panel = <NewDeviationForm busy={busy} onSubmit={open} onCancel={closeForm} />;
  } else if (target && decides) {
    panel = (
      <DecisionForm
        key={target.id}
        record={target.title}
        busy={busy}
        onSubmit={(body) => decide(target.id, body)}
        onCancel={closeForm}
      />
    );
  } else if (waits) {
    panel = <p>{t('ui.e43.decision_needs_quality')}</p>;
  }
  const text: E43Text = {
    title: t('ui.deviation_record.title'),
    description: t('ui.e43.description'),
    tableLabel: t('ui.e43.table'),
    columnTitle: t('ui.e43.column_record'),
    columnSource: t('ui.e43.column_source'),
    columnMagnitude: t('ui.e43.column_size'),
    columnStatus: t('ui.e43.column_status'),
    columnDate: t('ui.e43.column_date'),
    noteLabel: t('ui.e43.note_label', {
      record: target ? `${target.title}, ${target.source}` : '',
    }),
    noteErrorMessage: t('ui.e43.note_required'),
    saveAction: t('ui.e43.save'),
    resolveAction: t('ui.e43.resolve'),
    loadingTitle: t('ui.e43.loading'),
    emptyTitle: t('ui.e43.empty'),
    errorTitle: t('ui.e43.load_error'),
    retryAction: t('ui.batch_deviations.retry'),
    permissionTitle: t('ui.e43.denied'),
  };

  return (
    <E43Screen
      text={text}
      records={records}
      batchId={batchId}
      state={canRead ? loaded.state : 'permission'}
      canWrite={canWrite || canDecide}
      busy={busy}
      submitError={failed ?? undefined}
      noteFor={target?.id}
      headerAction={
        canWrite && canRead && loaded.state === 'ready' && !adding ? (
          <Button
            variant="secondary"
            onPress={() => {
              closeForm();
              setAdding(true);
            }}
          >
            {t('ui.e43.open_new')}
          </Button>
        ) : undefined
      }
      panel={panel}
      onRetry={() => {
        setLoaded(LOADING);
        setAttempt((value) => value + 1);
      }}
      onResolveDeviation={(item) => {
        closeForm();
        setSelected(item.id);
      }}
      onSubmitNote={target ? (note) => resolve(target.id, note) : undefined}
    />
  );
}
