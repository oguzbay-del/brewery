import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  startEmailSignIn: vi.fn(),
  verifyEmailSignIn: vi.fn(),
}));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

import SignInScreen from './SignInScreen';

beforeEach(() => {
  api.startEmailSignIn.mockReset();
  api.verifyEmailSignIn.mockReset();
  api.startEmailSignIn.mockResolvedValue({ expires_in: 900 });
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
});
