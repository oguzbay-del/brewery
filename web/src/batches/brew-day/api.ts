import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import { apiErrorFromResponse } from '../../api/errors';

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

export async function updateBrewDayStep(
  workspaceId: string,
  batchId: string,
  step: BrewDayStep,
  patch: BrewDayStepPatch,
): Promise<BrewDayStep> {
  const path = `${base(workspaceId)}/${encodeURIComponent(batchId)}/steps/${encodeURIComponent(step.id)}`;
  const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
  const headers = new Headers({
    Accept: 'application/json',
    'Content-Type': 'application/merge-patch+json',
    'If-Match': `"${step.version}"`,
  });
  const requestId = globalThis.crypto?.randomUUID?.();
  if (requestId) headers.set('X-Request-ID', requestId);

  const response = await fetch(`${apiBase}${path}`, {
    method: 'PATCH',
    credentials: 'include',
    headers,
    body: JSON.stringify(patch),
  });

  if (!response.ok) throw await apiErrorFromResponse(response);
  return (await response.json()) as BrewDayStep;
}
