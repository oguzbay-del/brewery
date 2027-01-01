import { useCallback, useState } from 'react';
import { ApiError, isForbidden } from '../api/errors';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { Button, Callout, DataTable, Dialog, StateView } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { PageHeader } from '../kit/PageHeader/PageHeader';
import { needsPasskey } from '../screens/members/api';
import { runStepUp } from '../screens/e48/api';
import { useLoad, useSubmit } from '../trade/hooks';
import type { WorkspaceMode } from '../shell/navigation';
import { listShares, removeShare, type Share } from './api';
import { shareText, type MySharesText } from './text';
import './sharing.css';

export interface MySharesScreenProps {
  workspaceId: string;
  /** Missing when the session had none; the server then checks alone. */
  mode?: WorkspaceMode;
  /** False while the module is read-only. */
  canWrite: boolean;
}

function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (match, name: string) => values[name] ?? match);
}

/** The reason that a removal needs the user to act first, or `null` for another failure. */
function stepUpText(error: unknown, text: MySharesText): string | null {
  if (!(error instanceof ApiError) || error.code !== 'step_up_required') return null;
  const codes = error.errors.map((issue) => issue.code);
  if (codes.includes('passkey_enrollment_required')) return text.enrollPasskey;
  return codes.includes('reauthentication_required') ? text.signInAgain : null;
}

/**
 * E41 (Home part): what the owner shared, with a way to end each share. Only a member with
 * `users.manage` of a Home workspace gets the list; the server checks it.
 */
export default function MySharesScreen({ workspaceId, mode, canWrite }: MySharesScreenProps) {
  const text = shareText(useLocale()).mine;
  if (mode === 'business') {
    return (
      <section className="shares">
        <PageHeader title={text.title} />
        <StateView kind="empty" title={text.notHome} />
      </section>
    );
  }
  return <Shares workspaceId={workspaceId} canWrite={canWrite} />;
}

function Shares({ workspaceId, canWrite }: { workspaceId: string; canWrite: boolean }) {
  const locale = useLocale();
  const text = shareText(locale).mine;
  const submit = useSubmit();
  const [question, setQuestion] = useState<Share | null>(null);
  const [notice, setNotice] = useState<'removed' | 'gone' | null>(null);
  /** The share that waits for a passkey check. */
  const [waiting, setWaiting] = useState<Share | null>(null);
  const [verifyFailed, setVerifyFailed] = useState(false);
  const data = useLoad(
    useCallback((signal: AbortSignal) => listShares(workspaceId, signal), [workspaceId]),
  );

  const recordName = (share: Share) =>
    share.record_name ?? (share.kind === 'batch' ? text.batch : text.recipe);
  const friendName = (share: Share) =>
    share.status === 'pending' ? '—' : (share.friend_name ?? text.unnamed);

  const remove = async (share: Share) => {
    setNotice(null);
    setWaiting(null);
    setVerifyFailed(false);
    let passkey = false;
    let gone = false;
    const done = await submit.run(async () => {
      try {
        await removeShare(workspaceId, share.id);
      } catch (error) {
        passkey = needsPasskey(error);
        gone = error instanceof ApiError && error.status === 404;
        throw error;
      }
    });
    if (passkey) {
      setWaiting(share);
    } else if (done || gone) {
      // 404: the share ended elsewhere, or the friend accepted the invitation in between.
      setNotice(done ? 'removed' : 'gone');
      data.reload();
    }
  };

  const verify = async () => {
    const share = waiting;
    if (!share) return;
    try {
      await runStepUp();
    } catch {
      setVerifyFailed(true);
      return;
    }
    void remove(share);
  };

  const failure = () => {
    if (waiting) {
      return (
        <Callout
          tone="warning"
          role="alert"
          title={verifyFailed ? text.verifyFailed : text.verifyTitle}
          action={<Button onPress={() => void verify()}>{text.verify}</Button>}
        />
      );
    }
    if (submit.error === null || notice === 'gone') return null;
    const stepUp = stepUpText(submit.error, text);
    return stepUp ? (
      <Callout
        tone="warning"
        role="alert"
        title={stepUp}
        action={<TextLink href="#/settings/security">{shareText(locale).securityLink}</TextLink>}
      />
    ) : (
      <Callout tone="error" role="alert" title={text.removeError} />
    );
  };

  const list = () => {
    if (data.status === 'loading') return <StateView kind="loading" title={text.loading} />;
    if (data.status === 'error') {
      const denied = isForbidden(data.error);
      return (
        <StateView
          kind="error"
          title={denied ? text.loadDenied : text.loadError}
          action={
            denied ? undefined : (
              <Button variant="secondary" onPress={data.reload}>
                {text.retry}
              </Button>
            )
          }
        />
      );
    }
    if (data.data.length === 0) {
      return <StateView kind="empty" title={text.emptyTitle} description={text.emptyBody} />;
    }
    return (
      <DataTable
        aria-label={text.title}
        rows={data.data}
        columns={[
          {
            id: 'record',
            header: text.record,
            isRowHeader: true,
            render: (share) => (
              <>
                {recordName(share)}
                <span className="shares__kind">
                  {share.kind === 'batch' ? text.batch : text.recipe} ·{' '}
                  {share.access === 'editor' ? shareText(locale).editor : shareText(locale).viewer}
                </span>
              </>
            ),
          },
          { id: 'friend', header: text.friend, render: friendName },
          {
            id: 'status',
            header: text.status,
            render: (share) =>
              share.expires_at
                ? fill(text.pending, { date: formatDay(share.expires_at, locale) })
                : text.accepted,
          },
          {
            id: 'since',
            header: text.since,
            render: (share) => formatDay(share.created_at, locale),
          },
          {
            id: 'actions',
            header: text.actions,
            render: (share) => {
              const pending = share.status === 'pending';
              return (
                <Button
                  size="sm"
                  variant="secondary"
                  isDisabled={!canWrite || submit.busy}
                  aria-label={fill(pending ? text.withdrawNamed : text.removeNamed, {
                    record: recordName(share),
                    friend: friendName(share),
                    date: formatDay(share.created_at, locale),
                  })}
                  onPress={() => setQuestion(share)}
                >
                  {pending ? text.withdraw : text.remove}
                </Button>
              );
            },
          },
        ]}
      />
    );
  };

  const asksPending = question?.status === 'pending';
  return (
    <section className="shares">
      <PageHeader title={text.title} description={text.body} />
      {notice && (
        <Callout
          tone={notice === 'removed' ? 'success' : 'warning'}
          role="status"
          title={text[notice]}
        />
      )}
      {failure()}
      {list()}
      <Dialog
        variant="confirmation"
        isOpen={question !== null}
        onOpenChange={(open) => {
          if (!open) setQuestion(null);
        }}
        title={asksPending ? text.withdrawTitle : text.removeTitle}
        cancelLabel={text.cancel}
        confirmLabel={asksPending ? text.withdraw : text.remove}
        onConfirm={() => {
          if (question) void remove(question);
          setQuestion(null);
        }}
      >
        <p>{asksPending ? text.withdrawBody : text.removeBody}</p>
      </Dialog>
    </section>
  );
}
