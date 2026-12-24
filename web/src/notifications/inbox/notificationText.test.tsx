import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setSessionLocale } from '../../i18n/catalog';
import NotificationInbox from './NotificationInbox';

const api = vi.hoisted(() => ({ listNotifications: vi.fn() }));
vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  ...api,
}));
vi.mock('../../modules/ModulesProvider', () => ({ useModuleAccess: () => 'write' }));

afterEach(() => {
  cleanup();
  setSessionLocale(null);
});

describe('notification title from the server text key', () => {
  it.each([
    ['tr', 'Too warm: 23,4 (eşik 22)'],
    ['en', 'Too warm: 23.4 (limit 22)'],
  ] as const)('shows the alert rule and its values in %s', async (locale, title) => {
    setSessionLocale(locale);
    api.listNotifications.mockResolvedValue({
      items: [
        {
          id: 'n-1',
          priority: 1,
          kind: 'alert.threshold',
          text_key: 'notification.alert.threshold',
          params: { schema_version: 1, rule_name: 'Too warm', value: 23.4, threshold: 22 },
          batch_id: null,
          batch_step_id: null,
          status: 'open',
          snoozed_until: null,
          created_at: '2026-11-28T12:00:00Z',
          version: 1,
        },
      ],
      next_cursor: null,
    });
    render(<NotificationInbox workspaceId="ws-1" />);
    expect((await screen.findAllByText(title)).length).toBeGreaterThan(0);
  });
});
