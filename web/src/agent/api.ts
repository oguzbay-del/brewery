import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type AgentRecord = components['schemas']['AgentRecord'];
export type AgentRecords = components['schemas']['AgentRecords'];

const SHOWN = 5;

/** `agent_record_list`: what the agents of the user added in the last 30 days. */
export function listAgentRecords(workspaceId: string, signal?: AbortSignal): Promise<AgentRecords> {
  return apiFetch(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/agent-records?limit=${SHOWN}`,
    { signal },
  );
}
