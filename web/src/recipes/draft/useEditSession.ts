import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../api/errors';
import { extendEditSession, releaseEditSession, startEditSession } from './editSessionApi';

/** The server ends a session without a heartbeat after 90 s. */
export const HEARTBEAT_MS = 30_000;

/**
 * `held`: another user has the soft lock. Every other failure leaves `open`: the lock only warns,
 * and `If-Match` protects the draft.
 */
export type EditSessionState = 'open' | 'held';

const isConflict = (error: unknown) => error instanceof ApiError && error.status === 409;

export function useEditSession(
  workspaceId: string,
  recipeId: string,
  enabled: boolean,
): { state: EditSessionState; takeOver: () => void } {
  const key = JSON.stringify([workspaceId, recipeId]);
  const [held, setHeld] = useState<string | null>(null);
  const [takeOverKey, setTakeOverKey] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let done = false;
    let mine = false;
    let timer: number | undefined;

    const lost = (error: unknown) => {
      if (!isConflict(error)) return;
      mine = false;
      window.clearInterval(timer);
      if (!done) setHeld(key);
    };

    startEditSession(workspaceId, recipeId, takeOverKey === key).then(() => {
      if (done) {
        releaseEditSession(workspaceId, recipeId).catch(() => undefined);
        return;
      }
      mine = true;
      setHeld(null);
      timer = window.setInterval(() => {
        extendEditSession(workspaceId, recipeId).catch(lost);
      }, HEARTBEAT_MS);
    }, lost);

    return () => {
      done = true;
      window.clearInterval(timer);
      if (mine) releaseEditSession(workspaceId, recipeId).catch(() => undefined);
    };
  }, [workspaceId, recipeId, enabled, key, takeOverKey]);

  const takeOver = useCallback(() => {
    setHeld(null);
    setTakeOverKey(key);
  }, [key]);

  return { state: enabled && held === key ? 'held' : 'open', takeOver };
}
