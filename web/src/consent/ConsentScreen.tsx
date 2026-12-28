import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/errors';
import { useTranslate } from '../i18n/useText';
import { Button } from '../kit/Button/Button';
import { Callout } from '../kit/Callout/Callout';
import { StateView } from '../kit/StateView/StateView';
import { rememberReturnHash, SIGNIN_HASH } from '../shell/signInLink';
import {
  decideConsentRequest,
  getConsentRequest,
  type ConsentRequestView,
  type ConsentWorkspace,
  type Decision,
} from './api';
import { isSafeRedirect } from './redirect';
import { COSTS_SCOPE, defaultScopes, newScopes, scopeTextKey, scopesToSend } from './scopes';
import './consent.css';
import {
  DescList,
  Detail,
  FieldSet,
  Form,
  Heading,
  Input,
  Label,
  Legend,
  Term,
  TextLink,
} from '../kit/Elements/Elements';

export interface ConsentScreenProps {
  request: string;
  /** Leaves the app for the address of the client. Tests replace it. */
  navigate?: (url: string) => void;
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; view: ConsentRequestView }
  | { kind: 'expired' }
  | { kind: 'error' };

type SendState =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'done'; url: string }
  | { kind: 'unsafe' }
  | { kind: 'error' };

interface Choice {
  workspaceId: string | null;
  checked: ReadonlySet<string>;
}

const INELIGIBLE_REASONS = new Set(['business_only', 'plan_required', 'mcp_disabled']);

function assignLocation(url: string): void {
  window.location.assign(url);
}

function initialChoice(view: ConsentRequestView): Choice {
  const eligible = view.workspaces.filter((workspace) => workspace.eligible);
  const only = eligible.length === 1 ? (eligible[0] ?? null) : null;
  return { workspaceId: only?.id ?? null, checked: defaultScopes(view, only) };
}

function goToSignIn(): void {
  rememberReturnHash(window.location.hash);
  window.location.replace(SIGNIN_HASH);
}

