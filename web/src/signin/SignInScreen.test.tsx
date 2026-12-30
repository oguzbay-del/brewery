import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  startEmailSignIn: vi.fn(),
  verifyEmailSignIn: vi.fn(),
  listIdentities: vi.fn(),
  linkIdentity: vi.fn(),
  listPasskeys: vi.fn(),
}));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

import { ApiError } from '../api/errors';
import SignInScreen from './SignInScreen';

beforeEach(() => {
  api.startEmailSignIn.mockReset();
  api.verifyEmailSignIn.mockReset();
  api.listIdentities.mockReset();
  api.linkIdentity.mockReset();
  api.listPasskeys.mockReset();
  api.startEmailSignIn.mockResolvedValue({ expires_in: 900 });
  api.listIdentities.mockResolvedValue({ items: [] });
  api.listPasskeys.mockResolvedValue({ items: [] });
});

afterEach(cleanup);

describe('SignInScreen', () => {
  it('requests a one-time email link with a generic success state', async () => {
    render(<SignInScreen />);
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'person@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Send link' }));

    await waitFor(() =>
      expect(api.startEmailSignIn).toHaveBeenCalledWith({
        email: 'person@example.com',
        client: 'web',
      }),
    );
    expect(screen.getByText('Link sent')).toBeInTheDocument();
  });

  it('shows the same check-email state for every accepted request', async () => {
    render(<SignInScreen />);
    const field = screen.getByLabelText('Email address');

    fireEvent.change(field, { target: { value: 'known@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send link' }));
    expect(await screen.findByText('Link sent')).toBeInTheDocument();

    fireEvent.change(field, { target: { value: 'other@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send link' }));
    await waitFor(() => expect(api.startEmailSignIn).toHaveBeenCalledTimes(2));
    expect(screen.getByText('Link sent')).toBeInTheDocument();
  });

  it('rejects malformed email addresses before an API call', () => {
    render(<SignInScreen />);
    fireEvent.change(screen.getByLabelText('Email address'), {
      target: { value: 'not-an-email' },
    });
    const form = screen.getByLabelText('Email address').closest('form');
    if (!form) throw new Error('Sign-in form is missing');
    fireEvent.submit(form);

    expect(screen.getByText('Enter a valid email address.')).toBeInTheDocument();
    expect(api.startEmailSignIn).not.toHaveBeenCalled();
  });

  it('does not expose an account-link merge choice', async () => {
    api.verifyEmailSignIn.mockResolvedValue({
      account_hint: { providers: ['apple'] },
      is_new_user: false,
      user: { id: 'u-1', display_name: 'Person' },
      session: { id: 's-1', client: 'web', expires_at: '2026-12-01T00:00:00Z' },
    });
    render(<SignInScreen token="private-link-token" />);

    expect(
      await screen.findByText('Another account uses a sign-in method for this verified email.'),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Sign in with that account before you link another method.'),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/separate account|merge|private-link-token/i),
    ).not.toBeInTheDocument();
  });

  it('completes verification without rendering session credentials', async () => {
    api.verifyEmailSignIn.mockResolvedValue({
      is_new_user: false,
      user: { id: 'u-1', display_name: 'Person' },
      session: {
        id: 's-1',
        client: 'web',
        expires_at: '2026-12-01T00:00:00Z',
        csrf_token: 'private-csrf-token',
      },
    });
    render(<SignInScreen token="private-link-token" />);

    expect(await screen.findByText('You are signed in.')).toBeInTheDocument();
    expect(screen.queryByText(/private-csrf-token|private-link-token/)).not.toBeInTheDocument();
  });

  it('lists the linked sign-in methods after verification', async () => {
    api.verifyEmailSignIn.mockResolvedValue({
      is_new_user: false,
      user: { id: 'u-1', display_name: 'Person' },
      session: { id: 's-1', client: 'web', expires_at: '2026-12-01T00:00:00Z' },
    });
    api.listIdentities.mockResolvedValue({
      items: [{ id: 'i-1', provider: 'google', label: null, linked_at: '2026-11-13T10:00:00Z' }],
    });
    render(<SignInScreen token="private-link-token" />);

    expect(await screen.findByText('google')).toBeInTheDocument();
    expect(document.querySelectorAll('[data-variant="primary"]')).toHaveLength(1);
  });

  it('shows the passkey loading state after verification', async () => {
    api.verifyEmailSignIn.mockResolvedValue({
      is_new_user: false,
      user: { id: 'u-1', display_name: 'Person' },
      session: { id: 's-1', client: 'web', expires_at: '2026-12-01T00:00:00Z' },
    });
    let resolvePasskeys: (value: { items: unknown[] }) => void = () => {};
    api.listPasskeys.mockReturnValue(
      new Promise<{ items: unknown[] }>((resolve) => {
        resolvePasskeys = resolve;
      }),
    );
    render(<SignInScreen token="private-link-token" />);

    expect(await screen.findByText('Loading passkeys…')).toBeInTheDocument();

    resolvePasskeys({ items: [] });
    expect(await screen.findByText('No passkey is registered.')).toBeInTheDocument();
  });

  it('shows the passkey empty state after verification', async () => {
    api.verifyEmailSignIn.mockResolvedValue({
      is_new_user: false,
      user: { id: 'u-1', display_name: 'Person' },
      session: { id: 's-1', client: 'web', expires_at: '2026-12-01T00:00:00Z' },
    });
    api.listPasskeys.mockResolvedValue({ items: [] });
    render(<SignInScreen token="private-link-token" />);

    expect(await screen.findByText('No passkey is registered.')).toBeInTheDocument();
  });

  it('lists the passkeys after verification', async () => {
    api.verifyEmailSignIn.mockResolvedValue({
      is_new_user: false,
      user: { id: 'u-1', display_name: 'Person' },
      session: { id: 's-1', client: 'web', expires_at: '2026-12-01T00:00:00Z' },
    });
    api.listPasskeys.mockResolvedValue({
      items: [{ id: 'p-1', name: 'iPhone', created_at: '2026-11-14T10:00:00Z' }],
    });
    render(<SignInScreen token="private-link-token" />);

    expect(await screen.findByText('iPhone')).toBeInTheDocument();
  });

  it('shows the passkey error state after verification', async () => {
    api.verifyEmailSignIn.mockResolvedValue({
      is_new_user: false,
      user: { id: 'u-1', display_name: 'Person' },
      session: { id: 's-1', client: 'web', expires_at: '2026-12-01T00:00:00Z' },
    });
    api.listPasskeys.mockRejectedValue(new Error('fail'));
    render(<SignInScreen token="private-link-token" />);

    expect(await screen.findByText('The passkeys could not be loaded.')).toBeInTheDocument();
  });

  it('shows the conflict state when linking a method answers 409', async () => {
    api.verifyEmailSignIn.mockResolvedValue({
      is_new_user: false,
      user: { id: 'u-1', display_name: 'Person' },
      session: { id: 's-1', client: 'web', expires_at: '2026-12-01T00:00:00Z' },
    });
    api.linkIdentity.mockRejectedValue(
      new ApiError(409, {
        type: '/errors/conflict',
        title: 'Conflict',
        status: 409,
        code: 'conflict',
      }),
    );
    render(<SignInScreen token="private-link-token" />);

    expect(await screen.findByText('You are signed in.')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Sign-in link token'), {
      target: { value: 'link-token' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Link method' }));

    expect(
      await screen.findByText('This sign-in method is already linked to another account.'),
    ).toBeInTheDocument();
    expect(api.linkIdentity).toHaveBeenCalledWith({ provider: 'email', token: 'link-token' });
  });
});
