import { useCallback, useState } from 'react';
import { Button } from '../../kit';
import { ApiError } from '../../api/errors';
import { E64Screen, type E64ScreenState } from './E64Screen';
import { acceptInvitation, type InvitationAccepted } from './api';
import { e64Text } from './text';

export interface E64RouteProps {
  /** The invitation token from the link. */
  token: string;
  /** The contract has no invitation preview operation. The caller gives these names. */
  workspaceName: string;
  roleName: string;
  onAccepted?: (result: InvitationAccepted) => void;
}

type Phase =
  | { kind: 'idle' }
  | { kind: 'accepting' }
  | { kind: 'accepted' }
  | { kind: 'failed'; status: number | null };

export function E64Route({ token, workspaceName, roleName, onAccepted }: E64RouteProps) {
  const text = e64Text();
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });

  const accept = useCallback(() => {
    setPhase({ kind: 'accepting' });
    acceptInvitation(token)
      .then((result) => {
        setPhase({ kind: 'accepted' });
        onAccepted?.(result);
      })
      .catch((error: unknown) => {
        setPhase({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      });
  }, [token, onAccepted]);

  const reset = useCallback(() => setPhase({ kind: 'idle' }), []);

  let state: E64ScreenState | undefined;
  let expired: { title: string; body: string } | undefined;
  if (phase.kind === 'accepted') state = { kind: 'empty', title: text.acceptedTitle };
  else if (phase.kind === 'failed') {
    if (phase.status === 403) state = { kind: 'forbidden', title: text.forbiddenTitle };
    else if (phase.status === 404) expired = { title: text.expiredTitle, body: text.expiredBody };
    else
      state = {
        kind: 'error',
        title: phase.status === 409 ? text.conflictTitle : text.errorTitle,
        action: <Button onPress={reset}>{text.retry}</Button>,
      };
  }

  return (
    <E64Screen
      title={text.title}
      description={text.description}
      state={state}
      workspaceLabel={text.workspace}
      workspaceName={workspaceName}
      roleLabel={text.role}
      roleName={roleName}
      expired={expired}
      acceptLabel={text.accept}
      onAccept={accept}
      isAccepting={phase.kind === 'accepting'}
    />
  );
}
