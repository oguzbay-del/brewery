import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../../api/errors';
import { resolveLocale } from '../../i18n/catalog';
import { Button, type StatusBadgeProps } from '../../kit';
import { E63Screen, type E63ScreenProps } from './E63Screen';
import {
  addSupportMessage,
  createSupportRequest,
  getSupportRequest,
  listSupportRequests,
  resolveSupportRequest,
  type RequestDetail,
  type SupportRequest,
} from './api';
import {
  createSupportGrant,
  listSupportAccessHistory,
  revokeSupportGrant,
  type Grant,
} from './grantsApi';
import { e63Text, type E63RouteText } from './text';

export interface E63RouteProps {
  workspaceId: string;
  locale?: 'tr' | 'en';
  /** Makes the `Idempotency-Key` of a create call. Tests replace it. */
  newKey?: () => string;
}

/** The topics that the server accepts (`support.rs`, `TOPICS`). The labels are in `text.ts`. */
const TOPICS = ['account', 'subscription', 'recipes', 'device', 'other'] as const;

type ReadyProps = Extract<E63ScreenProps, { kind: 'ready' }>;

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; requests: SupportRequest[] }
  | { kind: 'failed'; status: number | null };

type Thread =
  | { id: string; kind: 'loading' }
  | { id: string; kind: 'ready'; detail: RequestDetail }
  | { id: string; kind: 'failed' };

interface Draft {
  topic: string;
  message: string;
  access: boolean;
}

function statusOf(error: unknown): number | null {
  return error instanceof ApiError ? error.status : null;
}

function failureText(error: unknown, text: E63RouteText): { title: string; detail: string } {
  const status = statusOf(error);
  if (status === 403 || status === 409 || status === 429) return text.failure[`${status}`];
  return text.failure.other;
}

function statusBadge(status: string, text: E63RouteText): StatusBadgeProps {
  const tone: StatusBadgeProps['tone'] =
    status === 'answered' ? 'success' : status === 'open' ? 'info' : 'neutral';
  return { tone, label: text.statuses[status] ?? status };
}

/** The first non-empty line of the message, cut to the server limit of 200 characters. */
export function titleFromMessage(message: string): string {
  const line = message
    .split('\n')
    .map((part) => part.trim())
    .find((part) => part !== '');
  return Array.from(line ?? '')
    .slice(0, 200)
    .join('');
}

/**
 * E63 / pane-yd: help and support on the web (support requests, messages and access grants).
 * The key resets every workspace-bound state (list, thread, grants, drafts, busy and alert)
 * when the workspace changes, so no request, thread or grant of the old workspace stays visible
 * or can be sent with the new workspace id.
 */
export function E63Route(props: E63RouteProps) {
  return <E63RouteBody key={props.workspaceId} {...props} />;
}

