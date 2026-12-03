import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type RecallContainer = components['schemas']['RecallContainer'];
export type RecallContainerPage = components['schemas']['Page_RecallContainer'];

export function listRecallContainers(
  workspaceId: string,
  lotId: string,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<RecallContainerPage> {
  const query = new URLSearchParams({ limit: '100' });
  if (cursor !== null) query.set('cursor', cursor);
  return apiFetch(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/recall/lots/${encodeURIComponent(lotId)}/containers?${query}`,
    { signal },
  );
}
