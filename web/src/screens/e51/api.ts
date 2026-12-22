import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type CalculationExplanation = components['schemas']['CalculationExplanation'];
export type ExplainMetric = components['schemas']['ExplainMetric'];

export function getCalculationExplanation(
  workspaceId: string,
  versionId: string,
  metric?: ExplainMetric,
  signal?: AbortSignal,
): Promise<CalculationExplanation> {
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}/calculation-explanation`;
  const query = metric ? `?${new URLSearchParams({ metric }).toString()}` : '';
  return apiFetch<CalculationExplanation>(`${path}${query}`, { signal });
}
