import { apiFetch } from '../api/client';
import type { components } from '../../../sozlesme/istemci/typescript/src/schema';

export type McpSwitchState = components['schemas']['McpSwitch'];

function path(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/mcp`;
}

/** `workspace_mcp_get`: the MCP switch of a Business workspace. */
export function getMcpSwitch(workspaceId: string, signal?: AbortSignal): Promise<McpSwitchState> {
  return apiFetch<McpSwitchState>(path(workspaceId), { signal });
}

/** `workspace_mcp_set`: off also closes every MCP grant of the workspace. */
export function setMcpSwitch(workspaceId: string, enabled: boolean): Promise<McpSwitchState> {
  return apiFetch<McpSwitchState>(path(workspaceId), { method: 'PUT', body: { enabled } });
}
