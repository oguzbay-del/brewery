import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type OperatorToday = components['schemas']['OperatorToday'];

/**
 * Reads the operator Today aggregate for one workspace.
 *
 * The function sends `GET /v1/workspaces/{workspace}/today` (operationId `today_get`).
 * It adds the `date` query parameter only when `date` is given.
 * It returns the server response without a change.
 */
export function getOperatorToday(
  workspaceId: string,
  date?: string,
  signal?: AbortSignal,
): Promise<OperatorToday> {
  const query = new URLSearchParams();
  if (date !== undefined) query.set('date', date);
  const search = query.toString();
  const path = `/v1/workspaces/${encodeURIComponent(workspaceId)}/today${search === '' ? '' : `?${search}`}`;
  return apiFetch<OperatorToday>(path, signal === undefined ? {} : { signal });
}
