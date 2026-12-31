import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatGravity, formatNumber, isGravityCode } from '../../i18n/numbers';
import { Button, Callout, Dialog } from '../../kit';
import { ApiError } from '../../api/errors';
import { resolveLocale } from '../../i18n/catalog';
import { formatDay } from '../../i18n/dates';
import { getBatch, type Batch } from '../../batches/api';
import {
  E21Screen,
  type E21LabRow,
  type E21ReleaseRow,
  type E21ReleaseStatus,
  type E21SpecRow,
  type E21ViewState,
} from './E21Screen';
import {
  createQualitySpec,
  decideRelease,
  deleteQualitySpec,
  getBatchQuality,
  listQualitySpecs,
  putQualityResult,
  updateQualitySpec,
  type BatchQuality,
  type QualityDecision,
  type QualityResultBody,
  type QualitySpec,
} from './api';
import { LabResultForm } from './LabResultForm';
import { SpecForm } from './SpecForm';
import { SpecReasonForm } from './SpecReasonForm';
import { e21Text, type E21RouteText } from './text';

export interface E21RouteProps {
  workspaceId: string;
  batchId: string;
  /** The user has `release.approve`: the target ranges can be changed. */
  canManageSpecs?: boolean;
}

type Load =
  | { kind: 'loading' }
  | {
      kind: 'ready';
      quality: BatchQuality;
      batch: Batch;
      /** `null`: not loaded, because the user cannot change them or the request failed. */
      specs: QualitySpec[] | null;
    }
  | { kind: 'failed'; status: number | null };

const RELEASE_STATES: E21ReleaseStatus[] = ['pending', 'released', 'held', 'rejected'];

/** Writes a target range, with a reason when the server asks for one. */
type SpecWrite = (reason?: string) => Promise<unknown>;

/** The batches that make a reason necessary; `null` for another error. */
function reasonBatches(error: unknown): string[] | null {
  if (!(error instanceof ApiError)) return null;
  const found = error.errors.find((e) => e.field === '/reason' && e.code === 'required');
  if (!found) return null;
  const batches = (found.params as { batches?: unknown } | null | undefined)?.batches;
  return Array.isArray(batches) ? batches.map(String) : [];
}

function formatDate(iso: string | undefined): string {
  return iso ? formatDay(iso, resolveLocale()) : '';
}

function number(value: number | null | undefined, unit: string): string {
  if (value === null || value === undefined) return '';
  return isGravityCode(unit) ? formatGravity(value) : formatNumber(value);
}

/** The server sends the code of the unit; specific gravity is written `SG`. */
function unitName(unit: string): string {
  return unit === 'sg' ? 'SG' : unit;
}

function rows(text: E21RouteText, quality: BatchQuality, batch: Batch) {
  const name = (parameter: string) => text.parameters[parameter] ?? parameter;
  const specs: E21SpecRow[] = quality.limits.map((limit) => ({
    id: limit.parameter,
    parameter: name(limit.parameter),
    target: '',
    min: number(limit.min, limit.unit),
    max: number(limit.max, limit.unit),
    unit: unitName(limit.unit),
  }));
  const labResults: E21LabRow[] = quality.results.map((result) => ({
    id: result.parameter,
    lot: batch.code,
    parameter: name(result.parameter),
    value: number(result.value, result.unit),
    unit: unitName(result.unit),
    status: result.outcome === 'unknown' ? 'pending' : result.outcome,
    measuredOn: formatDate(result.measured_at),
  }));
  const state = RELEASE_STATES.find((s) => s === quality.release_state) ?? 'pending';
  const releases: E21ReleaseRow[] = [
    {
      id: quality.batch_id,
      lot: batch.code,
      product: batch.name,
      status: state,
      decidedOn: formatDate(quality.release?.decided_at),
    },
  ];
  return { specs, labResults, releases };
}

