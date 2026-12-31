import { apiUrl } from '../../api/client';

/** Delay before a new connection after the server refused the stream (for example `503`). */
export const RECONNECT_MS = 30_000;

/**
 * Event names that change the notification list. `reset` means that the server cannot replay
 * the missed events, so the list must be read again.
 */
const EVENT_NAMES = ['notification.created', 'reset'] as const;

interface Channel {
  listeners: Set<() => void>;
  close: () => void;
}

const channels = new Map<string, Channel>();

function open(workspaceId: string, notify: () => void): () => void {
  if (typeof EventSource === 'undefined') return () => undefined;
  const url = apiUrl(`/v1/workspaces/${encodeURIComponent(workspaceId)}/events`);
  let source: EventSource;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let lost = false;

  function connect() {
    source = new EventSource(url, { withCredentials: true });
    for (const name of EVENT_NAMES) source.addEventListener(name, notify);
    source.addEventListener('open', () => {
      // A new connection does not replay, so read what arrived while the stream was closed.
      if (lost) notify();
      lost = false;
    });
    source.addEventListener('error', () => {
      // The browser reconnects by itself, except after an HTTP error.
      if (source.readyState !== EventSource.CLOSED) return;
      lost = true;
      clearTimeout(timer);
      timer = setTimeout(connect, RECONNECT_MS);
    });
  }

  connect();
  return () => {
    clearTimeout(timer);
    source.close();
  };
}

/**
 * Calls `listener` when the notifications of the workspace can have changed. All callers of one
 * workspace share one SSE connection (`GET /v1/workspaces/{ws}/events`).
 */
export function subscribeNotificationChanges(
  workspaceId: string,
  listener: () => void,
): () => void {
  let channel = channels.get(workspaceId);
  if (!channel) {
    const listeners = new Set<() => void>();
    channel = {
      listeners,
      close: open(workspaceId, () => listeners.forEach((call) => call())),
    };
    channels.set(workspaceId, channel);
  }
  channel.listeners.add(listener);
  const current = channel;
  return () => {
    current.listeners.delete(listener);
    if (current.listeners.size === 0 && channels.get(workspaceId) === current) {
      current.close();
      channels.delete(workspaceId);
    }
  };
}

/** Tells the listeners about a change that this tab made (the stream sends no event for it). */
export function announceNotificationChange(workspaceId: string): void {
  channels.get(workspaceId)?.listeners.forEach((listener) => listener());
}