/** The consent page of the authorization server (ADR-0015 rule 8). */
export default function ConsentScreen({ request, navigate = assignLocation }: ConsentScreenProps) {
  const t = useTranslate();
  const [load, setLoad] = useState<LoadState>(request ? { kind: 'loading' } : { kind: 'expired' });
  const [attempt, setAttempt] = useState(0);
  const [choice, setChoice] = useState<Choice>({ workspaceId: null, checked: new Set() });
  const [send, setSend] = useState<SendState>({ kind: 'idle' });
  const sendingRef = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    getConsentRequest(request, controller.signal).then(
      (view) => {
        if (controller.signal.aborted) return;
        setChoice(initialChoice(view));
        setLoad({ kind: 'ready', view });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const status = error instanceof ApiError ? error.status : null;
        if (status === 401) goToSignIn();
        else setLoad({ kind: status === 404 ? 'expired' : 'error' });
      },
    );
    return () => controller.abort();
  }, [request, attempt]);

  // The result replaces the controls, so focus moves to the heading of the page.
  const settled = load.kind === 'expired' || send.kind === 'done' || send.kind === 'unsafe';
  useEffect(() => {
    if (settled) headingRef.current?.focus();
  }, [settled]);

  const view = load.kind === 'ready' ? load.view : null;
  const workspace =
    view?.workspaces.find((item) => item.id === choice.workspaceId && item.eligible) ?? null;
  const toSend = view && workspace ? scopesToSend(view, workspace, choice.checked) : [];

  async function decide(decision: Decision) {
    if (sendingRef.current) return;
    sendingRef.current = true;
    setSend({ kind: 'pending' });
    try {
      const { redirect_to: url } = await decideConsentRequest(request, decision);
      if (!isSafeRedirect(url)) {
        setSend({ kind: 'unsafe' });
        return;
      }
      // The request is used now, so the guard stays set.
      setSend({ kind: 'done', url });
      navigate(url);
    } catch (error) {
      sendingRef.current = false;
      const status = error instanceof ApiError ? error.status : null;
      if (status === 401) goToSignIn();
      if (status === 404) setLoad({ kind: 'expired' });
      setSend(status === 404 || status === 401 ? { kind: 'idle' } : { kind: 'error' });
    }
  }

  function chooseWorkspace(next: ConsentWorkspace) {
    if (!view) return;
    setChoice({ workspaceId: next.id, checked: defaultScopes(view, next) });
  }

  function toggle(scope: string, on: boolean) {
    setChoice((current) => {
      const checked = new Set(current.checked);
      if (on) checked.add(scope);
      else checked.delete(scope);
      return { ...current, checked };
    });
  }

  return (
    <section className="consent" aria-labelledby="consent-title">
      <Heading level={1} id="consent-title" ref={headingRef} tabIndex={-1}>
        {t('ui.consent.title')}
      </Heading>
      {load.kind === 'loading' && <StateView kind="loading" title={t('ui.consent.loading')} />}
      {load.kind === 'expired' && (
        <StateView
          kind="error"
          title={t('ui.consent.expired_title')}
          description={t('ui.consent.expired')}
        />
      )}
      {load.kind === 'error' && (
        <div className="consent__failure">
          <p className="consent__error" role="alert">
            {t('ui.consent.load_error')}
          </p>
          <Button
            variant="secondary"
            onPress={() => {
              setLoad({ kind: 'loading' });
              setAttempt((count) => count + 1);
            }}
          >
            {t('ui.consent.retry')}
          </Button>
        </div>
      )}
      {send.kind === 'done' && (
        <div role="status">
          <p>{t('ui.consent.returning')}</p>
          <TextLink href={send.url}>{t('ui.consent.return_link')}</TextLink>
        </div>
      )}
      {send.kind === 'unsafe' && (
        <p className="consent__error" role="alert">
          {t('ui.consent.bad_redirect')}
        </p>
      )}
      {view && send.kind !== 'done' && send.kind !== 'unsafe' && (
        <Form
          onSubmit={(event) => {
            event.preventDefault();
            if (!workspace || toSend.length === 0) return;
            void decide({ decision: 'approve', workspace_id: workspace.id, scopes: toSend });
          }}
        >
          <ClientCard view={view} />
          <WorkspaceChoice
            view={view}
            selectedId={workspace?.id ?? null}
            disabled={send.kind === 'pending'}
            onChoose={chooseWorkspace}
          />
          <ScopeChoice
            view={view}
            workspace={workspace}
            checked={choice.checked}
            disabled={send.kind === 'pending'}
            onToggle={toggle}
          />
          <div className="consent__fixed">
            <p>{t('ui.consent.limits')}</p>
            <p>{t('ui.consent.remove_later')}</p>
          </div>
          <div aria-live="assertive">
            {send.kind === 'error' && (
              <p className="consent__error" role="alert">
                {t('ui.consent.decide_error')}
              </p>
            )}
          </div>
          {send.kind === 'pending' && <p role="status">{t('ui.consent.sending')}</p>}
          <div className="consent__actions">
            <Button
              variant="secondary"
              isDisabled={send.kind === 'pending'}
              onPress={() => void decide({ decision: 'deny' })}
            >
              {t('ui.consent.refuse')}
            </Button>
            <Button type="submit" isDisabled={send.kind === 'pending' || toSend.length === 0}>
              {t('ui.consent.approve')}
            </Button>
          </div>
        </Form>
      )}
    </section>
  );
}

/**
 * Who asks. The logo of the client is not loaded: a remote image would tell an unverified
 * client the address of the user.
 */
function ClientCard({ view }: { view: ConsentRequestView }) {
  const t = useTranslate();
  const { client } = view;
  const name = client.client_name.trim();
  return (
    <div className="consent__client">
      <div className="consent__identity">
        <span className="consent__initial" aria-hidden="true">
          {(Array.from(name)[0] ?? '?').toUpperCase()}
        </span>
        <div>
          <Heading level={2}>
            <bdi>{name}</bdi>
          </Heading>
          <span className="consent__badge">{t('ui.consent.unverified')}</span>
        </div>
      </div>
      <p>{t('ui.consent.intro')}</p>
      <p className="consent__muted">{t('ui.consent.unverified_detail')}</p>
      <DescList className="consent__addresses">
        <Term>{t('ui.consent.client_address')}</Term>
        <Detail>{client.client_id_host || t('ui.consent.client_address_none')}</Detail>
        <Term>{t('ui.consent.redirect_address')}</Term>
        <Detail>{client.redirect_host || t('ui.consent.redirect_app')}</Detail>
      </DescList>
      {client.localhost_redirect && (
        <Callout tone="warning" title={t('ui.consent.localhost_warning')} />
      )}
    </div>
  );
}

