import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatGravity, formatNumber, isGravityCode } from '../../i18n/numbers';
import { Callout } from '../../kit';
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
  decideRelease,
  getBatchQuality,
  putQualityResult,
  type BatchQuality,
  type QualityDecision,
  type QualityResultBody,
} from './api';
import { LabResultForm } from './LabResultForm';
import { e21Text, type E21RouteText } from './text';

export interface E21RouteProps {
  workspaceId: string;
  batchId: string;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; quality: BatchQuality; batch: Batch }
  | { kind: 'failed'; status: number | null };

const RELEASE_STATES: E21ReleaseStatus[] = ['pending', 'released', 'held', 'rejected'];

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

function E21Body({ workspaceId, batchId }: E21RouteProps) {
  const text = e21Text();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [notice, setNotice] = useState<string | null>(null);
  const [canDecide, setCanDecide] = useState(true);
  const [canRecord, setCanRecord] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const requestId = useRef(0);

  const fetchQuality = useCallback(() => {
    requestId.current += 1;
    const current = requestId.current;
    Promise.all([getBatchQuality(workspaceId, batchId), getBatch(workspaceId, batchId)])
      .then(([quality, batch]) => {
        if (current === requestId.current) setLoad({ kind: 'ready', quality, batch });
      })
      .catch((error: unknown) => {
        if (current !== requestId.current) return;
        setLoad({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      });
  }, [workspaceId, batchId]);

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
      <E21Screen
        text={text}
        state={state}
        specs={data?.specs}
        labResults={data?.labResults}
        releases={data?.releases}
        canDecide={canDecide}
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
export function E21Route({ workspaceId, batchId }: E21RouteProps) {
  return <E21Body key={`${workspaceId}/${batchId}`} workspaceId={workspaceId} batchId={batchId} />;
}
