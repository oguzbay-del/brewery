import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type BrewDayStep = components['schemas']['BatchStep'];
export type BrewDayPackage = components['schemas']['BrewDayPackage'];
export type StepStatus = 'pending' | 'running' | 'done' | 'skipped';
export type StepInputSource = 'timer' | 'manual' | 'paper';
export type BrewDayStepPatch = Pick<components['schemas']['StepPatch'], 'status' | 'input_source'>;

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