function E21Body({ workspaceId, batchId, canManageSpecs = false }: E21RouteProps) {
  const text = e21Text();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [notice, setNotice] = useState<string | null>(null);
  const [canDecide, setCanDecide] = useState(true);
  const [canRecord, setCanRecord] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [specsRefused, setSpecsRefused] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<QualitySpec | null>(null);
  /** A change of a range that waits for its reason. */
  const [asking, setAsking] = useState<{ batches: string[]; write: SpecWrite } | null>(null);
  const requestId = useRef(0);

  const fetchQuality = useCallback(() => {
    requestId.current += 1;
    const current = requestId.current;
    const loadBatch = async () => {
      const batch = await getBatch(workspaceId, batchId);
      const specs = canManageSpecs
        ? await listQualitySpecs(workspaceId, batch.recipe_id).catch(() => null)
        : null;
      return { batch, specs };
    };
    Promise.all([getBatchQuality(workspaceId, batchId), loadBatch()])
      .then(([quality, { batch, specs }]) => {
        if (current === requestId.current) setLoad({ kind: 'ready', quality, batch, specs });
      })
      .catch((error: unknown) => {
        if (current !== requestId.current) return;
        setLoad({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      });
  }, [workspaceId, batchId, canManageSpecs]);

  const refresh = useCallback(() => {
    setLoad({ kind: 'loading' });
    fetchQuality();
  }, [fetchQuality]);

  useEffect(() => {
    fetchQuality();
  }, [fetchQuality]);

  const decide = (decision: QualityDecision) => {
    setNotice(null);
    decideRelease(workspaceId, batchId, decision)
      .then(() => fetchQuality())
      .catch((error: unknown) => {
        const forbidden = error instanceof ApiError && error.status === 403;
        if (forbidden) setCanDecide(false);
        setNotice(forbidden ? text.actionForbidden : text.actionFailed);
      });
  };

  const saveResult = async (parameter: string, body: QualityResultBody) => {
    setNotice(null);
    setIsSaving(true);
    try {
      await putQualityResult(workspaceId, batchId, parameter, body);
      fetchQuality();
      return true;
    } catch (error) {
      const forbidden = error instanceof ApiError && error.status === 403;
      if (forbidden) setCanRecord(false);
      setNotice(forbidden ? text.labSaveForbidden : text.labSaveFailed);
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const writeSpec = async (write: SpecWrite, reason?: string) => {
    setNotice(null);
    setIsSaving(true);
    try {
      await write(reason);
      setAsking(null);
      setEditingId(null);
      fetchQuality();
      return true;
    } catch (error) {
      const status = error instanceof ApiError ? error.status : null;
      const batches = reasonBatches(error);
      if (batches) {
        setAsking({ batches, write });
        return false;
      }
      if (status === 403) {
        setSpecsRefused(true);
        setNotice(text.specSaveForbidden);
      } else if (status === 404 || status === 409 || status === 412) {
        // Another person changed, added or deleted the range: show the current one.
        setAsking(null);
        setNotice(text.specStale);
        fetchQuality();
      } else {
        setNotice(text.specSaveFailed);
      }
      return false;
    } finally {
      setIsSaving(false);
    }
  };

  const specs = load.kind === 'ready' && !specsRefused ? load.specs : null;
  const editing = specs?.find((spec) => spec.id === editingId) ?? null;
  const specsFailed = canManageSpecs && load.kind === 'ready' && load.specs === null;

  const data = useMemo(
    () => (load.kind === 'ready' ? rows(text, load.quality, load.batch) : null),
    [load, text],
  );

  let state: E21ViewState = 'ready';
  if (load.kind === 'loading') state = 'loading';
  else if (load.kind === 'failed') state = load.status === 403 ? 'permission' : 'error';

  return (
    <>
      {notice && <Callout tone="warning" title={notice} />}
      {specsFailed && <Callout tone="warning" title={text.specLoadFailed} />}
      {deleting && (
        <Dialog
          variant="confirmation"
          title={text.specDeleteTitle}
          cancelLabel={text.specCancel}
          confirmLabel={text.specDelete}
          isOpen
          onOpenChange={(open) => {
            if (!open) setDeleting(null);
          }}
          onConfirm={() =>
            void writeSpec((reason) => deleteQualitySpec(workspaceId, deleting, reason))
          }
        >
          <p>{text.parameters[deleting.parameter] ?? deleting.parameter}</p>
          <p>{text.specDeleteDescription}</p>
        </Dialog>
      )}
      {asking && specs && (
        <SpecReasonForm
          text={text}
          batches={asking.batches}
          isSaving={isSaving}
          onSave={(reason) => void writeSpec(asking.write, reason)}
          onCancel={() => setAsking(null)}
        />
      )}
      <E21Screen
        text={text}
        state={state}
        specs={data?.specs}
        labResults={data?.labResults}
        releases={data?.releases}
        canDecide={canDecide}
        specActions={
          specs
            ? (row) => {
                const spec = specs.find((s) => s.parameter === row.id);
                if (!spec) return null;
                return (
                  <span className="e21-actions">
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`${text.specEdit}: ${row.parameter}`}
                      onPress={() => setEditingId(spec.id)}
                    >
                      {text.specEdit}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`${text.specDelete}: ${row.parameter}`}
                      onPress={() => setDeleting(spec)}
                    >
                      {text.specDelete}
                    </Button>
                  </span>
                );
              }
            : undefined
        }
        specForm={
          specs && load.kind === 'ready' ? (
            <SpecForm
              key={editing ? `${editing.id}/${editing.version}` : 'new'}
              text={text.specForm}
              parameters={text.parameters}
              specs={specs}
              editing={editing}
              isSaving={isSaving}
              onAdd={(body) =>
                writeSpec(() => createQualitySpec(workspaceId, load.batch.recipe_id, body))
              }
              onChange={(spec, patch) =>
                writeSpec((reason) =>
                  updateQualitySpec(workspaceId, spec, reason ? { ...patch, reason } : patch),
                )
              }
              onCancel={() => setEditingId(null)}
            />
          ) : undefined
        }
        labForm={
          canRecord ? (
            <LabResultForm
              text={text.labForm}
              parameters={text.parameters}
              isSaving={isSaving}
              onSave={saveResult}
            />
          ) : undefined
        }
        onRetry={refresh}
        onRelease={() => decide('released')}
        onHold={() => decide('held')}
      />
    </>
  );
}

/** E21 quality and release of one batch. A new workspace or batch starts with a fresh state. */
export function E21Route(props: E21RouteProps) {
  return <E21Body key={`${props.workspaceId}/${props.batchId}`} {...props} />;
}