function WorkspaceChoice({
  view,
  selectedId,
  disabled,
  onChoose,
}: {
  view: ConsentRequestView;
  selectedId: string | null;
  disabled: boolean;
  onChoose: (workspace: ConsentWorkspace) => void;
}) {
  const t = useTranslate();
  const none = !view.workspaces.some((workspace) => workspace.eligible);
  return (
    <FieldSet className="consent__group">
      <Legend>{t('ui.consent.workspace_legend')}</Legend>
      <p className="consent__muted">{t('ui.consent.workspace_help')}</p>
      {none && <Callout tone="warning" title={t('ui.consent.no_workspace')} />}
      {view.workspaces.map((workspace) => {
        const reason = workspace.ineligible_reason ?? '';
        const reasonId = `consent-reason-${workspace.id}`;
        return (
          <div className="consent__option" key={workspace.id}>
            <Label>
              <Input
                type="radio"
                name="consent-workspace"
                value={workspace.id}
                checked={selectedId === workspace.id}
                disabled={disabled || !workspace.eligible}
                aria-describedby={workspace.eligible ? undefined : reasonId}
                onChange={() => onChoose(workspace)}
              />
              <span>{workspace.name}</span>
            </Label>
            {!workspace.eligible && (
              <p className="consent__note" id={reasonId}>
                {t(`ui.consent.reason_${INELIGIBLE_REASONS.has(reason) ? reason : 'other'}`)}
              </p>
            )}
          </div>
        );
      })}
    </FieldSet>
  );
}

function ScopeChoice({
  view,
  workspace,
  checked,
  disabled,
  onToggle,
}: {
  view: ConsentRequestView;
  workspace: ConsentWorkspace | null;
  checked: ReadonlySet<string>;
  disabled: boolean;
  onToggle: (scope: string, on: boolean) => void;
}) {
  const t = useTranslate();
  const listed = newScopes(view, workspace);
  const hasGrant = (workspace?.granted_scopes.length ?? 0) > 0;
  const groups = [
    { legend: t('ui.consent.read_legend'), items: listed.filter((item) => !item.write) },
    { legend: t('ui.consent.write_legend'), items: listed.filter((item) => item.write) },
  ];
  return (
    <>
      {hasGrant && (
        <p>{t(listed.length > 0 ? 'ui.consent.already_granted' : 'ui.consent.nothing_new')}</p>
      )}
      {groups.map(
        (group) =>
          group.items.length > 0 && (
            <FieldSet className="consent__group" key={group.legend}>
              <Legend>{group.legend}</Legend>
              {group.items.map(({ scope }) => {
                const key = scopeTextKey(scope);
                const blocked = workspace !== null && !workspace.allowed_scopes.includes(scope);
                const costs = scope === COSTS_SCOPE;
                const id = `consent-scope-${scope.replace(':', '-')}`;
                const describedBy = [costs && `${id}-warning`, blocked && `${id}-blocked`]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <div
                    className={costs ? 'consent__option consent__option--costs' : 'consent__option'}
                    key={scope}
                  >
                    <Label>
                      <Input
                        type="checkbox"
                        checked={!blocked && checked.has(scope)}
                        disabled={disabled || workspace === null || blocked}
                        aria-describedby={describedBy || undefined}
                        onChange={(event) => onToggle(scope, event.currentTarget.checked)}
                      />
                      <span>{key ? t(key) : scope}</span>
                    </Label>
                    {costs && (
                      <p className="consent__warning" id={`${id}-warning`}>
                        {t('ui.consent.costs_warning')}
                      </p>
                    )}
                    {blocked && (
                      <p className="consent__note" id={`${id}-blocked`}>
                        {t('ui.consent.role_blocked')}
                      </p>
                    )}
                  </div>
                );
              })}
            </FieldSet>
          ),
      )}
    </>
  );
}
