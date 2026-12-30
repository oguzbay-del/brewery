import { useCallback, useState } from 'react';
import {
  Button,
  Callout,
  DataTable,
  Dialog,
  StateView,
  StatusBadge,
  TextField,
  Toggle,
  type DataTableColumn,
  type StatusTone,
} from '../kit';
import { Detail, DescList, Heading, TextLink, Term } from '../kit/Elements/Elements';
import {
  getSupportRequest,
  postSupportRequestMessage,
  type SupportRequest,
  type SupportRequestMessage,
} from './api';
import { translate, type Locale } from './catalog';
import { describeSupportError } from './errorState';
import { formatTimestamp } from './format';
import { validateReason } from './forms';

interface RequestScreenProps {
  locale: Locale;
  number: number;
  onBack: () => void;
}

const BODY_MAX = 20_000;

function messageType(message: SupportRequestMessage): 'note' | 'reply' | 'customer' | 'support' {
  if (message.visibility === 'internal') return 'note';
  if (message.author_kind === 'customer') return 'customer';
  if (message.author_kind === 'staff') return 'reply';
  return 'support';
}

function typeTone(message: SupportRequestMessage): StatusTone {
  const kind = messageType(message);
  if (kind === 'note') return 'warning';
  if (kind === 'customer') return 'info';
  return 'neutral';
}

function statusTone(status: string): StatusTone {
  if (status === 'open') return 'info';
  if (status === 'answered') return 'warning';
  return 'neutral';
}

function typeLabel(locale: Locale, message: SupportRequestMessage): string {
  const kind = messageType(message);
  if (kind === 'note') return translate(locale, 'request.typeNote');
  if (kind === 'customer') return translate(locale, 'request.typeCustomer');
  if (kind === 'reply') return translate(locale, 'request.typeReply');
  return translate(locale, 'request.typeSupport');
}

/** The private support repository (`owner/name`). The owner sets it at build time. */
function githubUrl(issueNumber: number): string | null {
  const repo = import.meta.env.VITE_SUPPORT_GITHUB_REPO as string | undefined;
  return repo ? `https://github.com/${repo}/issues/${String(issueNumber)}` : null;
}

type MessageRow = SupportRequestMessage & { id: string };

function GithubReference({ locale, issue }: { locale: Locale; issue: number | null }) {
  if (issue === null) return translate(locale, 'request.noGithubLink');
  const label = translate(locale, 'request.githubLink', { issue: String(issue) });
  const url = githubUrl(issue);
  if (url === null) return label;
  return (
    <TextLink href={url} target="_blank" rel="noreferrer">
      {label}
    </TextLink>
  );
}

