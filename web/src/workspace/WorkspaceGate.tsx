import { useEffect, type ReactNode } from 'react';
import { ApiError } from '../api/errors';
import { useText } from '../i18n/useText';
import { rememberReturnHash, SIGNIN_HASH } from '../shell/signInLink';
import { useWorkspace } from './useWorkspace';
import { WorkspaceSetup } from './WorkspaceSetup';
import type { WorkspaceState } from './WorkspaceProvider';

/** True when the session request failed because nobody is signed in. */
export function isSignedOut(state: WorkspaceState): boolean {
  return state.status === 'error' && state.error instanceof ApiError && state.error.status === 401;
}

/**
 * Sends a signed-out user to the sign-in route and keeps the page they tried to open.
 * Render it only on routes that need a session.
 */
export function SignedOutRedirect() {
  const workspace = useWorkspace();
  const signedOut = isSignedOut(workspace);

  useEffect(() => {
    if (!signedOut) return;
    rememberReturnHash(window.location.hash);
    window.location.replace(SIGNIN_HASH);
  }, [signedOut]);

  return null;
}

/**
 * Shows the loading and error states of the workspace, and the workspace setup (E10) when the
 * signed-in user has no workspace. It renders nothing when
 * the workspace is ready, and nothing when the user is signed out, because
 * `SignedOutRedirect` moves the user to sign-in.
 */
export function WorkspaceStatus() {
  const workspace = useWorkspace();
  const loading = useText('ui.modules.loading');
  const error = useText('ui.connected_apps.error_title');

  if (workspace.status === 'ready' || isSignedOut(workspace)) return null;
  if (workspace.status === 'loading') return <p role="status">{loading}</p>;
  if (workspace.status === 'empty') return <WorkspaceSetup />;
  return <p role="alert">{error}</p>;
}

/** Renders `children` with the workspace id when the workspace is ready. */
export function WorkspaceGate({ children }: { children: (workspaceId: string) => ReactNode }) {
  const workspace = useWorkspace();
  if (workspace.status !== 'ready') return <WorkspaceStatus />;
  return <>{children(workspace.workspaceId)}</>;
}
