import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  acceptInvitation: vi.fn(),
  previewInvitation: vi.fn(),
  setMemberPin: vi.fn(),
}));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => 'en' }));

import InviteAcceptanceScreen from './InviteAcceptanceScreen';
import { invitationErrorTitle } from './InviteAcceptanceScreen';
import { ApiError } from '../api/errors';

const pending = {
  workspace_name: 'Riverside Brewing',
  role_name: 'Brewer',
  expires_at: '2026-12-24T09:00:00Z',
  status: 'pending',
};

beforeEach(() => {
  api.acceptInvitation.mockReset();
  api.setMemberPin.mockReset();
  api.previewInvitation.mockReset();
  api.previewInvitation.mockResolvedValue(pending);
});
afterEach(cleanup);

describe('InviteAcceptanceScreen', () => {
  it('shows a missing-link state without accepting', () => {
    render(<InviteAcceptanceScreen />);
    expect(screen.getByText('Invitation unavailable')).toBeInTheDocument();
    expect(api.acceptInvitation).not.toHaveBeenCalled();
    expect(api.previewInvitation).not.toHaveBeenCalled();
  });

  it('shows the invitation preview before accept', async () => {
    render(<InviteAcceptanceScreen token="private-invite-token" />);
    expect(screen.getByText('Loading the invitation…')).toBeInTheDocument();
    expect(await screen.findByText('Riverside Brewing')).toBeInTheDocument();
    expect(screen.getByText('Brewer')).toBeInTheDocument();
    expect(api.previewInvitation).toHaveBeenCalledWith('private-invite-token', expect.anything());
    expect(api.acceptInvitation).not.toHaveBeenCalled();
  });

  it('shows an expired invitation without the accept button', async () => {
    api.previewInvitation.mockResolvedValue({ ...pending, status: 'expired' });
    render(<InviteAcceptanceScreen token="t" />);
    expect(
      await screen.findByText(
        'This invitation is expired or already used. Request a new invitation.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept invitation' })).not.toBeInTheDocument();
  });

  it('shows an unknown or used token (404) without the accept button', async () => {
    api.previewInvitation.mockRejectedValue(new ApiError(404, null));
    render(<InviteAcceptanceScreen token="t" />);
    expect(
      await screen.findByText(
        'This invitation is expired or already used. Request a new invitation.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept invitation' })).not.toBeInTheDocument();
  });

  it('retries a failed preview and keeps accept available', async () => {
    api.previewInvitation.mockRejectedValueOnce(new ApiError(500, null));
    render(<InviteAcceptanceScreen token="t" />);
    expect(
      await screen.findByText('The invitation details could not be loaded.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept invitation' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Riverside Brewing')).toBeInTheDocument();
    expect(api.previewInvitation).toHaveBeenCalledTimes(2);
  });

  it.each([404, 410])('hides accept when the accept answers %i', async (status) => {
    api.acceptInvitation.mockRejectedValue(new ApiError(status, null));
    render(<InviteAcceptanceScreen token="t" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    expect(
      await screen.findByText(
        'This invitation is expired or already used. Request a new invitation.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept invitation' })).not.toBeInTheDocument();
  });

  it('hides accept when the account may not accept (403)', async () => {
    api.acceptInvitation.mockRejectedValue(new ApiError(403, null));
    render(<InviteAcceptanceScreen token="t" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    expect(
      await screen.findByText('You do not have permission to accept this invitation.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept invitation' })).not.toBeInTheDocument();
  });

  it('shows a conflict (409) and keeps accept available', async () => {
    api.acceptInvitation.mockRejectedValue(new ApiError(409, null));
    render(<InviteAcceptanceScreen token="t" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    expect(await screen.findByText('You cannot accept this invitation.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Accept invitation' })).toBeInTheDocument();
  });

  it('accepts only the invitation token', async () => {
    api.acceptInvitation.mockResolvedValue({
      workspace_id: 'ws-1',
      member_id: 'm-1',
      role_id: 'role-1',
    });
    render(<InviteAcceptanceScreen token="private-invite-token" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));

    await waitFor(() => expect(api.acceptInvitation).toHaveBeenCalledWith('private-invite-token'));
    expect(screen.getByText('Invitation accepted.')).toBeInTheDocument();
    expect(screen.queryByText(/private-invite-token|role-1/)).not.toBeInTheDocument();
  });

  it('sets a six-digit shared-device PIN after acceptance', async () => {
    api.acceptInvitation.mockResolvedValue({
      workspace_id: 'ws-1',
      member_id: 'm-1',
      role_id: 'role-1',
    });
    api.setMemberPin.mockResolvedValue(undefined);
    render(<InviteAcceptanceScreen token="private-invite-token" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    const pin = await screen.findByLabelText('Shared-device PIN');
    fireEvent.change(pin, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save PIN' }));

    await waitFor(() => expect(api.setMemberPin).toHaveBeenCalledWith('ws-1', { pin: '123456' }));
    expect(screen.getByText('Shared-device PIN saved.')).toBeInTheDocument();
  });

  it('drops the preview and the accepted state of the old token on a new link', async () => {
    api.acceptInvitation.mockResolvedValue({
      workspace_id: 'ws-1',
      member_id: 'm-1',
      role_id: 'role-1',
    });
    const view = render(<InviteAcceptanceScreen token="token-a" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    expect(await screen.findByLabelText('Shared-device PIN')).toBeInTheDocument();

    api.previewInvitation.mockReturnValue(new Promise(() => undefined));
    view.rerender(<InviteAcceptanceScreen token="token-b" />);

    expect(screen.getByText('Loading the invitation…')).toBeInTheDocument();
    expect(screen.queryByText('Riverside Brewing')).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Shared-device PIN')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Accept invitation' })).not.toBeInTheDocument();
    expect(api.previewInvitation).toHaveBeenLastCalledWith('token-b', expect.anything());
  });

  it('does not send an invalid shared-device PIN', async () => {
    api.acceptInvitation.mockResolvedValue({
      workspace_id: 'ws-1',
      member_id: 'm-1',
      role_id: 'role-1',
    });
    render(<InviteAcceptanceScreen token="private-invite-token" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    const pin = await screen.findByLabelText('Shared-device PIN');
    fireEvent.change(pin, { target: { value: '12345' } });
    fireEvent.submit(pin.closest('form')!);

    expect(await screen.findByText('Enter exactly six digits.')).toBeInTheDocument();
    expect(api.setMemberPin).not.toHaveBeenCalled();
  });

  it('reports a failed shared-device PIN save', async () => {
    api.acceptInvitation.mockResolvedValue({
      workspace_id: 'ws-1',
      member_id: 'm-1',
      role_id: 'role-1',
    });
    api.setMemberPin.mockRejectedValue(new Error('pin save failed'));
    render(<InviteAcceptanceScreen token="private-invite-token" />);

    fireEvent.click(await screen.findByRole('button', { name: 'Accept invitation' }));
    fireEvent.change(await screen.findByLabelText('Shared-device PIN'), {
      target: { value: '123456' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save PIN' }));

    expect(await screen.findByText('The PIN could not be saved.')).toBeInTheDocument();
  });

  it('requires sign-in without inventing a provider flow', () => {
    expect(
      invitationErrorTitle(401, {
        signIn: 'Sign in, then open the invitation link again.',
        expired: '',
        error: '',
      }),
    ).toBe('Sign in, then open the invitation link again.');
  });

  it('reports an expired or used invitation', () => {
    expect(
      invitationErrorTitle(410, {
        signIn: '',
        expired: 'This invitation is expired or already used. Request a new invitation.',
        error: '',
      }),
    ).toBe('This invitation is expired or already used. Request a new invitation.');
  });
});
