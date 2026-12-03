import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import { apiErrorFromResponse } from '../../api/errors';

export type PaperStep = components['schemas']['BatchStep'];
export type PaperStepPatch = Pick<
  components['schemas']['StepPatch'],
  'actual_start_at' | 'actual_end_at' | 'status'
>;

function base(workspaceId: string, batchId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/batches/${encodeURIComponent(batchId)}`;
}

export function listPaperSteps(
  workspaceId: string,
  batchId: string,
  signal?: AbortSignal,
): Promise<{ items: PaperStep[]; next_cursor: null }> {
  return apiFetch(`${base(workspaceId, batchId)}/steps`, { signal });
}

export async function updatePaperStep(
  workspaceId: string,
  batchId: string,
  step: PaperStep,
  patch: PaperStepPatch,
): Promise<PaperStep> {
  const apiBase = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
  const headers = new Headers({
    Accept: 'application/json',
    'Content-Type': 'application/merge-patch+json',
    'If-Match': `"${step.version}"`,
  });
  const requestId = globalThis.crypto?.randomUUID?.();
  if (requestId) headers.set('X-Request-ID', requestId);

  const response = await fetch(
    `${apiBase}${base(workspaceId, batchId)}/steps/${encodeURIComponent(step.id)}`,
    {
      method: 'PATCH',
      credentials: 'include',
      headers,
      body: JSON.stringify({ ...patch, input_source: 'paper' }),
    },
  );
  if (!response.ok) throw await apiErrorFromResponse(response);
  return (await response.json()) as PaperStep;
}
