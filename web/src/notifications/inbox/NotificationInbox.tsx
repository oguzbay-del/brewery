import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { resolveLocale, translate, type TextParams } from '../../i18n/catalog';
import { StateView } from '../../kit';
import { useModuleAccess } from '../../modules/ModulesProvider';
import {
  actionNotification,
  listNotifications,
  type Notification,
  type NotificationAction,
} from './api';
import { notificationInboxText } from './text';
import './notification-inbox.css';

type View = 'inbox' | 'history';
type LoadState =
  | { workspaceId: string; kind: 'loading' }
  | { workspaceId: string; kind: 'error'; denied: boolean }
  | { workspaceId: string; kind: 'ready'; items: Notification[] };

export interface NotificationInboxProps {
  workspaceId: string;
  onOpenBatch?: (batchId: string) => void;
  resolveNotificationText?: (notification: Notification) => string;
}

function isInboxNotification(item: Notification): boolean {
  return item.status === 'open' || item.status === 'snoozed';
}

function actionWindowConfirmed(action: NotificationAction, confirmText: string): boolean {
  return action === 'postpone' || window.confirm(confirmText);
}

/** Server text keys that the web catalog holds under `ui.`. */
const CATALOG_KEYS: Record<string, string> = {
  'notification.alert.threshold': 'ui.notification.alert.threshold',
};

function catalogNotificationText(item: Notification): string {
  const locale = resolveLocale();
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 3 });
  const params = Object.fromEntries(
    Object.entries(item.params as unknown as TextParams).map(([name, value]) => [
      name,
      typeof value === 'number' ? number.format(value) : value,
    ]),
  );
  return translate(CATALOG_KEYS[item.text_key] ?? item.text_key, locale, params);
}

async function loadNotifications(
  workspaceId: string,
  signal: AbortSignal,
): Promise<Notification[]> {
  const items = new Map<string, Notification>();
  let cursor: string | null = null;
  do {
    const page = await listNotifications(workspaceId, cursor, signal);
    for (const item of page.items) items.set(item.id, item);
    cursor = page.next_cursor ?? null;
  } while (cursor);
  return [...items.values()];
}

export default function NotificationInbox({
  workspaceId,
  onOpenBatch,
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
  const activeWorkspace = useRef(workspaceId);
  const loadGeneration = useRef(0);

  useEffect(() => {
    activeWorkspace.current = workspaceId;
    loadGeneration.current += 1;
    const controller = new AbortController();
    loadNotifications(workspaceId, controller.signal).then(
      (items) => {
        if (!controller.signal.aborted) {
          setLoad({ workspaceId, kind: 'ready', items });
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

  const current: LoadState =
    load.workspaceId === workspaceId ? load : { workspaceId, kind: 'loading' };
  const canWrite = access === 'on' && deniedWorkspace !== workspaceId;
  const pending = pendingWorkspace === workspaceId;
  const currentSelection = selectedId?.workspaceId === workspaceId ? selectedId.id : null;
  const visibleItems =
    current.kind === 'ready'
      ? current.items.filter((item) =>
          view === 'inbox' ? isInboxNotification(item) : !isInboxNotification(item),
        )
      : [];
  const selected =
    visibleItems.find((item) => item.id === currentSelection) ?? visibleItems[0] ?? null;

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

  return (
    <section className="notification-inbox" aria-labelledby={`${detailHeadingId}-title`}>
      <header className="notification-inbox__header">
        <h1 id={`${detailHeadingId}-title`}>{strings.title}</h1>
        <p>{strings.subtitle}</p>
      </header>
      {current.kind === 'loading' && <StateView kind="loading" title={strings.loading} />}
      {current.kind === 'error' && (
        <StateView
          kind="error"
          title={current.denied ? strings.denied : strings.error}
          action={
            !current.denied ? (
              <button type="button" onClick={() => setReload((value) => value + 1)}>
                {strings.retry}
              </button>
            ) : undefined
          }
        />
      )}
      {current.kind === 'ready' && (
        <div className="notification-inbox__layout">
          <aside className="notification-inbox__list-panel" aria-label={strings.title}>
            <div className="notification-inbox__tabs" aria-label={strings.title}>
              <button
                type="button"
                aria-pressed={view === 'inbox'}
                onClick={() => setView('inbox')}
              >
                {strings.inbox}
              </button>
              <button
                type="button"
                aria-pressed={view === 'history'}
                onClick={() => setView('history')}
              >
                {strings.history}
              </button>
            </div>
            {visibleItems.length === 0 ? (
              <StateView
                kind="empty"
                title={view === 'inbox' ? strings.emptyInbox : strings.emptyHistory}
              />
            ) : (
              <ul className="notification-inbox__list">
                {visibleItems.map((item) => (
                  <li key={item.id}>
                    <button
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
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </aside>
          <section className="notification-inbox__detail" aria-labelledby={detailHeadingId}>
            {selected ? (
              <>
                <h2 id={detailHeadingId}>{strings.detail}</h2>
                <p>{resolveNotificationText(selected)}</p>
                <dl>
                  <div>
                    <dt>{strings.created}</dt>
                    <dd>
                      <time dateTime={selected.created_at}>
                        {new Date(selected.created_at).toLocaleString(resolveLocale())}
                      </time>
                    </dd>
                  </div>
                  <div>
                    <dt>{strings.priority}</dt>
                    <dd>{strings.priorities[selected.priority] ?? selected.priority}</dd>
                  </div>
                  <div>
                    <dt>{strings.status}</dt>
                    <dd>{strings.statuses[selected.status] ?? selected.status}</dd>
                  </div>
                </dl>
                {selected.batch_id && onOpenBatch && (
                  <button type="button" onClick={() => onOpenBatch(selected.batch_id!)}>
                    {strings.openBatch}
                  </button>
                )}
                {!canWrite && <p role="status">{strings.writeUnavailable}</p>}
                {deniedWorkspace === workspaceId && <p role="alert">{strings.denied}</p>}
                {actionErrorWorkspace === workspaceId && <p role="alert">{strings.actionError}</p>}
                {isInboxNotification(selected) && (
                  <div className="notification-inbox__actions">
                    <button
                      type="button"
                      disabled={!canWrite || pending}
                      onClick={() => void runAction(selected, 'approve')}
                    >
                      {strings.approve}
                    </button>
                    <label>
                      {strings.postponeUntil}
                      <input
                        type="datetime-local"
                        value={postponeUntil}
                        disabled={!canWrite || pending}
                        onChange={(event) => setPostponeUntil(event.target.value)}
                      />
                    </label>
                    <button
                      type="button"
                      disabled={!canWrite || pending}
                      onClick={() => void runAction(selected, 'postpone')}
                    >
                      {strings.postpone}
                    </button>
                    <button
                      type="button"
                      disabled={!canWrite || pending}
                      onClick={() => void runAction(selected, 'ignore')}
                    >
                      {strings.ignore}
                    </button>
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
