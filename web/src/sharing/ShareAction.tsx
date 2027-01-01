import { useRef, useState, type FormEvent } from 'react';
import { newUuid } from '../api/client';
import { ApiError, isForbidden, isStepUpRequired } from '../api/errors';
import { useLocale } from '../i18n/locale';
import { Button } from '../kit/Button/Button';
import { Callout } from '../kit/Callout/Callout';
import { Dialog } from '../kit/Dialog/Dialog';
import { Form, TextLink } from '../kit/Elements/Elements';
import { SelectField } from '../kit/SelectField/SelectField';
import { TextField } from '../kit/TextField/TextField';
import { useOptionalWorkspace } from '../workspace/WorkspaceProvider';
import { createShare, type NewShare } from './api';
import { shareText } from './text';
import './sharing.css';

export interface ShareActionProps {
  kind: 'recipe' | 'batch';
  id: string;
}

type Outcome =
  | 'idle'
  | 'pending'
  | 'sent'
  | 'sentNoMail'
  | 'invalidEmail'
  | 'denied'
  | 'stepUp'
  | 'unavailable'
  | 'error';

function failure(error: unknown): Outcome {
  if (isStepUpRequired(error)) return 'stepUp';
  if (error instanceof ApiError && error.code === 'module_disabled') return 'unavailable';
  return isForbidden(error) ? 'denied' : 'error';
}

/**
 * Share one recipe or batch with a friend. Only a Home workspace has this, and only a member
 * with `users.manage` can invite; the server checks both again.
 */
export function ShareAction({ kind, id }: ShareActionProps) {
  const workspace = useOptionalWorkspace();
  if (
    workspace?.status !== 'ready' ||
    workspace.mode !== 'home' ||
    !workspace.permissions?.includes('users.manage')
  ) {
    return null;
  }
  return (
    <ShareDialog
      key={`${workspace.workspaceId}/${kind}/${id}`}
      workspaceId={workspace.workspaceId}
      kind={kind}
      id={id}
    />
  );
}

function ShareDialog({ workspaceId, kind, id }: ShareActionProps & { workspaceId: string }) {
  const text = shareText(useLocale());
  const [isOpen, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [access, setAccess] = useState('viewer');
  const [outcome, setOutcome] = useState<Outcome>('idle');
  // A second try of the same share keeps its key, so the server sends one invitation.
  const intent = useRef<{ signature: string; key: string } | null>(null);
  const pending = outcome === 'pending';

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setOutcome('invalidEmail');
      return;
    }
    const body: NewShare = { kind, id, access, email: address };
    const signature = JSON.stringify(body);
    setOutcome('pending');
    try {
      if (intent.current?.signature !== signature) intent.current = { signature, key: newUuid() };
      const result = await createShare(workspaceId, body, intent.current.key);
      intent.current = null;
      setEmail('');
      setOutcome(result.email_sent ? 'sent' : 'sentNoMail');
    } catch (error) {
      setOutcome(failure(error));
    }
  }

  return (
    <div className="share-action">
      <Button
        variant="secondary"
        onPress={() => {
          setOutcome('idle');
          setOpen(true);
        }}
      >
        {text.open[kind]}
      </Button>
      <Dialog
        title={text.open[kind]}
        closeLabel={text.close}
        isOpen={isOpen}
        onOpenChange={setOpen}
      >
        <Form className="share-action__form" noValidate onSubmit={(event) => void send(event)}>
          <p>{text.intro[kind]}</p>
          <TextField
            label={text.email}
            type="email"
            autoComplete="off"
            value={email}
            isDisabled={pending}
            onChange={(value) => {
              setEmail(value);
              setOutcome('idle');
            }}
          />
          <SelectField
            label={text.access}
            value={access}
            isDisabled={pending}
            onChange={setAccess}
            options={[
              { value: 'viewer', label: text.viewer },
              { value: 'editor', label: text.editor },
            ]}
          />
          {(outcome === 'sent' || outcome === 'sentNoMail') && <p role="status">{text[outcome]}</p>}
          {(outcome === 'invalidEmail' || outcome === 'error') && (
            <Callout tone="error" role="alert" title={text[outcome]} />
          )}
          {(outcome === 'denied' || outcome === 'unavailable') && (
            <Callout tone="warning" role="alert" title={text[outcome]} />
          )}
          {outcome === 'stepUp' && (
            <Callout
              tone="warning"
              role="alert"
              title={text.stepUp}
              action={<TextLink href="#/settings/security">{text.securityLink}</TextLink>}
            />
          )}
          <Button variant="primary" type="submit" isDisabled={pending}>
            {pending ? text.sending : text.send}
          </Button>
        </Form>
      </Dialog>
    </div>
  );
}
