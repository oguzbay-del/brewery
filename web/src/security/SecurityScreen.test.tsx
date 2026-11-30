import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listSessions: vi.fn(),
  revokeSession: vi.fn(),
  listIdentities: vi.fn(),
  unlinkIdentity: vi.fn(),
  listPasskeys: vi.fn(),
  deletePasskey: vi.fn(),
}));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => 'en' }));

import SecurityScreen from './SecurityScreen';

beforeEach(() => {
  for (const fn of Object.values(api)) fn.mockReset();
  api.listSessions.mockResolvedValue({ items: [], next_cursor: null });
  api.listIdentities.mockResolvedValue({ items: [], next_cursor: null });
  api.listPasskeys.mockResolvedValue({ items: [], next_cursor: null });
  vi.stubGlobal(
    'confirm',
    vi.fn(() => true),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('SecurityScreen', () => {
  it('shows the three sections', async () => {
    render(<SecurityScreen />);
    expect(await screen.findByRole('heading', { name: 'Sign-in security' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Sessions' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Sign-in identities' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Passkeys' })).toBeInTheDocument();
  });

  it('shows loading state', () => {
    api.listSessions.mockReturnValue(new Promise(() => {}));
    api.listIdentities.mockReturnValue(new Promise(() => {}));
    api.listPasskeys.mockReturnValue(new Promise(() => {}));
    render(<SecurityScreen />);
    expect(screen.getAllByRole('status').length).toBeGreaterThan(0);
  });

  it('marks the current session', async () => {
    api.listSessions.mockResolvedValue({
      items: [
        {
          id: 's-1',
          client: 'web',
          device_name: 'Browser',
          created_at: '2026-11-30',
          last_activity_at: '2026-11-30',
          expires_at: '2026-12-30',
          current: true,
        },
      ],
      next_cursor: null,
    });
    render(<SecurityScreen />);
    expect(await screen.findByText('Current session')).toBeInTheDocument();
  });

  it('revokes a session after confirmation', async () => {
    api.listSessions.mockResolvedValue({
      items: [
        {
          id: 's-1',
          client: 'web',
          device_name: 'Browser',
          created_at: '2026-11-30',
          last_activity_at: '2026-11-30',
          expires_at: '2026-12-30',
          current: false,
        },
      ],
      next_cursor: null,
    });
    render(<SecurityScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(api.revokeSession).toHaveBeenCalledWith('s-1'));
  });

  it('does not remove when confirmation is rejected', async () => {
    vi.stubGlobal(
      'confirm',
      vi.fn(() => false),
    );
    api.listSessions.mockResolvedValue({
      items: [
        {
          id: 's-1',
          client: 'web',
          device_name: 'Browser',
          created_at: '2026-11-30',
          last_activity_at: '2026-11-30',
          expires_at: '2026-12-30',
          current: false,
        },
      ],
      next_cursor: null,
    });
    render(<SecurityScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(api.revokeSession).not.toHaveBeenCalled();
  });

  it('unlinks an identity', async () => {
    api.listIdentities.mockResolvedValue({
      items: [{ id: 'i-1', provider: 'google', linked_at: '2026-11-30', label: 'a@example.com' }],
      next_cursor: null,
    });
    render(<SecurityScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(api.unlinkIdentity).toHaveBeenCalledWith('i-1'));
  });

  it('deletes a passkey', async () => {
    api.listPasskeys.mockResolvedValue({
      items: [{ id: 'p-1', name: 'Laptop', created_at: '2026-11-30' }],
      next_cursor: null,
    });
    render(<SecurityScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(api.deletePasskey).toHaveBeenCalledWith('p-1'));
  });

  it('shows recent sign-in needed for step-up failures', async () => {
    const { ApiError } = await import('../api/errors');
    api.listSessions.mockResolvedValue({
      items: [
        {
          id: 's-1',
          client: 'web',
          device_name: 'Browser',
          created_at: '2026-11-30',
          last_activity_at: '2026-11-30',
          expires_at: '2026-12-30',
          current: false,
        },
      ],
      next_cursor: null,
    });
    api.revokeSession.mockRejectedValue(
      new ApiError(403, {
        code: 'step_up_required',
        status: 403,
        title: 'Step-up',
        type: '/errors/step_up_required',
      } as never),
    );
    render(<SecurityScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(await screen.findByText(/Recent sign-in is needed/)).toBeInTheDocument();
  });

  it('shows section errors', async () => {
    api.listSessions.mockRejectedValue(new Error('failed'));
    render(<SecurityScreen />);
    expect(await screen.findAllByRole('alert')).toHaveLength(1);
  });

  it('does not expose passkey secrets', async () => {
    api.listPasskeys.mockResolvedValue({
      items: [{ id: 'p-1', name: 'Laptop', created_at: '2026-11-30' }],
      next_cursor: null,
    });
    render(<SecurityScreen />);
    expect(await screen.findByText('Laptop')).toBeInTheDocument();
    expect(screen.queryByText(/secret|credential|token/i)).not.toBeInTheDocument();
  });
});
