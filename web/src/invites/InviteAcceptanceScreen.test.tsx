import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ acceptInvitation: vi.fn() }));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

import InviteAcceptanceScreen from './InviteAcceptanceScreen';
import { invitationErrorTitle } from './InviteAcceptanceScreen';

beforeEach(() => api.acceptInvitation.mockReset());
afterEach(cleanup);

describe('InviteAcceptanceScreen', () => {
  it('shows a missing-link state without accepting', () => {
    render(<InviteAcceptanceScreen />);
    expect(screen.getByText('Invitation unavailable')).toBeInTheDocument();
    expect(api.acceptInvitation).not.toHaveBeenCalled();
  });

  it('accepts only the invitation token', async () => {
    api.acceptInvitation.mockResolvedValue({
      workspace_id: 'ws-1',
      member_id: 'm-1',
      role_id: 'role-1',
    });
    render(<InviteAcceptanceScreen token="private-invite-token" />);
    fireEvent.click(screen.getByRole('button', { name: 'Accept invitation' }));

    await waitFor(() => expect(api.acceptInvitation).toHaveBeenCalledWith('private-invite-token'));
    expect(screen.getByText('Invitation accepted.')).toBeInTheDocument();
    expect(screen.queryByText(/private-invite-token|role-1/)).not.toBeInTheDocument();
  });

  it('requires sign-in without inventing a provider flow', () => {
    expect(
      invitationErrorTitle(401, {
        title: '',
        intro: '',
        accept: '',
        accepting: '',
        missingTitle: '',
        missing: '',
        accepted: '',
        signIn: 'Sign in, then open the invitation link again.',
        expired: '',
        error: '',
        detailsBlocked: '',
        pinBlocked: '',
      }),
    ).toBe('Sign in, then open the invitation link again.');
  });

  it('reports an expired or used invitation', () => {
    expect(
      invitationErrorTitle(410, {
        title: '',
        intro: '',
        accept: '',
        accepting: '',
        missingTitle: '',
        missing: '',
        accepted: '',
        signIn: '',
        expired: 'This invitation is expired or already used. Request a new invitation.',
        error: '',
        detailsBlocked: '',
        pinBlocked: '',
      }),
    ).toBe('This invitation is expired or already used. Request a new invitation.');
  });
});
