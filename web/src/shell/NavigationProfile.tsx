import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiFetch } from '../api/client';
import { useWorkspace } from '../workspace/useWorkspace';
import type { WorkspaceMode } from './navigation';

/**
 * The mode and the workspace-wide permissions of the user in the selected workspace, from
 * `GET /v1/me/session`. `null` means unknown (loading, error or no provider): then the
 * navigation hides nothing and the server still enforces the limits.
 */
export interface NavigationProfile {
  mode: WorkspaceMode | null;
  permissions: readonly string[] | null;
}

interface SessionWorkspace {
  id: string;
  mode?: unknown;
  permissions?: unknown;
}

interface SessionInfo {
  workspaces?: SessionWorkspace[];
}

const UNKNOWN: NavigationProfile = { mode: null, permissions: null };
const NavigationProfileContext = createContext<NavigationProfile | null>(null);

/** Reads the profile of one workspace from a session response. */
export function profileFromSession(session: SessionInfo, workspaceId: string): NavigationProfile {
  const selected = session.workspaces?.find((workspace) => workspace.id === workspaceId);
  if (!selected) return UNKNOWN;
  const mode = selected.mode === 'home' || selected.mode === 'business' ? selected.mode : null;
  const permissions = Array.isArray(selected.permissions)
    ? selected.permissions.filter((code): code is string => typeof code === 'string')
    : null;
  return { mode, permissions };
}

export function NavigationProfileProvider({ children }: { children: ReactNode }) {
  const workspace = useWorkspace();
  const workspaceId = workspace.status === 'ready' ? workspace.workspaceId : null;
  // A mode change (E58) also changes the entries and the permissions.
  const mode = workspace.status === 'ready' ? workspace.mode : undefined;
  const [state, setState] = useState<{ workspaceId: string; profile: NavigationProfile } | null>(
    null,
  );

  useEffect(() => {
    if (!workspaceId) return;
    const controller = new AbortController();
    apiFetch<SessionInfo>('/v1/me/session', { signal: controller.signal }).then(
      (session) => {
        if (!controller.signal.aborted) {
          setState({ workspaceId, profile: profileFromSession(session, workspaceId) });
        }
      },
      () => {
        if (!controller.signal.aborted) setState({ workspaceId, profile: UNKNOWN });
      },
    );
    return () => controller.abort();
  }, [workspaceId, mode]);

  const profile = state && state.workspaceId === workspaceId ? state.profile : UNKNOWN;
  return (
    <NavigationProfileContext.Provider value={profile}>
      {children}
    </NavigationProfileContext.Provider>
  );
}

/** The navigation profile, or unknown when there is no provider. */
export function useNavigationProfile(): NavigationProfile {
  return useContext(NavigationProfileContext) ?? UNKNOWN;
}

/** Test and preview helper: gives a fixed profile to the tree. */
export function NavigationProfileStub({
  profile,
  children,
}: {
  profile: NavigationProfile;
  children: ReactNode;
}) {
  return (
    <NavigationProfileContext.Provider value={profile}>
      {children}
    </NavigationProfileContext.Provider>
  );
}
