import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { InvitationScreen, type InvitationLabels } from './InvitationScreen';

const { listInvitationScreenData, createInvitation, revokeInvitation } = vi.hoisted(() => ({
  listInvitationScreenData: vi.fn(),
  createInvitation: vi.fn(),
  revokeInvitation: vi.fn(),
}));

vi.mock('./invitationsApi', () => ({
  listInvitationScreenData,
  createInvitation,
  revokeInvitation,
}));

const labels: InvitationLabels = {
  title: 'Invite users',
  email: 'Email',
  role: 'Role',
  scope: 'Scope',
  workspaceScope: 'Workspace',
  send: 'Send invitation',
  sending: 'Sending',
  pendingTitle: 'Pending invitations',
  noInvitations: 'No pending invitations',
  invitation: (role, expires) => `${role} until ${expires}`,
  revoke: 'Revoke',
  revoking: 'Revoking',
  loading: 'Loading invitations',
  emptyRoles: 'No role is available',
  loadError: 'Invitations did not load',
  retry: 'Retry',
  invalidEmail: 'Enter a valid email and role.',
  denied: 'You cannot manage users.',
  stepUp: 'Verify your identity again.',
  error: 'The request failed.',
  sent: 'Invitation sent.',
  sentNoMail: 'Invitation created, but mail was not sent.',
  revoked: 'Invitation revoked.',
  readOnly: 'This workspace is read-only.',
};

const role = { id: 'role-1', name: 'Operator' };
const invitation = {
  id: 'invite-1',
  role_id: role.id,
  expires_at: '2026-12-08T10:00:00Z',
  created_at: '2026-12-01T10:00:00Z',
};

beforeEach(() => {
  listInvitationScreenData.mockReset();
  createInvitation.mockReset();
  revokeInvitation.mockReset();
  listInvitationScreenData.mockResolvedValue({ roles: [role], invitations: [invitation] });
  vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue('0192f1c0-7a3b-7000-8000-000000000001');
});

function show(canWrite = true) {
  return render(
    <InvitationScreen
      workspaceId="workspace-1"
      canWrite={canWrite}
      scopes={[{ id: 'batch-1', kind: 'batch', label: 'Batch #1' }]}
      labels={labels}
    />,
  );
}

