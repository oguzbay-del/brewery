import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { resolveLocale, translate } from '../../i18n/catalog';
import { StateView } from '../../kit';
import { useModuleAccess } from '../../modules/ModulesProvider';
import {
  actionNotification,
  HISTORY_STATUSES,
  INBOX_STATUSES,
  listNotifications,
  type Notification,
  type NotificationAction,
} from './api';
import { notificationInboxText } from './text';
import { catalogNotificationText } from './notificationText';
import { noticeHash } from './tradeNotices';
import { announceNotificationChange, subscribeNotificationChanges } from '../live/events';
import './notification-inbox.css';
import {
  DescList,
  Detail,
  Heading,
  Input,
  Label,
  List,
  ListItem,
  Term,
} from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

type View = 'inbox' | 'history';
type LoadState =
  | { workspaceId: string; kind: 'loading' }
  | { workspaceId: string; kind: 'error'; denied: boolean }
  | { workspaceId: string; kind: 'ready'; items: Notification[]; historyCursor: string | null };

export interface NotificationInboxProps {
  workspaceId: string;
  onOpenBatch?: (batchId: string) => void;
  /** Opens the record of a business alert by its hash route. */
  onOpenRecord?: (hash: string) => void;
  resolveNotificationText?: (notification: Notification) => string;
}

function isInboxNotification(item: Notification): boolean {
  return item.status === 'open' || item.status === 'snoozed';
}

function actionWindowConfirmed(action: NotificationAction, confirmText: string): boolean {
  return action === 'postpone' || window.confirm(confirmText);
}

function merged(current: Notification[], next: Notification[]): Notification[] {
  return [...new Map([...current, ...next].map((item) => [item.id, item])).values()];
}

/** Every open notification, and the first page of the history. The history grows without end. */
async function loadNotifications(
  workspaceId: string,
  signal: AbortSignal,
): Promise<{ items: Notification[]; historyCursor: string | null }> {
  const history = listNotifications(workspaceId, HISTORY_STATUSES, null, signal);
  // The inbox can fail first; the history request must not stay without a handler.
  history.catch(() => undefined);
  let items: Notification[] = [];
  let cursor: string | null = null;
  do {
    const page = await listNotifications(workspaceId, INBOX_STATUSES, cursor, signal);
    items = merged(items, page.items);
    cursor = page.next_cursor ?? null;
  } while (cursor);
  const first = await history;
  return { items: merged(items, first.items), historyCursor: first.next_cursor ?? null };
}

