import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const moduleState = vi.hoisted(() => ({ access: 'on' }));
const api = vi.hoisted(() => ({
  listNotifications: vi.fn(),
  actionNotification: vi.fn(),
}));

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  ...api,
}));
vi.mock('../../i18n/catalog', () => ({
  resolveLocale: () => 'en',
  translate: (key: string) => `text:${key}`,
}));
vi.mock('../../modules/ModulesProvider', () => ({
  useModuleAccess: () => moduleState.access,
}));

import { ApiError } from '../../api/errors';
import NotificationInbox from './NotificationInbox';

const openNotification = {
  id: 'notification-1',
  batch_id: 'batch-1',
  batch_step_id: null,
  created_at: '2026-12-01T08:00:00.000Z',
  kind: 'reminder',
  params: { schema_version: 1 },
  priority: 2,
  snoozed_until: null,
  status: 'open',
  text_key: 'notification.reminder',
  version: 1,
};
const acknowledgedNotification = {
  ...openNotification,
  id: 'notification-2',
  status: 'acknowledged',
  text_key: 'notification.old',
};

beforeEach(() => {
  moduleState.access = 'on';
  api.listNotifications.mockReset();
  api.actionNotification.mockReset();
  api.listNotifications.mockResolvedValue({
    items: [openNotification, acknowledgedNotification],
    next_cursor: null,
  });
  vi.stubGlobal(
    'confirm',
    vi.fn(() => true),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('NotificationInbox', () => {
  it('shows labels for the status and the priority of the API', async () => {
    render(<NotificationInbox workspaceId="w1" />);
    expect(await screen.findByText('Status: Open')).toBeInTheDocument();
    expect(screen.getByText('Normal')).toBeInTheDocument();
    expect(screen.queryByText('open')).not.toBeInTheDocument();
    expect(screen.queryByText('2')).not.toBeInTheDocument();
  });

  it('shows loading and ignores a response for the old workspace', async () => {
    let resolveOld: (value: unknown) => void = () => undefined;
    api.listNotifications.mockImplementation((workspaceId: string) => {
      if (workspaceId === 'old') return new Promise((resolve) => (resolveOld = resolve));
      return new Promise(() => undefined);
    });
    const view = render(<NotificationInbox workspaceId="old" />);
    expect(screen.getByText('Loading notifications.')).toBeInTheDocument();
    view.rerender(<NotificationInbox workspaceId="new" />);
    resolveOld({ items: [openNotification], next_cursor: null });
    expect(await screen.findByText('Loading notifications.')).toBeInTheDocument();
    expect(screen.queryByText('text:notification.reminder')).not.toBeInTheDocument();
  });

  it('shows a retryable load error', async () => {
    api.listNotifications
      // One load sends two requests: the history page and the open notifications.
      .mockRejectedValueOnce(new Error('network'))
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValue({ items: [], next_cursor: null });
    render(<NotificationInbox workspaceId="ws-1" />);
    expect(await screen.findByText('Notifications could not be loaded.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No current notifications.')).toBeInTheDocument();
  });

  it('shows a read denial without a retry action', async () => {
    api.listNotifications.mockRejectedValue(
      new ApiError(403, {
        code: 'forbidden',
        status: 403,
        title: 'Forbidden',
        type: 'error',
      } as never),
    );
    render(<NotificationInbox workspaceId="ws-1" />);
    expect(
      await screen.findByText('You do not have permission to update notifications.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('shows inbox and history from supported server status fields', async () => {
    render(<NotificationInbox workspaceId="ws-1" />);
    expect(
      await screen.findByRole('button', {
        name: 'Select notification: text:notification.reminder',
      }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(
      screen.getByRole('button', {
        name: 'Select notification: text:notification.old',
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText('text:notification.reminder')).not.toBeInTheDocument();
  });

  it('loads every open page and one history page, then more history on request', async () => {
    const older = { ...acknowledgedNotification, id: 'notification-0', text_key: 'notification.x' };
    api.listNotifications.mockImplementation(
      (_workspaceId: string, status: string, cursor: string | null) => {
        if (status === 'open,snoozed') {
          return Promise.resolve(
            cursor
              ? { items: [openNotification], next_cursor: null }
              : { items: [openNotification], next_cursor: 'open-1' },
          );
        }
        return Promise.resolve(
          cursor
            ? { items: [older], next_cursor: null }
            : { items: [acknowledgedNotification], next_cursor: 'history-1' },
        );
      },
    );
    render(<NotificationInbox workspaceId="ws-1" />);
    await screen.findByRole('button', {
      name: 'Select notification: text:notification.reminder',
    });
    expect(api.listNotifications).toHaveBeenCalledTimes(3);
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(screen.queryByText('text:notification.x')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(
      await screen.findByRole('button', { name: 'Select notification: text:notification.x' }),
    ).toBeInTheDocument();
    expect(api.listNotifications).toHaveBeenLastCalledWith(
      'ws-1',
      'acknowledged,dismissed,resolved',
      'history-1',
    );
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });

  it('selects a notification and navigates to its batch', async () => {
    const onOpenBatch = vi.fn();
    render(<NotificationInbox workspaceId="ws-1" onOpenBatch={onOpenBatch} />);
    await screen.findByRole('button', {
      name: 'Select notification: text:notification.reminder',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Open batch' }));
    expect(onOpenBatch).toHaveBeenCalledWith('batch-1');
  });

  it('confirms, posts and renders an approve result', async () => {
    api.actionNotification.mockResolvedValue({
      ...openNotification,
      status: 'acknowledged',
      version: 2,
    });
    render(<NotificationInbox workspaceId="ws-1" />);
    await screen.findByRole('button', {
      name: 'Select notification: text:notification.reminder',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() =>
      expect(api.actionNotification).toHaveBeenCalledWith(
        'ws-1',
        'notification-1',
        'approve',
        undefined,
      ),
    );
    expect(confirm).toHaveBeenCalledWith('Approve this notification?');
    await waitFor(() => expect(screen.getByText('No current notifications.')).toBeInTheDocument());
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    await waitFor(() => expect(screen.getByText('Acknowledged')).toBeInTheDocument());
  });

  it('does not send an unconfirmed destructive action', async () => {
    vi.mocked(confirm).mockReturnValue(false);
    render(<NotificationInbox workspaceId="ws-1" />);
    await screen.findByRole('button', {
      name: 'Select notification: text:notification.reminder',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Ignore' }));
    expect(api.actionNotification).not.toHaveBeenCalled();
  });

  it('posts postpone until a supported ISO time and guards duplicates', async () => {
    let resolveAction: (value: unknown) => void = () => undefined;
    api.actionNotification.mockReturnValue(
      new Promise((resolve) => {
        resolveAction = resolve;
      }),
    );
    render(<NotificationInbox workspaceId="ws-1" />);
    await screen.findByRole('button', {
      name: 'Select notification: text:notification.reminder',
    });
    fireEvent.change(screen.getByLabelText('Postpone until'), {
      target: { value: '2026-12-01T10:00' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Postpone' }));
    const approve = screen.getByRole('button', { name: 'Approve' });
    expect(approve).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Postpone' }));
    expect(api.actionNotification).toHaveBeenCalledTimes(1);
    expect(api.actionNotification).toHaveBeenCalledWith(
      'ws-1',
      'notification-1',
      'postpone',
      '2026-12-01T10:00:00.000Z',
    );
    resolveAction({ ...openNotification, status: 'snoozed' });
  });

  it('fails closed after a forbidden action', async () => {
    api.actionNotification.mockRejectedValue(
      new ApiError(403, {
        code: 'forbidden',
        status: 403,
        title: 'Forbidden',
        type: 'error',
      } as never),
    );
    render(<NotificationInbox workspaceId="ws-1" />);
    await screen.findByRole('button', {
      name: 'Select notification: text:notification.reminder',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('do not have permission');
    expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
  });

  it.each(['read_only', 'off', 'loading', 'unknown'])(
    'blocks actions for module access %s',
    async (access) => {
      moduleState.access = access;
      render(<NotificationInbox workspaceId="ws-1" />);
      await screen.findByRole('button', {
        name: 'Select notification: text:notification.reminder',
      });
      expect(screen.getByRole('button', { name: 'Approve' })).toBeDisabled();
    },
  );

  it('does not apply an action result after the workspace changes', async () => {
    let resolveAction: (value: unknown) => void = () => undefined;
    api.actionNotification.mockReturnValue(
      new Promise((resolve) => {
        resolveAction = resolve;
      }),
    );
    const view = render(<NotificationInbox workspaceId="ws-1" />);
    await screen.findByRole('button', {
      name: 'Select notification: text:notification.reminder',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Approve' }));
    view.rerender(<NotificationInbox workspaceId="ws-2" />);
    await screen.findByRole('button', {
      name: 'Select notification: text:notification.reminder',
    });
    resolveAction({ ...openNotification, status: 'acknowledged' });
    await waitFor(() =>
      expect(screen.queryByText('Updating notification.')).not.toBeInTheDocument(),
    );
    expect(screen.getByText('Open')).toBeInTheDocument();
  });
});
