import type { components, operations } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';
import type { E42AuditEntry } from './E42Screen';

export type AuditEntry = components['schemas']['AuditEntry'];
export type AuditEntryList = components['schemas']['AuditEntryList'];
export type AuditEntryListQuery = NonNullable<operations['audit_list']['parameters']['query']>;

/** Reads the audit entries of a workspace. The server filters, sorts and pages the entries. */
export function getAuditEntries(
  workspaceId: string,
  query?: AuditEntryListQuery,
  signal?: AbortSignal,
): Promise<AuditEntryList> {
  const workspace = encodeURIComponent(workspaceId);
  const params = new URLSearchParams();
  const put = (key: string, value: string | number | null | undefined) => {
    if (value !== undefined && value !== null) {
      params.set(key, String(value));
    }
  };
  put('actor_id', query?.actor_id);
  put('action', query?.action);
  put('resource_type', query?.resource_type);
  put('resource_id', query?.resource_id);
  put('from', query?.from);
  put('to', query?.to);
  put('cursor', query?.cursor);
  put('limit', query?.limit);
  const search = params.toString();
  const path = `/v1/workspaces/${workspace}/audit-entries`;
  return apiFetch(search === '' ? path : `${path}?${search}`, { signal });
}

/**
 * Converts one entry of the audit API into one row of the screen.
 * The audit contract has no outcome field. The summary text is shown as the outcome
 * text with a neutral tone.
 */
export function toAuditEntry(entry: AuditEntry): E42AuditEntry {
  return {
    id: entry.id,
    occurredAt: entry.occurred_at,
    actor: entry.actor.display_name,
    action: entry.action,
    target: entry.resource_type,
    outcomeLabel: entry.summary,
    outcomeTone: 'neutral',
  };
}
