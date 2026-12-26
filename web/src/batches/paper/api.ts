import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type PaperStep = components['schemas']['BatchStep'];
export type PaperStepPatch = Pick<
  components['schemas']['StepPatch'],
  'actual_start_at' | 'actual_end_at' | 'status' | 'reason'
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

export function updatePaperStep(
  workspaceId: string,
  batchId: string,
  step: PaperStep,
  patch: PaperStepPatch,
): Promise<PaperStep> {
  return apiFetch<PaperStep>(`${base(workspaceId, batchId)}/steps/${encodeURIComponent(step.id)}`, {
    method: 'PATCH',
    body: { ...patch, input_source: 'paper' },
    contentType: 'application/merge-patch+json',
    ifMatch: `"${step.version}"`,
  });
}
