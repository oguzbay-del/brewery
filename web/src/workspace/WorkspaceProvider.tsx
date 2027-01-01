import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

/** A recipe or batch that a friend shared with the user, with the permissions inside it. */
export type SharedRecord = components['schemas']['SharedRecord'];

interface WorkspaceSummary {
  id: string;
  name?: unknown;
  mode?: string;
  permissions?: unknown;
  shares?: SharedRecord[];
  landing_screen?: string | null;
}
interface SessionInfo {
  user?: { id: string };
  workspaces: WorkspaceSummary[];
}

/** `home` or `business`, as the session reports it. */
export type WorkspaceMode = 'home' | 'business';

export type WorkspaceState =
  | { status: 'loading'; workspaceId: null }
  | {
      status: 'ready';
      workspaceId: string;
      userId?: string;
      /** The display name of the workspace. Missing when the session had none. */
      name?: string;
      /** Missing when the session did not report a known mode. */
      mode?: WorkspaceMode;
      /** Permission keys of the user in this workspace. Missing when the session had none. */
      permissions?: readonly string[];
      /** Records shared with the user in a Home workspace. Missing when there are none. */
      shares?: readonly SharedRecord[];
      /** The landing screen key of the role. Missing when the role has none. */
      landingScreen?: string;
      /** All workspaces of the user, for the workspace switcher. */
      workspaces?: readonly { id: string; name?: string }[];
    }
  | { status: 'empty'; workspaceId: null }
  | { status: 'error'; workspaceId: null; error: unknown };

export interface WorkspaceActions {
  /** Loads the session again and selects `workspaceId` when the session has it. */
  reload: (workspaceId?: string) => void;
}

const STORAGE_KEY = 'gristora.workspace_id';
const WorkspaceContext = createContext<WorkspaceState | null>(null);
const WorkspaceActionsContext = createContext<WorkspaceActions | null>(null);
const NO_ACTIONS: WorkspaceActions = { reload: () => undefined };

function savedWorkspaceId(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function saveWorkspaceId(value: string): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, value);
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

function modeOf(workspace: WorkspaceSummary): WorkspaceMode | undefined {
  return workspace.mode === 'home' || workspace.mode === 'business' ? workspace.mode : undefined;
}

function permissionsOf(workspace: WorkspaceSummary): readonly string[] | undefined {
  if (!Array.isArray(workspace.permissions)) return undefined;
  return workspace.permissions.filter((item): item is string => typeof item === 'string');
}

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<WorkspaceState>({
    status: 'loading',
    workspaceId: null,
  });
  const [loadCount, setLoadCount] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    apiFetch<SessionInfo>('/v1/me/session', { signal: controller.signal }).then(
      (session) => {
        if (controller.signal.aborted) return;
        const workspaces = session.workspaces ?? [];
        const remembered = savedWorkspaceId();
        const selected =
          workspaces.find((workspace) => workspace.id === remembered) ?? workspaces[0];
        if (!selected) {
          setState({ status: 'empty', workspaceId: null });
          return;
        }
        saveWorkspaceId(selected.id);
        const ready: WorkspaceState = {
          status: 'ready',
          workspaceId: selected.id,
          userId: session.user?.id,
          workspaces: workspaces.map(({ id, name }) =>
            typeof name === 'string' && name ? { id, name } : { id },
          ),
        };
        const mode = modeOf(selected);
        const permissions = permissionsOf(selected);
        if (mode) ready.mode = mode;
        if (typeof selected.name === 'string' && selected.name) ready.name = selected.name;
        if (permissions) ready.permissions = permissions;
        if (selected.shares?.length) ready.shares = selected.shares;
        if (selected.landing_screen) ready.landingScreen = selected.landing_screen;
        setState(ready);
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setState({ status: 'error', workspaceId: null, error });
      },
    );
    return () => controller.abort();
  }, [loadCount]);

  const reload = useCallback((workspaceId?: string) => {
    if (workspaceId) saveWorkspaceId(workspaceId);
    setLoadCount((count) => count + 1);
  }, []);
  const actions = useMemo<WorkspaceActions>(() => ({ reload }), [reload]);

  return (
    <WorkspaceActionsContext.Provider value={actions}>
      <WorkspaceContext.Provider value={state}>{children}</WorkspaceContext.Provider>
    </WorkspaceActionsContext.Provider>
  );
}

export function useWorkspace(): WorkspaceState {
  const state = useContext(WorkspaceContext);
  if (!state) throw new Error('useWorkspace requires WorkspaceProvider');
  return state;
}

/** The workspace state, or `null` without a provider. */
export function useOptionalWorkspace(): WorkspaceState | null {
  return useContext(WorkspaceContext);
}

/** Removes the workspace choice of this tab, for sign-out. */
export function forgetWorkspaceId(): void {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // Storage can be unavailable in private browsing.
  }
}

/** The name of the selected workspace. Without a provider, or before it loads, `undefined`. */
export function useWorkspaceName(): string | undefined {
  const state = useContext(WorkspaceContext);
  return state?.status === 'ready' ? state.name : undefined;
}

/** Actions of the provider. Without a provider, `reload` does nothing. */
export function useWorkspaceActions(): WorkspaceActions {
  return useContext(WorkspaceActionsContext) ?? NO_ACTIONS;
}
