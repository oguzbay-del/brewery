import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ acceptInvitation: vi.fn(), setMemberPin: vi.fn() }));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => 'en' }));

import InviteAcceptanceScreen from './InviteAcceptanceScreen';
import { invitationErrorTitle } from './InviteAcceptanceScreen';

beforeEach(() => {
  api.acceptInvitation.mockReset();
  api.setMemberPin.mockReset();
});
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

  it('sets a six-digit shared-device PIN after acceptance', async () => {
    api.acceptInvitation.mockResolvedValue({
      workspace_id: 'ws-1',
      member_id: 'm-1',
      role_id: 'role-1',
    });
    api.setMemberPin.mockResolvedValue(undefined);
    render(<InviteAcceptanceScreen token="private-invite-token" />);

    fireEvent.click(screen.getByRole('button', { name: 'Accept invitation' }));
    const pin = await screen.findByLabelText('Shared-device PIN');
    fireEvent.change(pin, { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save PIN' }));

    await waitFor(() => expect(api.setMemberPin).toHaveBeenCalledWith('ws-1', { pin: '123456' }));
    expect(screen.getByText('Shared-device PIN saved.')).toBeInTheDocument();
  });

  it('does not send an invalid shared-device PIN', async () => {
    api.acceptInvitation.mockResolvedValue({
      workspace_id: 'ws-1',
      member_id: 'm-1',
      role_id: 'role-1',
    });
    render(<InviteAcceptanceScreen token="private-invite-token" />);

    fireEvent.click(screen.getByRole('button', { name: 'Accept invitation' }));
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

    fireEvent.click(screen.getByRole('button', { name: 'Accept invitation' }));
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
