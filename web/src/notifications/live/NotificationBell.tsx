import { useEffect, useState } from 'react';
import { useLocale } from '../../i18n/locale';
import { List, ListItem, TextLink } from '../../kit/Elements/Elements';
import { Icon } from '../../kit/Icon/Icon';
import { Popover } from '../../kit/Popover/Popover';
import { useWorkspace } from '../../workspace/useWorkspace';
import { listNotifications, type Notification } from '../inbox/api';
import { catalogNotificationText } from '../inbox/notificationText';
import { subscribeNotificationChanges } from './events';
import { bellText } from './text';
import './notification-bell.css';

/** The popover shows the newest notifications; the inbox (E61) has all of them and the actions. */
const SHOWN = 5;
/** The badge shows this number and `+` for more. */
const BADGE_MAX = 99;

type State =
  | { workspaceId: string; kind: 'loading' | 'error' }
  | { workspaceId: string; kind: 'ready'; items: Notification[]; more: boolean };

/** The bell in the shell header: unread count, newest notifications and a link to the inbox. */
export function NotificationBell() {
  const workspace = useWorkspace();
  if (workspace.status !== 'ready') return null;
  return <Bell key={workspace.workspaceId} workspaceId={workspace.workspaceId} />;
}

function Bell({ workspaceId }: { workspaceId: string }) {
  const locale = useLocale();
  const text = bellText(locale);
  const [state, setState] = useState<State>({ workspaceId, kind: 'loading' });
  const [isOpen, setOpen] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    let request = 0;
    const load = () => {
      const current = ++request;
      listNotifications(workspaceId, 'open', null, controller.signal).then(
        (page) => {
          if (controller.signal.aborted || current !== request) return;
          if (!Array.isArray(page?.items)) {
            setState({ workspaceId, kind: 'error' });
            return;
          }
          setState({
            workspaceId,
            kind: 'ready',
            items: page.items,
            more: Boolean(page.next_cursor),
          });
        },
        () => {
          if (controller.signal.aborted || current !== request) return;
          // Keep the last list when a later read fails.
          setState((previous) =>
            previous.kind === 'ready' ? previous : { workspaceId, kind: 'error' },
          );
        },
      );
    };
    const unsubscribe = subscribeNotificationChanges(workspaceId, load);
    load();
    return () => {
      controller.abort();
      unsubscribe();
    };
  }, [workspaceId]);

  const items = state.kind === 'ready' ? state.items : [];
  const count = items.length;
  const badge =
    count > BADGE_MAX || (state.kind === 'ready' && state.more)
      ? `${Math.min(count, BADGE_MAX)}+`
      : String(count);

  return (
    <div className="notification-bell">
      <Popover
        label={text.title}
        isOpen={isOpen}
        onOpenChange={setOpen}
        trigger={
          <>
            <Icon name="notification" label={count > 0 ? text.unread(badge) : text.title} />
            {count > 0 && (
              <span className="notification-bell__count" aria-hidden="true">
                {badge}
              </span>
            )}
          </>
        }
      >
        {state.kind === 'error' && <p role="alert">{text.error}</p>}
        {state.kind === 'ready' && count === 0 && <p>{text.empty}</p>}
        {count > 0 && (
          <List className="notification-bell__list">
            {items.slice(0, SHOWN).map((item) => (
              <ListItem key={item.id}>
                <span>{catalogNotificationText(item)}</span>
                <time dateTime={item.created_at}>
                  {new Date(item.created_at).toLocaleString(locale)}
                </time>
              </ListItem>
            ))}
          </List>
        )}
        <TextLink href="#/notifications" onClick={() => setOpen(false)}>
          {text.viewAll}
        </TextLink>
      </Popover>
    </div>
  );
}