export function RequestScreen({ locale, number, onBack }: RequestScreenProps) {
  const [reason, setReason] = useState('');
  const [request, setRequest] = useState<SupportRequest | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [reasonConfirmed, setReasonConfirmed] = useState(false);

  const [draft, setDraft] = useState('');
  const [internal, setInternal] = useState(false);
  const [sendError, setSendError] = useState<unknown>(null);
  const [validation, setValidation] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(
    async (why: string) => {
      setLoading(true);
      setError(null);
      try {
        const found = await getSupportRequest(number, why);
        setRequest(found);
      } catch (caught) {
        setRequest(null);
        setError(caught);
      } finally {
        setLoading(false);
      }
    },
    [number],
  );

  const checkReason = (value: string): boolean => {
    const violation = validateReason(value);
    const problem = violation ? translate(locale, violation.key) : null;
    setReasonError(problem);
    return problem === null;
  };

  const openRequest = () => {
    if (!checkReason(reason)) return;
    setReasonConfirmed(true);
    void load(reason.trim());
  };

  const refreshRequest = () => {
    if (!checkReason(reason)) return;
    void load(reason.trim());
  };

  const submit = () => {
    if (draft.trim().length === 0) {
      setValidation(translate(locale, 'validation.bodyRequired'));
      return;
    }
    if (Array.from(draft).length > BODY_MAX) {
      setValidation(translate(locale, 'validation.bodyTooLong'));
      return;
    }
    if (!checkReason(reason)) return;
    setValidation(null);
    // A reply reaches the customer, so it needs a confirmation. An internal note does not.
    if (internal) void send();
    else setConfirming(true);
  };

  const send = async () => {
    setConfirming(false);
    setSendError(null);
    setSent(false);
    setSending(true);
    try {
      await postSupportRequestMessage(number, {
        body: draft,
        internal,
        reason: reason.trim(),
      });
      setDraft('');
      setSent(true);
      await load(reason.trim());
    } catch (caught) {
      setSendError(caught);
    } finally {
      setSending(false);
    }
  };

  const columns: DataTableColumn<MessageRow>[] = [
    {
      id: 'type',
      header: translate(locale, 'request.colType'),
      isRowHeader: true,
      render: (row) => <StatusBadge tone={typeTone(row)} label={typeLabel(locale, row)} />,
    },
    {
      id: 'created_at',
      header: translate(locale, 'request.colTime'),
      render: (row) => formatTimestamp(row.created_at, locale),
    },
    {
      id: 'body',
      header: translate(locale, 'request.colMessage'),
      render: (row) =>
        row.retracted ? (
          <StatusBadge tone="neutral" label={translate(locale, 'request.retracted')} />
        ) : (
          <span className="support-message-body">{row.body}</span>
        ),
    },
  ];

  const errorCopy = error === null ? null : describeSupportError(error, locale);
  const sendErrorCopy = sendError === null ? null : describeSupportError(sendError, locale);

  return (
    <section className="support-panel">
      <div className="support-header">
        <div>
          <Heading level={1}>{translate(locale, 'request.title')}</Heading>
          <p>{translate(locale, 'request.subtitle', { number: String(number) })}</p>
        </div>
        <Button variant="secondary" onPress={onBack}>
          {translate(locale, 'common.back')}
        </Button>
      </div>

      <div className="support-section">
        {!reasonConfirmed && (
          <Callout tone="info" title={translate(locale, 'request.reasonNotice')}>
            {translate(locale, 'request.reasonNotice')}
          </Callout>
        )}
        {reasonConfirmed && (
          <DescList>
            <Term>{translate(locale, 'common.reasonLabel')}</Term>
            <Detail>{reason.trim()}</Detail>
          </DescList>
        )}
        <div className="support-field-row">
          <TextField
            label={translate(locale, 'common.reasonLabel')}
            placeholder={translate(locale, 'common.reasonPlaceholder')}
            value={reason}
            isInvalid={reasonError !== null}
            validationBehavior="aria"
            onChange={(value) => {
              setReason(value);
              setReasonError(null);
            }}
            errorMessage={reasonError ?? undefined}
          />
          {reasonConfirmed ? (
            <Button variant="secondary" onPress={refreshRequest} aria-busy={loading}>
              {translate(locale, 'common.refresh')}
            </Button>
          ) : (
            <Button onPress={openRequest} aria-busy={loading}>
              {translate(locale, 'request.open')}
            </Button>
          )}
        </div>
      </div>

      {loading && <StateView kind="loading" title={translate(locale, 'request.loading')} />}

      {errorCopy && (
        <StateView
          kind="error"
          title={errorCopy.title}
          description={errorCopy.description}
          action={
            errorCopy.retryable ? (
              <Button variant="secondary" onPress={refreshRequest}>
                {translate(locale, 'common.retry')}
              </Button>
            ) : undefined
          }
        />
      )}

      {!loading && !errorCopy && request && (
        <>
          <div className="support-section">
            <Heading level={2}>{request.title}</Heading>
            <DescList>
              <Term>{translate(locale, 'request.numberLabel')}</Term>
              <Detail>{String(request.public_number)}</Detail>
              <Term>{translate(locale, 'request.statusLabel')}</Term>
              <Detail>
                <StatusBadge tone={statusTone(request.status)} label={request.status} />
              </Detail>
              <Term>{translate(locale, 'request.topicLabel')}</Term>
              <Detail>{request.topic}</Detail>
              <Term>{translate(locale, 'request.kindLabel')}</Term>
              <Detail>{request.kind}</Detail>
              <Term>{translate(locale, 'request.workspaceLabel')}</Term>
              <Detail>{request.workspace_id}</Detail>
              <Term>{translate(locale, 'request.githubLabel')}</Term>
              <Detail>
                <GithubReference locale={locale} issue={request.github_issue_number} />
              </Detail>
            </DescList>
          </div>

          <div className="support-section">
            <Heading level={2}>{translate(locale, 'request.timelineTitle')}</Heading>
            {request.messages.length === 0 ? (
              <StateView
                kind="empty"
                title={translate(locale, 'request.noMessages')}
                description={translate(locale, 'request.noMessagesDescription')}
              />
            ) : (
              <DataTable
                aria-label={translate(locale, 'request.timelineLabel')}
                columns={columns}
                rows={request.messages.map((message, index) => ({
                  ...message,
                  id: `${message.id}-${String(index)}`,
                }))}
                density="compact"
              />
            )}
          </div>
        </>
      )}

      {reasonConfirmed && request && (
        <div className="support-section">
          <Heading level={2}>{translate(locale, 'request.replyTitle')}</Heading>
          <Callout tone="info" title={translate(locale, 'request.replyNotice')}>
            {translate(locale, 'request.replyNotice')}
          </Callout>
          <TextField
            label={translate(locale, 'request.replyLabel')}
            placeholder={translate(locale, 'request.replyPlaceholder')}
            value={draft}
            isInvalid={validation !== null}
            validationBehavior="aria"
            onChange={(value) => {
              setDraft(value);
              setValidation(null);
            }}
            errorMessage={validation ?? undefined}
          />
          <Toggle
            isSelected={internal}
            onChange={setInternal}
            label={translate(locale, 'request.internalLabel')}
          />
          <div className="support-inline-actions">
            <Button onPress={submit} isDisabled={sending} aria-busy={sending}>
              {internal
                ? translate(locale, 'request.sendNote')
                : translate(locale, 'request.sendReply')}
            </Button>
          </div>
          <Dialog
            variant="confirmation"
            isOpen={confirming}
            onOpenChange={setConfirming}
            title={translate(locale, 'dialog.confirmTitle')}
            cancelLabel={translate(locale, 'dialog.cancel')}
            confirmLabel={translate(locale, 'dialog.confirm')}
            onConfirm={() => void send()}
          >
            <p>{translate(locale, 'request.replyConfirm')}</p>
          </Dialog>
          {sent && (
            <p className="support-notice" role="status">
              {translate(locale, 'request.sent')}
            </p>
          )}
          {sendErrorCopy && (
            <StateView
              kind="error"
              title={sendErrorCopy.title}
              description={sendErrorCopy.description}
              action={
                sendErrorCopy.retryable ? (
                  <Button variant="secondary" onPress={() => void send()}>
                    {translate(locale, 'common.retry')}
                  </Button>
                ) : undefined
              }
            />
          )}
        </div>
      )}
    </section>
  );
}
