import { useCallback, useState } from 'react';
import { Button } from '../../kit';
import { ApiError } from '../../api/errors';
import { E64Screen, type E64PinForm, type E64ScreenState } from './E64Screen';
import { acceptInvitation, setMemberPin, type InvitationAccepted } from './api';
import { e64Text, type E64Text } from './text';

export interface E64RouteProps {
  /** The invitation token from the link. */
  token: string;
  /** The contract has no invitation preview operation. The caller gives these names. */
  workspaceName: string;
  roleName: string;
  /** Shared device: ask the member for a six-digit PIN after the join. */
  pinRequired?: boolean;
  onAccepted?: (result: InvitationAccepted) => void;
}

type Phase =
  | { kind: 'idle' }
  | { kind: 'accepting' }
  | { kind: 'accepted'; invitation: InvitationAccepted }
  | { kind: 'failed'; status: number | null };

type PinPhase = 'idle' | 'saving' | 'saved' | 'invalid' | 'failed';

function pinMessage(state: PinPhase, text: E64Text): string | undefined {
  if (state === 'invalid') return text.pinInvalid;
  if (state === 'failed') return text.pinError;
  return undefined;
}

export function E64Route({
  token,
  workspaceName,
  roleName,
  pinRequired = false,
  onAccepted,
}: E64RouteProps) {
  const text = e64Text();
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  const [pin, setPin] = useState('');
  const [pinPhase, setPinPhase] = useState<PinPhase>('idle');

  const accept = useCallback(() => {
    setPhase({ kind: 'accepting' });
    acceptInvitation(token)
      .then((result) => {
        setPhase({ kind: 'accepted', invitation: result });
        onAccepted?.(result);
      })
      .catch((error: unknown) => {
        setPhase({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      });
  }, [token, onAccepted]);

  const reset = useCallback(() => {
    setPhase({ kind: 'idle' });
    setPinPhase('idle');
  }, []);

  const savePin = useCallback(() => {
    if (phase.kind !== 'accepted' || pinPhase === 'saving') return;
    if (!/^\d{6}$/.test(pin)) {
      setPinPhase('invalid');
      return;
    }
    setPinPhase('saving');
    setMemberPin(phase.invitation.workspace_id, pin)
      .then(() => {
        setPin('');
        setPinPhase('saved');
      })
      .catch(() => setPinPhase('failed'));
  }, [phase, pin, pinPhase]);

  let state: E64ScreenState | undefined;
  let expired: { title: string; body: string } | undefined;
  let accepted: { title: string } | undefined;
  let pinForm: E64PinForm | undefined;

  if (phase.kind === 'accepted') {
    if (pinRequired) {
      accepted = { title: text.acceptedTitle };
      pinForm = {
        label: text.pinLabel,
        description: text.pinIntro,
        value: pin,
        onChange: (value) => {
          setPin(value);
          if (pinPhase === 'invalid' || pinPhase === 'failed') setPinPhase('idle');
        },
        submitLabel: pinPhase === 'saving' ? text.pinSaving : text.pinSave,
        onSubmit: savePin,
        isSaving: pinPhase === 'saving',
        savedMessage: pinPhase === 'saved' ? text.pinSaved : undefined,
        error: pinMessage(pinPhase, text),
      };
    } else {
      state = { kind: 'empty', title: text.acceptedTitle };
    }
  } else if (phase.kind === 'failed') {
    if (phase.status === 403) {
      state = { kind: 'forbidden', title: text.forbiddenTitle };
    } else if (phase.status === 404 || phase.status === 410) {
      expired = { title: text.expiredTitle, body: text.expiredBody };
    } else {
      state = {
        kind: 'error',
        title: phase.status === 409 ? text.conflictTitle : text.errorTitle,
        action: <Button onPress={reset}>{text.retry}</Button>,
      };
    }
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
      accepted={accepted}
      pinForm={pinForm}
      acceptLabel={text.accept}
      onAccept={accept}
      isAccepting={phase.kind === 'accepting'}
    />
  );
}
