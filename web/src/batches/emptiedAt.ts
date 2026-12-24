import { listCipRuns } from '../screens/e22/api';
import { getBatchSummary } from './api';
import { getTanksNow } from './tankPlacementApi';

/** When the batch went to packaging, from the stage events of `batch_summary`. */
function packagingStart(events: unknown[] | undefined): string | null {
  const times = (events ?? []).flatMap((event) => {
    const { to_stage, occurred_at } = event as { to_stage?: unknown; occurred_at?: unknown };
    return to_stage === 'packaging' && typeof occurred_at === 'string' ? [occurred_at] : [];
  });
  return times.at(-1) ?? null;
}

/** The start of the newest passed cleaning of a tank that is after `since`. */
async function newestCleaning(
  workspaceId: string,
  vesselId: string,
  since: string,
): Promise<string | null> {
  const runs = await listCipRuns(workspaceId, { target_id: vesselId, from: since });
  const starts = runs.items
    .filter((run) => run.result === 'pass' && Date.parse(run.started_at) > Date.parse(since))
    .map((run) => run.started_at)
    .sort((a, b) => Date.parse(a) - Date.parse(b));
  return starts.at(-1) ?? null;
}

/**
 * The time to offer as `emptied_at`: the cleaning record of the tank of the batch that is newer
 * than its packaging. The API has no list of the packaging runs of a batch, so the start of the
 * packaging stage is the limit. With more than one tank, the earliest of their cleanings, so that
 * no offered time is after a cleaning. `null` without such a record.
 */
export async function findEmptiedOffer(
  workspaceId: string,
  batchId: string,
): Promise<string | null> {
  const since = packagingStart((await getBatchSummary(workspaceId, batchId)).stage_events);
  if (since === null) return null;
  const tour = await getTanksNow(workspaceId);
  const cleanings = await Promise.all(
    tour.items
      .filter((row) => row.batch_id === batchId)
      .map((row) => newestCleaning(workspaceId, row.vessel_id, since)),
  );
  const found = cleanings.filter((time) => time !== null);
  return found.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null;
}
