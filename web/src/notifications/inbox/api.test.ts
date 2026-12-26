import { afterEach, describe, expect, it, vi } from 'vitest';
import { actionNotification, listNotifications } from './api';

afterEach(() => {
  vi.unstubAllGlobals();
});

function stubResponse(body: unknown): void {
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    ),
  );
}

describe('notification inbox API', () => {
  it('loads notifications at the API limit and with a cursor', async () => {
    stubResponse({ items: [], next_cursor: null });
    await listNotifications('ws / 1', 'open,snoozed', 'next / cursor');
    expect(fetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws%20%2F%201/notifications?limit=200&status=open%2Csnoozed&cursor=next+%2F+cursor',
      expect.objectContaining({ credentials: 'include', method: 'GET' }),
    );
  });

  it('posts one supported action and optional postpone time', async () => {
    stubResponse({ id: 'notification-1', status: 'snoozed' });
    await actionNotification('ws-1', 'notification / 1', 'postpone', '2026-12-01T10:00:00.000Z');
    expect(fetch).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/notifications/notification%20%2F%201/actions',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          action: 'postpone',
          until: '2026-12-01T10:00:00.000Z',
        }),
      }),
    );
  });
});
