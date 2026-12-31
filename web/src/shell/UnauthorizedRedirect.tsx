import { useEffect, useRef } from 'react';
import { onUnauthorized } from '../api/client';
import { useOptionalWorkspace, useWorkspaceActions } from '../workspace/WorkspaceProvider';
import { matchSignInHash, rememberReturnHash, SIGNIN_HASH } from './signInLink';

/** Pages that handle a 401 themselves. */
function keepsPage(path: string, hash: string): boolean {
  if (matchSignInHash(hash)) return true;
  // The invitation token is not stored, so a move to sign-in loses it (E64 says "sign in").
  if (hash.startsWith('#/invite/')) return true;
  // A wrong PIN of a shared device is a 401 of the device, not the end of this session.
  return path.startsWith('/v1/shared-devices/');
}

/** A 401 on any route opens sign-in and keeps the page to come back to. */
export function UnauthorizedRedirect() {
  const workspace = useOptionalWorkspace();
  const { reload } = useWorkspaceActions();
  const signedIn = useRef(false);

  useEffect(() => {
    signedIn.current = workspace?.status === 'ready' || workspace?.status === 'empty';
  }, [workspace]);

  useEffect(
    () =>
      onUnauthorized(({ path }) => {
        const hash = window.location.hash;
        if (keepsPage(path, hash)) return;
        rememberReturnHash(hash);
        window.location.replace(SIGNIN_HASH);
        // The session ended during use: the shell must drop the workspace.
        if (signedIn.current) reload();
      }),
    [reload],
  );

  return null;
}