function E63RouteBody({
  workspaceId,
  locale = resolveLocale(),
  newKey = () => crypto.randomUUID(),
}: E63RouteProps) {
  const text = e63Text(locale);
  const time = useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' }),
    [locale],
  );
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // `null`: the caller has no `support.grant` permission or the history did not load.
  const [grants, setGrants] = useState<Grant[] | null>(null);
  const [grantsAttempt, setGrantsAttempt] = useState(0);
  const [query, setQuery] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [thread, setThread] = useState<Thread | null>(null);
  const [threadAttempt, setThreadAttempt] = useState(0);
  const [reply, setReply] = useState('');
  const [busy, setBusy] = useState(false);
  const [alert, setAlert] = useState<{ title: string; detail: string } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listSupportRequests(workspaceId).then(
      (page) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', requests: page.items });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: 'failed', status: statusOf(error) });
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);

  useEffect(() => {
    let active = true;
    listSupportAccessHistory(workspaceId).then(
      (history) => {
        if (active) setGrants(history.grants);
      },
      () => {
        if (active) setGrants(null);
      },
    );
    return () => {
      active = false;
    };
  }, [workspaceId, grantsAttempt]);

  const threadId = thread?.id ?? null;
  useEffect(() => {
    if (threadId === null) return;
    let active = true;
    getSupportRequest(workspaceId, threadId).then(
      (detail) => {
        if (active) setThread({ id: threadId, kind: 'ready', detail });
      },
      (error: unknown) => {
        if (!active) return;
        setThread({ id: threadId, kind: 'failed' });
        setAlert(failureText(error, text));
      },
    );
    return () => {
      active = false;
    };
  }, [workspaceId, threadId, threadAttempt, text]);

  const reloadList = useCallback(() => setAttempt((n) => n + 1), []);
  const reloadThread = useCallback(() => setThreadAttempt((n) => n + 1), []);

  const run = useCallback(
    async (action: () => Promise<void>) => {
      setBusy(true);
      setAlert(null);
      try {
        await action();
      } catch (error) {
        setAlert(failureText(error, text));
      } finally {
        setBusy(false);
      }
    },
    [text],
  );

  const submitDraft = useCallback(() => {
    if (!draft) return;
    const title = titleFromMessage(draft.message);
    if (title === '') return;
    void run(async () => {
      const created = await createSupportRequest(
        workspaceId,
        { topic: draft.topic, title, body: draft.message },
        newKey(),
      );
      setDraft(null);
      setThread({ id: created.request.id, kind: 'ready', detail: created });
      reloadList();
      if (draft.access) {
        // The server sets the time limit when `hours` is absent (72 hours).
        await createSupportGrant(workspaceId, { request_id: created.request.id }, newKey());
        setGrantsAttempt((n) => n + 1);
      }
    });
  }, [draft, run, workspaceId, newKey, reloadList]);

  const sendReply = useCallback(() => {
    if (!threadId || reply.trim() === '') return;
    void run(async () => {
      await addSupportMessage(workspaceId, threadId, { body: reply }, newKey());
      setReply('');
      reloadThread();
      reloadList();
    });
  }, [threadId, reply, run, workspaceId, newKey, reloadThread, reloadList]);

  const resolve = useCallback(() => {
    if (!threadId) return;
    void run(async () => {
      const detail = await resolveSupportRequest(workspaceId, threadId);
      setThread({ id: threadId, kind: 'ready', detail });
      reloadList();
    });
  }, [threadId, run, workspaceId, reloadList]);

  const revoke = useCallback(
    (grantId: string) => {
      void run(async () => {
        await revokeSupportGrant(workspaceId, grantId);
        setGrantsAttempt((n) => n + 1);
      });
    },
    [run, workspaceId],
  );

  if (load.kind === 'loading') {
    return <E63Screen title={text.title} kind="loading" status={{ title: text.loadingTitle }} />;
  }
  if (load.kind === 'failed') {
    if (load.status === 403) {
      return (
        <E63Screen
          title={text.title}
          kind="permission"
          status={{ title: text.permissionTitle, description: text.permissionDetail }}
        />
      );
    }
    return (
      <E63Screen
        title={text.title}
        kind="error"
        status={{
          title: text.errorTitle,
          description: text.errorDetail,
          action: (
            <Button
              variant="secondary"
              onPress={() => {
                setLoad({ kind: 'loading' });
                reloadList();
              }}
            >
              {text.retry}
            </Button>
          ),
        }}
      />
    );
  }

  const canGrant = grants !== null;
  const activeGrant =
    thread && grants
      ? grants.find((grant) => grant.request_id === thread.id && !grant.revoked_at)
      : undefined;

  const props: ReadyProps = {
    title: text.title,
    description: text.description,
    kind: 'ready',
    alert: alert ?? undefined,
    help: {
      title: text.helpTitle,
      search: {
        label: text.helpSearch,
        clearLabel: text.helpClear,
        description: text.helpUnavailable,
        value: query,
        onChange: setQuery,
      },
      articles: [],
    },
    requests: {
      title: text.requestsTitle,
      items: load.requests.map((request) => ({
        id: request.id,
        label: request.title,
        reference: `#${request.public_number} · ${text.topics[request.topic] ?? request.topic}`,
        status: statusBadge(request.status, text),
        onPress: () => {
          setReply('');
          setThread({ id: request.id, kind: 'loading' });
        },
      })),
      open: {
        label: text.newRequest,
        disabled: busy,
        onPress: () => setDraft({ topic: 'other', message: '', access: false }),
      },
      empty: { title: text.requestsEmpty, description: text.requestsEmptyDetail },
    },
  };

  if (draft) {
    props.draft = {
      title: text.draftTitle,
      topic: {
        label: text.topic,
        options: TOPICS.map((topic) => ({ value: topic, label: text.topics[topic] ?? topic })),
        value: draft.topic,
        onChange: (topic) => setDraft({ ...draft, topic }),
      },
      message: {
        label: text.message,
        value: draft.message,
        onChange: (message) => setDraft({ ...draft, message }),
        submit: {
          label: text.send,
          onPress: submitDraft,
          disabled: busy || titleFromMessage(draft.message) === '',
        },
      },
      access: canGrant
        ? {
            label: text.access,
            description: text.accessDetail,
            isSelected: draft.access,
            onChange: (access) => setDraft({ ...draft, access }),
          }
        : undefined,
      notice: { title: text.noticeTitle, detail: text.noticeDetail },
      cancel: { label: text.cancel, onPress: () => setDraft(null), disabled: busy },
    };
  }

  if (thread?.kind === 'ready') {
    const { request, messages } = thread.detail;
    const closed = request.status === 'closed';
    props.thread = {
      title: `#${request.public_number} · ${request.title}`,
      status: statusBadge(request.status, text),
      events: messages.map((message) => ({
        id: message.id,
        author: message.author === 'customer' ? text.you : text.support,
        time: time.format(new Date(message.created_at)),
        text: message.retracted ? text.retracted : message.body,
      })),
      access: activeGrant
        ? {
            title: text.accessUntil,
            detail: text.accessUntilDetail.replace(
              '{time}',
              time.format(new Date(activeGrant.ends_at)),
            ),
          }
        : undefined,
      // A closed request takes no message. The server checks it too.
      reply: closed
        ? undefined
        : {
            label: text.reply,
            value: reply,
            onChange: setReply,
            submit: {
              label: text.replySend,
              onPress: sendReply,
              disabled: busy || reply.trim() === '',
            },
          },
      resolve:
        request.status === 'open' || request.status === 'answered'
          ? { label: text.resolve, onPress: resolve, disabled: busy }
          : undefined,
      revokeAccess: activeGrant
        ? { label: text.revokeAccess, onPress: () => revoke(activeGrant.id), disabled: busy }
        : undefined,
    };
  } else if (thread?.kind === 'loading') {
    props.thread = {
      title: text.threadLoading,
      status: { tone: 'neutral', label: text.threadLoading },
      events: [],
    };
  }

  return <E63Screen {...props} />;
}
