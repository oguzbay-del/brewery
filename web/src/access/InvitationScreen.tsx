import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ApiError } from '../api/errors';
import { Callout, StateView } from '../kit';
import {
  createInvitation,
  listInvitationScreenData,
  revokeInvitation,
  type Invitation,
  type NewInvitation,
  type Role,
} from './invitationsApi';
import './access.css';
import {
  Form,
  Heading,
  Input,
  Label,
  List,
  ListItem,
  Option,
  SelectBox,
} from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

export interface InvitationScopeOption {
  id: string;
  kind: 'recipe' | 'batch' | 'vessel' | 'area';
  label: string;
}

export interface InvitationLabels {
  title: string;
  email: string;
  role: string;
  scope: string;
  workspaceScope: string;
  send: string;
  sending: string;
  pendingTitle: string;
  noInvitations: string;
  invitation: (role: string, expires: string) => string;
  revoke: string;
  revoking: string;
  loading: string;
  emptyRoles: string;
  loadError: string;
  retry: string;
  invalidEmail: string;
  denied: string;
  stepUp: string;
  error: string;
  sent: string;
  sentNoMail: string;
  revoked: string;
  readOnly: string;
}

export interface InvitationScreenProps {
  workspaceId: string;
  canWrite: boolean;
  scopes?: InvitationScopeOption[];
  labels: InvitationLabels;
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; roles: Role[]; invitations: Invitation[] };

interface CreateIntent {
  signature: string;
  idempotencyKey: string;
}

function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export function InvitationScreen(props: InvitationScreenProps) {
  return <InvitationScreenSession key={props.workspaceId} {...props} />;
}