export default function NotificationInbox({
  workspaceId,
  onOpenBatch,
  onOpenRecord,
  resolveNotificationText = catalogNotificationText,
}: NotificationInboxProps) {
  const strings = notificationInboxText();
  const detailHeadingId = useId();
  const access = useModuleAccess('core');
  const [load, setLoad] = useState<LoadState>({ workspaceId, kind: 'loading' });
  const [reload, setReload] = useState(0);
  const [view, setView] = useState<View>('inbox');
  const [selectedId, setSelectedId] = useState<{ workspaceId: string; id: string } | null>(null);
  const [pendingWorkspace, setPendingWorkspace] = useState<string | null>(null);
  const [deniedWorkspace, setDeniedWorkspace] = useState<string | null>(null);
  const [actionErrorWorkspace, setActionErrorWorkspace] = useState<string | null>(null);
  const [postponeUntil, setPostponeUntil] = useState('');
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreFailed, setMoreFailed] = useState(false);
  const activeWorkspace = useRef(workspaceId);
  const loadGeneration = useRef(0);

  useEffect(() => {
    activeWorkspace.current = workspaceId;
    loadGeneration.current += 1;
    const controller = new AbortController();
    loadNotifications(workspaceId, controller.signal).then(
      (loaded) => {
        if (!controller.signal.aborted) {
          setLoadingMore(false);
          setMoreFailed(false);
          setLoad({ workspaceId, kind: 'ready', ...loaded });
          setSelectedId((current) => (current?.workspaceId === workspaceId ? current : null));
        }
      },
      (cause: unknown) => {
        if (!controller.signal.aborted) {
          setLoad({
            workspaceId,
            kind: 'error',
            denied: cause instanceof ApiError && cause.status === 403,
          });
        }
      },
    );
    return () => controller.abort();
  }, [workspaceId, reload]);

  // A live event adds the new notifications. It does not read the inbox again from the start, so
  // the selection, the history pages and a running action stay.
  useEffect(() => {
    const controller = new AbortController();
    const unsubscribe = subscribeNotificationChanges(workspaceId, () => {
      listNotifications(workspaceId, INBOX_STATUSES, null, controller.signal).then(
        (page) => {
          if (controller.signal.aborted) return;
          setLoad((state) => {
            if (state.workspaceId !== workspaceId || state.kind !== 'ready') return state;
            const known = new Set(state.items.map((item) => item.id));
            const added = page.items.filter((item) => !known.has(item.id));
            return added.length === 0 ? state : { ...state, items: [...state.items, ...added] };
          });
        },
        // The next event or a page load reads the list again.
        () => undefined,
      );
    });
    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [workspaceId]);

  const current: LoadState =
    load.workspaceId === workspaceId ? load : { workspaceId, kind: 'loading' };
  const canWrite = access === 'on' && deniedWorkspace !== workspaceId;
  const pending = pendingWorkspace === workspaceId;
  const currentSelection = selectedId?.workspaceId === workspaceId ? selectedId.id : null;
  const visibleItems =
    current.kind === 'ready'
      ? current.items
          .filter((item) =>
            view === 'inbox' ? isInboxNotification(item) : !isInboxNotification(item),
          )
          // Newest first, as the server sends them; identifiers grow with time.
          .sort((left, right) => right.id.localeCompare(left.id))
      : [];
  const historyCursor = current.kind === 'ready' ? current.historyCursor : null;
  const selected =
    visibleItems.find((item) => item.id === currentSelection) ?? visibleItems[0] ?? null;

  const recordHash = selected ? noticeHash(selected) : null;

  const runAction = useCallback(
    async (item: Notification, action: NotificationAction): Promise<void> => {
      if (!canWrite || pending) return;
      const confirmation = action === 'approve' ? strings.confirmApprove : strings.confirmIgnore;
      if (!actionWindowConfirmed(action, confirmation)) return;
      const until =
        action === 'postpone' && postponeUntil ? new Date(postponeUntil).toISOString() : undefined;
      const targetWorkspace = workspaceId;
      const targetGeneration = loadGeneration.current;
      setPendingWorkspace(targetWorkspace);
      setActionErrorWorkspace(null);
      try {
        const updated = await actionNotification(targetWorkspace, item.id, action, until);
        announceNotificationChange(targetWorkspace);
        if (
          activeWorkspace.current !== targetWorkspace ||
          loadGeneration.current !== targetGeneration
        )
          return;
        setLoad((state) =>
          state.workspaceId === targetWorkspace && state.kind === 'ready'
            ? {
                ...state,
                items: state.items.map((candidate) =>
                  candidate.id === updated.id ? updated : candidate,
                ),
              }
            : state,
        );
      } catch (cause) {
        if (
          activeWorkspace.current !== targetWorkspace ||
          loadGeneration.current !== targetGeneration
        )
          return;
        if (cause instanceof ApiError && cause.status === 403) {
          setDeniedWorkspace(targetWorkspace);
        } else {
          setActionErrorWorkspace(targetWorkspace);
        }
      } finally {
        if (
          activeWorkspace.current === targetWorkspace &&
          loadGeneration.current === targetGeneration
        )
          setPendingWorkspace(null);
      }
    },
    [canWrite, pending, postponeUntil, strings, workspaceId],
  );

  async function loadMore(cursor: string): Promise<void> {
    if (loadingMore) return;
    const targetGeneration = loadGeneration.current;
    setLoadingMore(true);
    setMoreFailed(false);
    try {
      const page = await listNotifications(workspaceId, HISTORY_STATUSES, cursor);
      if (loadGeneration.current !== targetGeneration) return;
      setLoad((state) =>
        state.kind === 'ready'
          ? {
              ...state,
              items: merged(state.items, page.items),
              historyCursor: page.next_cursor ?? null,
            }
          : state,
      );
    } catch {
      if (loadGeneration.current === targetGeneration) setMoreFailed(true);
    } finally {
      if (loadGeneration.current === targetGeneration) setLoadingMore(false);
    }
  }

  return (
    <section className="notification-inbox" aria-labelledby={`${detailHeadingId}-title`}>
      <header className="notification-inbox__header">
        <Heading level={1} id={`${detailHeadingId}-title`}>
          {strings.title}
        </Heading>
        <p>{strings.subtitle}</p>
      </header>
      {current.kind === 'loading' && <StateView kind="loading" title={strings.loading} />}
      {current.kind === 'error' && (
        <StateView
          kind="error"
          title={current.denied ? strings.denied : strings.error}
          action={
            !current.denied ? (
              <Button
                variant="secondary"
                type="button"
                onClick={() => setReload((value) => value + 1)}
              >
                {strings.retry}
              </Button>
            ) : undefined
          }
        />
      )}
      {current.kind === 'ready' && (
        <div className="notification-inbox__layout">
          <aside className="notification-inbox__list-panel" aria-label={strings.title}>
            <div className="notification-inbox__tabs" aria-label={strings.title}>
              <Button
                variant="secondary"
                type="button"
                aria-pressed={view === 'inbox'}
                onClick={() => setView('inbox')}
              >
                {strings.inbox}
              </Button>
              <Button
                variant="secondary"
                type="button"
                aria-pressed={view === 'history'}
                onClick={() => setView('history')}
              >
                {strings.history}
              </Button>
            </div>
            {visibleItems.length === 0 ? (
              <StateView
                kind="empty"
                title={view === 'inbox' ? strings.emptyInbox : strings.emptyHistory}
              />
            ) : (
              <List className="notification-inbox__list">
                {visibleItems.map((item) => (
                  <ListItem key={item.id}>
                    <Button
                      variant="secondary"
                      type="button"
                      aria-current={selected?.id === item.id ? 'true' : undefined}
                      aria-label={`${strings.select}: ${resolveNotificationText(item)}`}
                      onClick={() => setSelectedId({ workspaceId, id: item.id })}
                    >
                      <strong>{resolveNotificationText(item)}</strong>
                      <span>
                        {strings.status}: {strings.statuses[item.status] ?? item.status}
                      </span>
                      <time dateTime={item.created_at}>
                        {new Date(item.created_at).toLocaleString(resolveLocale())}
                      </time>
                    </Button>
                  </ListItem>
                ))}
              </List>
            )}
            {view === 'history' && historyCursor && (
              <>
                {moreFailed && <p role="alert">{strings.error}</p>}
                <Button
                  variant="secondary"
                  type="button"
                  isDisabled={loadingMore}
                  onClick={() => void loadMore(historyCursor)}
                >
                  {strings.loadMore}
                </Button>
              </>
            )}
          </aside>
          <section className="notification-inbox__detail" aria-labelledby={detailHeadingId}>
            {selected ? (
              <>
                <Heading level={2} id={detailHeadingId}>
                  {strings.detail}
                </Heading>
                <p>{resolveNotificationText(selected)}</p>
                <DescList>
                  <div>
                    <Term>{strings.created}</Term>
                    <Detail>
                      <time dateTime={selected.created_at}>
                        {new Date(selected.created_at).toLocaleString(resolveLocale())}
                      </time>
                    </Detail>
                  </div>
                  <div>
                    <Term>{strings.priority}</Term>
                    <Detail>{strings.priorities[selected.priority] ?? selected.priority}</Detail>
                  </div>
                  <div>
                    <Term>{strings.status}</Term>
                    <Detail>{strings.statuses[selected.status] ?? selected.status}</Detail>
                  </div>
                </DescList>
                {selected.batch_id && onOpenBatch && (
                  <Button
                    variant="secondary"
                    type="button"
                    onClick={() => onOpenBatch(selected.batch_id!)}
                  >
                    {strings.openBatch}
                  </Button>
                )}
                {recordHash && onOpenRecord && (
                  <Button
                    variant="secondary"
                    type="button"
                    onClick={() => onOpenRecord(recordHash)}
                  >
                    {translate('ui.notification.open_record', resolveLocale())}
                  </Button>
                )}
                {!canWrite && <p role="status">{strings.writeUnavailable}</p>}
                {deniedWorkspace === workspaceId && <p role="alert">{strings.denied}</p>}
                {actionErrorWorkspace === workspaceId && <p role="alert">{strings.actionError}</p>}
                {isInboxNotification(selected) && (
                  <div className="notification-inbox__actions">
                    <Button
                      variant="secondary"
                      type="button"
                      isDisabled={!canWrite || pending}
                      onClick={() => void runAction(selected, 'approve')}
                    >
                      {strings.approve}
                    </Button>
                    <Label>
                      {strings.postponeUntil}
                      <Input
                        type="datetime-local"
                        value={postponeUntil}
                        disabled={!canWrite || pending}
                        onChange={(event) => setPostponeUntil(event.target.value)}
                      />
                    </Label>
                    <Button
                      variant="secondary"
                      type="button"
                      isDisabled={!canWrite || pending}
                      onClick={() => void runAction(selected, 'postpone')}
                    >
                      {strings.postpone}
                    </Button>
                    <Button
                      variant="secondary"
                      type="button"
                      isDisabled={!canWrite || pending}
                      onClick={() => void runAction(selected, 'ignore')}
                    >
                      {strings.ignore}
                    </Button>
                    {pending && <span role="status">{strings.pending}</span>}
                  </div>
                )}
              </>
            ) : null}
          </section>
        </div>
      )}
    </section>
  );
}
