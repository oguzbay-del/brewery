// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { listNotifications } from '../inbox/api';
import { NotificationBell } from './NotificationBell';

const mocks = vi.hoisted(() => ({
  workspace: { status: 'ready', workspaceId: 'ws-1' } as Record<string, unknown>,
  change: null as null | (() => void),
}));

vi.mock('../../workspace/useWorkspace', () => ({ useWorkspace: () => mocks.workspace }));
vi.mock('../../i18n/locale', () => ({ useLocale: () => 'en' }));
vi.mock('../inbox/api', () => ({ listNotifications: vi.fn() }));
vi.mock('../inbox/notificationText', () => ({
  catalogNotificationText: (item: { id: string }) => `Notice ${item.id}`,
}));
vi.mock('./events', () => ({
  subscribeNotificationChanges: (_: string, listener: () => void) => {
    mocks.change = listener;
    return () => undefined;
  },
}));

const notice = (id: string) => ({ id, created_at: '2026-12-30T10:00:00Z' });

beforeEach(() => {
  mocks.workspace = { status: 'ready', workspaceId: 'ws-1' };
});

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

it('shows a new notification after a live event, without a reload', async () => {
  vi.mocked(listNotifications)
    .mockResolvedValueOnce({ items: [], next_cursor: null } as never)
    .mockResolvedValue({ items: [notice('a')], next_cursor: null } as never);
  render(<NotificationBell />);
  expect(await screen.findByRole('button', { name: 'Notifications' })).toBeInTheDocument();

  await act(async () => mocks.change?.());

  fireEvent.click(screen.getByRole('button', { name: 'Notifications, 1 unread' }));
  expect(await screen.findByText('Notice a')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Open all notifications' })).toHaveAttribute(
    'href',
    '#/notifications',
  );
});

it('shows nothing without a workspace', () => {
  mocks.workspace = { status: 'empty', workspaceId: null };
  const { container } = render(<NotificationBell />);
  expect(container).toBeEmptyDOMElement();
});