function InvitationScreenSession({
  workspaceId,
  canWrite,
  scopes = [],
  labels,
}: InvitationScreenProps) {
  const id = useId();
  const [load, setLoad] = useState<LoadState>({ kind: 'loading' });
  const [reload, setReload] = useState(0);
  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState('');
  const [scopeKey, setScopeKey] = useState('');
  const createIntent = useRef<CreateIntent | null>(null);
  const [submit, setSubmit] = useState<
    'idle' | 'pending' | 'invalid' | 'denied' | 'step-up' | 'error'
  >('idle');
  const [message, setMessage] = useState('');
  const [revokeId, setRevokeId] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    listInvitationScreenData(workspaceId, controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'ready', ...data });
        setRoleId(data.roles[0]?.id ?? '');
      },
      () => {
        if (!controller.signal.aborted) setLoad({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, reload]);

  function retry() {
    setLoad({ kind: 'loading' });
    setReload((value) => value + 1);
  }

  const roleNames = useMemo(
    () => new Map(load.kind === 'ready' ? load.roles.map((role) => [role.id, role.name]) : []),
    [load],
  );

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || submit === 'pending') return;
    const address = email.trim();
    if (!validEmail(address) || !roleId) {
      setSubmit('invalid');
      return;
    }
    const scope = scopes.find((item) => `${item.kind}:${item.id}` === scopeKey);
    const body: NewInvitation = {
      email: address,
      role_id: roleId,
      ...(scope ? { scope_kind: scope.kind, scope_id: scope.id } : {}),
    };
    const signature = JSON.stringify([workspaceId, body]);
    try {
      if (createIntent.current?.signature !== signature) {
        createIntent.current = { signature, idempotencyKey: crypto.randomUUID() };
      }
    } catch {
      setSubmit('error');
      return;
    }

    setSubmit('pending');
    setMessage('');
    try {
      const result = await createInvitation(workspaceId, body, createIntent.current.idempotencyKey);
      createIntent.current = null;
      setEmail('');
      setSubmit('idle');
      setMessage(result.email_sent ? labels.sent : labels.sentNoMail);
      retry();
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 403) {
        setSubmit(
          error.code === 'step_up_required' ||
            error.errors.some((issue) => issue.code === 'step_up_required')
            ? 'step-up'
            : 'denied',
        );
      } else {
        setSubmit('error');
      }
    }
  }

  async function revoke(invitationId: string) {
    if (!canWrite) return;
    setRevokeId(invitationId);
    setSubmit('idle');
    setMessage('');
    try {
      await revokeInvitation(workspaceId, invitationId);
      setLoad((current) =>
        current.kind === 'ready'
          ? {
              ...current,
              invitations: current.invitations.filter((item) => item.id !== invitationId),
            }
          : current,
      );
      setMessage(labels.revoked);
    } catch (error: unknown) {
      if (error instanceof ApiError && error.status === 403) {
        setSubmit(
          error.code === 'step_up_required' ||
            error.errors.some((issue) => issue.code === 'step_up_required')
            ? 'step-up'
            : 'denied',
        );
      } else {
        setSubmit('error');
      }
    } finally {
      setRevokeId('');
    }
  }

  return (
    <section className="access-screen" aria-labelledby={`${id}-title`}>
      <Heading level={1} id={`${id}-title`}>
        {labels.title}
      </Heading>
      {!canWrite && <Callout tone="warning" title={labels.readOnly} />}
      {submit === 'invalid' && <Callout tone="error" title={labels.invalidEmail} />}
      {submit === 'denied' && <Callout tone="warning" title={labels.denied} />}
      {submit === 'step-up' && <Callout tone="warning" title={labels.stepUp} />}
      {submit === 'error' && <Callout tone="error" title={labels.error} />}
      {message && <p role="status">{message}</p>}
      {load.kind === 'loading' && <StateView kind="loading" title={labels.loading} />}
      {load.kind === 'error' && (
        <StateView
          kind="error"
          title={labels.loadError}
          action={
            <Button variant="secondary" type="button" onClick={retry}>
              {labels.retry}
            </Button>
          }
        />
      )}
      {load.kind === 'ready' && (
        <>
          {load.roles.length === 0 ? (
            <StateView kind="empty" title={labels.emptyRoles} />
          ) : (
            <Form onSubmit={send}>
              <Label htmlFor={`${id}-email`}>{labels.email}</Label>
              <Input
                id={`${id}-email`}
                type="email"
                autoComplete="email"
                value={email}
                disabled={!canWrite || submit === 'pending'}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (submit === 'invalid') setSubmit('idle');
                }}
              />
              <Label htmlFor={`${id}-role`}>{labels.role}</Label>
              <SelectBox
                id={`${id}-role`}
                value={roleId}
                disabled={!canWrite || submit === 'pending'}
                onChange={(event) => setRoleId(event.target.value)}
              >
                {load.roles.map((role) => (
                  <Option key={role.id} value={role.id}>
                    {role.name}
                  </Option>
                ))}
              </SelectBox>
              {scopes.length > 0 && (
                <>
                  <Label htmlFor={`${id}-scope`}>{labels.scope}</Label>
                  <SelectBox
                    id={`${id}-scope`}
                    value={scopeKey}
                    disabled={!canWrite || submit === 'pending'}
                    onChange={(event) => setScopeKey(event.target.value)}
                  >
                    <Option value="">{labels.workspaceScope}</Option>
                    {scopes.map((scope) => (
                      <Option key={`${scope.kind}:${scope.id}`} value={`${scope.kind}:${scope.id}`}>
                        {scope.label}
                      </Option>
                    ))}
                  </SelectBox>
                </>
              )}
              <Button
                variant="primary"
                type="submit"
                isDisabled={!canWrite || submit === 'pending'}
              >
                {submit === 'pending' ? labels.sending : labels.send}
              </Button>
            </Form>
          )}
          <section aria-labelledby={`${id}-pending`}>
            <Heading level={2} id={`${id}-pending`}>
              {labels.pendingTitle}
            </Heading>
            {load.invitations.length === 0 ? (
              <StateView kind="empty" title={labels.noInvitations} />
            ) : (
              <List className="access-screen__invitations">
                {load.invitations.map((invitation) => (
                  <ListItem key={invitation.id}>
                    <span>
                      {labels.invitation(
                        roleNames.get(invitation.role_id) ?? invitation.role_id,
                        invitation.expires_at,
                      )}
                    </span>
                    <Button
                      variant="secondary"
                      type="button"
                      isDisabled={!canWrite || revokeId === invitation.id}
                      onClick={() => void revoke(invitation.id)}
                    >
                      {revokeId === invitation.id ? labels.revoking : labels.revoke}
                    </Button>
                  </ListItem>
                ))}
              </List>
            )}
          </section>
        </>
      )}
    </section>
  );
}
