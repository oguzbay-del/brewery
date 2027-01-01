import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch, newUuid } from '../../api/client';

export type BrewDayStep = components['schemas']['BatchStep'];
export type BrewDayPackage = components['schemas']['BrewDayPackage'];
export type StepStatus = 'pending' | 'running' | 'done' | 'skipped';
export type StepInputSource = 'timer' | 'manual' | 'paper';
export type BrewDayStepPatch = Pick<components['schemas']['StepPatch'], 'status' | 'input_source'>;

export type NewBrewDayStep = components['schemas']['NewBatchStep'];

export interface BrewDaySteps {
  items: BrewDayStep[];
  next_cursor: null;
}

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/batches`;
}

export function listBrewDaySteps(
  workspaceId: string,
  batchId: string,
  signal?: AbortSignal,
): Promise<BrewDaySteps> {
  return apiFetch(`${base(workspaceId)}/${encodeURIComponent(batchId)}/steps`, { signal });
}

export function getBrewDayPackage(
  workspaceId: string,
  batchId: string,
  signal?: AbortSignal,
): Promise<BrewDayPackage> {
  return apiFetch(`${base(workspaceId)}/${encodeURIComponent(batchId)}/brew-day-package`, {
    signal,
  });
}

export function updateBrewDayStep(
  workspaceId: string,
  batchId: string,
  step: BrewDayStep,
  patch: BrewDayStepPatch,
): Promise<BrewDayStep> {
  const path = `${base(workspaceId)}/${encodeURIComponent(batchId)}/steps/${encodeURIComponent(step.id)}`;
  return apiFetch<BrewDayStep>(path, {
    method: 'PATCH',
    body: patch,
    contentType: 'application/merge-patch+json',
    ifMatch: `"${step.version}"`,
  });
}

/** Adds a step to the batch. A repeat with the same key adds it once. */
export function addBrewDayStep(
  workspaceId: string,
  batchId: string,
  body: NewBrewDayStep,
  idempotencyKey: string = newUuid(),
): Promise<BrewDayStep> {
  return apiFetch<BrewDayStep>(`${base(workspaceId)}/${encodeURIComponent(batchId)}/steps`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'idempotency-key': idempotencyKey },
    body,
  });
}

/** Stores the order of the steps. `stepIds` names all steps of the batch. */
export function reorderBrewDaySteps(
  workspaceId: string,
  batchId: string,
  stepIds: string[],
): Promise<BrewDaySteps> {
  return apiFetch(`${base(workspaceId)}/${encodeURIComponent(batchId)}/steps/order`, {
    method: 'PUT',
    body: { step_ids: stepIds },
  });
}
