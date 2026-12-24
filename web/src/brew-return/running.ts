import { listBatches, type Batch } from '../batches/api';
import {
  getBrewDayPackage,
  listBrewDaySteps,
  type BrewDayPackage,
  type BrewDayStep,
} from '../batches/brew-day/api';
import { batchStepName } from '../batches/stepNames';

export interface RunningBrewDay {
  batchId: string;
  stepName: string;
  /** 1-based place of the current step, and the number of steps ("4/7"). */
  number: number;
  total: number;
  /** End of the running timer, in milliseconds since the epoch; `null` without a timer. */
  endsAt: number | null;
}

/** A longer step (fermentation) has no timer on the brew day. */
const MAX_TIMER_MINUTES = 24 * 60;
/** Brewing batches that one read checks for a running step. */
const BATCH_LIMIT = 3;

/** Length of the step in the server package, or `null`. */
function packageMinutes(dayPackage: BrewDayPackage, step: BrewDayStep): number | null {
  const steps = (dayPackage.content as { steps?: unknown }).steps;
  if (!Array.isArray(steps)) return null;
  const list = steps.filter(
    (item): item is Record<string, unknown> => typeof item === 'object' && item !== null,
  );
  const match =
    list.find((item) => item['step_id'] === step.id) ??
    list.find((item) => item['position'] === step.position && item['kind'] === step.kind);
  const minutes = match?.['duration_min'];
  return typeof minutes === 'number' && minutes > 0 && minutes <= MAX_TIMER_MINUTES
    ? minutes
    : null;
}

/** The timer end: the actual start of the step plus the step length, both from the server. */
async function timerEnd(
  workspaceId: string,
  batch: Batch,
  step: BrewDayStep,
  signal?: AbortSignal,
): Promise<number | null> {
  const start = step.status === 'running' ? Date.parse(step.actual_start_at ?? '') : Number.NaN;
  if (Number.isNaN(start)) return null;
  try {
    const dayPackage = await getBrewDayPackage(workspaceId, batch.id, signal);
    const minutes = packageMinutes(dayPackage, step);
    return minutes === null ? null : start + minutes * 60_000;
  } catch {
    return null;
  }
}

/**
 * The brew day that runs in the workspace: a batch in the brewing stage, with its running step
 * (else its next step). A batch with a running step wins. `null` when no brew day runs.
 */
export async function readRunningBrewDay(
  workspaceId: string,
  signal?: AbortSignal,
): Promise<RunningBrewDay | null> {
  // Newest first, so that a new brew day is in the batches that are checked.
  const page = await listBatches(workspaceId, { stage: 'brewing', sort: '-id' }, signal);
  const batches = page.items.filter((batch) => batch.stage === 'brewing').slice(0, BATCH_LIMIT);
  let waiting: { batch: Batch; step: BrewDayStep; steps: BrewDayStep[] } | null = null;
  for (const batch of batches) {
    const { items } = await listBrewDaySteps(workspaceId, batch.id, signal);
    const steps = [...items].sort((left, right) => left.position - right.position);
    const running = steps.find((step) => step.status === 'running');
    const step = running ?? steps.find((item) => item.status === 'pending');
    if (!step) continue;
    if (running || !waiting) waiting = { batch, step, steps };
    if (running) break;
  }
  if (!waiting) return null;
  const { batch, step, steps } = waiting;
  return {
    batchId: batch.id,
    stepName: batchStepName(step),
    number: steps.indexOf(step) + 1,
    total: steps.length,
    endsAt: await timerEnd(workspaceId, batch, step, signal),
  };
}

/** "47:12", or "1:05:00" for an hour or more. */
export function formatRemaining(milliseconds: number): string {
  const total = Math.max(0, Math.ceil(milliseconds / 1000));
  const two = (value: number) => String(value).padStart(2, '0');
  const hours = Math.floor(total / 3600);
  const rest = `${two(Math.floor((total % 3600) / 60))}:${two(total % 60)}`;
  return hours > 0 ? `${hours}:${rest}` : rest;
}