describe('InvitationScreen', () => {
  it('reports step-up on revoke', async () => {
    revokeInvitation.mockRejectedValue(
      new ApiError(403, {
        code: 'step_up_required',
        status: 403,
        title: 'Step-up required',
        type: 'step_up_required',
        errors: [],
      }),
    );
    show();
    fireEvent.click(await screen.findByRole('button', { name: labels.revoke }));
    expect(await screen.findByText(labels.stepUp)).toBeInTheDocument();
  });

  it('sends a role-scoped invitation with an idempotency key', async () => {
    createInvitation.mockResolvedValue({ ...invitation, email_sent: true });
    show();
    fireEvent.change(await screen.findByLabelText(labels.email), {
      target: { value: 'brewer@example.com' },
    });
    fireEvent.change(screen.getByLabelText(labels.scope), { target: { value: 'batch:batch-1' } });
    fireEvent.click(screen.getByRole('button', { name: labels.send }));

    expect(createInvitation).toHaveBeenCalledWith(
      'workspace-1',
      { email: 'brewer@example.com', role_id: 'role-1', scope_kind: 'batch', scope_id: 'batch-1' },
      '0192f1c0-7a3b-7000-8000-000000000001',
    );
    expect(await screen.findByRole('status')).toHaveTextContent(labels.sent);
  });

  it('sends a workspace invitation without a scope', async () => {
    createInvitation.mockResolvedValue({ ...invitation, email_sent: true });
    show();
    fireEvent.change(await screen.findByLabelText(labels.email), {
      target: { value: 'brewer@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: labels.send }));

    await screen.findByText(labels.sent);
    expect(createInvitation).toHaveBeenCalledWith(
      'workspace-1',
      { email: 'brewer@example.com', role_id: 'role-1' },
      '0192f1c0-7a3b-7000-8000-000000000001',
    );
  });

  it('reports the mail status after create', async () => {
    createInvitation.mockResolvedValue({ ...invitation, email_sent: false });
    show();
    fireEvent.change(await screen.findByLabelText(labels.email), {
      target: { value: 'brewer@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: labels.send }));

    expect(await screen.findByText(labels.sentNoMail)).toBeInTheDocument();
  });

  it('revokes a pending invitation', async () => {
    revokeInvitation.mockResolvedValue(undefined);
    show();
    fireEvent.click(await screen.findByRole('button', { name: labels.revoke }));
    expect(revokeInvitation).toHaveBeenCalledWith('workspace-1', 'invite-1');
    expect(await screen.findByText(labels.revoked)).toHaveAttribute('role', 'status');
    expect(screen.getByText(labels.noInvitations)).toBeInTheDocument();
  });

  it('shows the revoking state until the request finishes', async () => {
    let finish: () => void = () => {};
    revokeInvitation.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    show();
    fireEvent.click(await screen.findByRole('button', { name: labels.revoke }));
    expect(await screen.findByRole('button', { name: labels.revoking })).toBeDisabled();
    await act(async () => {
      finish();
    });
    expect(await screen.findByText(labels.revoked)).toBeInTheDocument();
  });

  it('reports a permission denial on revoke', async () => {
    revokeInvitation.mockRejectedValue(new ApiError(403, null));
    show();
    fireEvent.click(await screen.findByRole('button', { name: labels.revoke }));
    expect(await screen.findByText(labels.denied)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: labels.revoke })).toBeEnabled();
  });

  it('reports a generic revoke failure', async () => {
    revokeInvitation.mockRejectedValue(new Error('temporary'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: labels.revoke }));
    expect(await screen.findByText(labels.error)).toBeInTheDocument();
  });

  it('keeps revoke available when no role is selectable', async () => {
    listInvitationScreenData.mockResolvedValueOnce({ roles: [], invitations: [invitation] });
    revokeInvitation.mockResolvedValue(undefined);
    show();
    expect(await screen.findByText(labels.emptyRoles)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: labels.revoke }));
    expect(revokeInvitation).toHaveBeenCalledWith('workspace-1', 'invite-1');
    expect(await screen.findByText(labels.revoked)).toBeInTheDocument();
  });

  it('shows the empty invitation state', async () => {
    listInvitationScreenData.mockResolvedValueOnce({ roles: [role], invitations: [] });
    show();
    expect(await screen.findByText(labels.noInvitations)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: labels.revoke })).not.toBeInTheDocument();
  });

  it('reports a load error and retries', async () => {
    listInvitationScreenData.mockRejectedValueOnce(new Error('offline'));
    show();
    expect(await screen.findByText(labels.loadError)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: labels.retry }));
    expect(await screen.findByLabelText(labels.email)).toBeInTheDocument();
  });

  it('rejects an invalid email before calling the API', async () => {
    const { container } = show();
    fireEvent.change(await screen.findByLabelText(labels.email), {
      target: { value: 'not-an-email' },
    });
    // jsdom blocks a click submit on an invalid type=email input, so submit the form directly.
    fireEvent.submit(container.querySelector('form')!);
    expect(await screen.findByText(labels.invalidEmail)).toBeInTheDocument();
    expect(createInvitation).not.toHaveBeenCalled();
  });

  it('fails closed when the workspace is read-only', async () => {
    show(false);
    expect(await screen.findByText(labels.readOnly)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: labels.send })).toBeDisabled();
  });

  it('reports a permission denial on create', async () => {
    createInvitation.mockRejectedValue(new ApiError(403, null));
    show();
    fireEvent.change(await screen.findByLabelText(labels.email), {
      target: { value: 'brewer@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: labels.send }));
    expect(await screen.findByText(labels.denied)).toBeInTheDocument();
  });

  it('reports a step-up requirement instead of a generic denial', async () => {
    createInvitation.mockRejectedValue(
      new ApiError(403, {
        code: 'step_up_required',
        request_id: 'request-1',
        errors: [],
        status: 403,
        title: 'Step-up required',
        type: 'step_up_required',
      }),
    );
    show();
    fireEvent.change(await screen.findByLabelText(labels.email), {
      target: { value: 'brewer@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: labels.send }));
    expect(await screen.findByText(labels.stepUp)).toBeInTheDocument();
  });

  it('reports a generic create failure', async () => {
    createInvitation.mockRejectedValue(new Error('temporary'));
    show();
    fireEvent.change(await screen.findByLabelText(labels.email), {
      target: { value: 'brewer@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: labels.send }));
    expect(await screen.findByText(labels.error)).toBeInTheDocument();
  });

  it('reuses the idempotency key when the same create intent is retried', async () => {
    createInvitation
      .mockRejectedValueOnce(new Error('temporary'))
      .mockResolvedValueOnce({ ...invitation, email_sent: true });
    show();
    fireEvent.change(await screen.findByLabelText(labels.email), {
      target: { value: 'brewer@example.com' },
    });
    fireEvent.click(screen.getByRole('button', { name: labels.send }));
    await screen.findByText(labels.error);
    fireEvent.click(screen.getByRole('button', { name: labels.send }));

    await screen.findByText(labels.sent);
    expect(createInvitation).toHaveBeenCalledTimes(2);
    expect(createInvitation.mock.calls[0]?.[2]).toBe(createInvitation.mock.calls[1]?.[2]);
  });

  it('does not send a second request while create is pending', async () => {
    createInvitation.mockReturnValue(new Promise(() => {}));
    show();
    fireEvent.change(await screen.findByLabelText(labels.email), {
      target: { value: 'brewer@example.com' },
    });
    const send = screen.getByRole('button', { name: labels.send });
    fireEvent.click(send);
    fireEvent.click(send);

    expect(createInvitation).toHaveBeenCalledOnce();
  });
});
