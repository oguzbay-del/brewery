import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({ acceptInvitation: vi.fn() }));
vi.mock('./api', () => api);

import { E64Route } from './E64Route';
import { e64Text } from './text';

const text = e64Text('en');

function view(onAccepted?: () => void) {
  return render(
    <E64Route token="tok" workspaceName="Brewery" roleName="Brewer" onAccepted={onAccepted} />,
  );
}

function accept(): void {
  fireEvent.click(screen.getByRole('button', { name: text.accept }));
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E64Route', () => {
  it('accepts with the token and reports the result', async () => {
    const result = { member_id: 'm', role_id: 'r', workspace_id: 'w' };
    api.acceptInvitation.mockResolvedValue(result);
    const onAccepted = vi.fn();
    view(onAccepted);
    expect(screen.getByText('Brewery')).toBeInTheDocument();
    accept();
    expect(await screen.findByText(text.acceptedTitle)).toBeInTheDocument();
    expect(api.acceptInvitation).toHaveBeenCalledWith('tok');
    expect(onAccepted).toHaveBeenCalledWith(result);
  });

  it('shows the expired state and hides the accept button on 404', async () => {
    api.acceptInvitation.mockRejectedValue(new ApiError(404, null));
    view();
    accept();
    expect(await screen.findByText(text.expiredTitle)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.accept })).toBeNull();
  });

  it('shows a conflict message on 409', async () => {
    api.acceptInvitation.mockRejectedValue(new ApiError(409, null));
    view();
    accept();
    expect(await screen.findByText(text.conflictTitle)).toBeInTheDocument();
  });

  it('shows an error and lets the user try again on a server failure', async () => {
    api.acceptInvitation.mockRejectedValue(new ApiError(500, null));
    view();
    accept();
    expect(await screen.findByText(text.errorTitle)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByRole('button', { name: text.accept })).toBeInTheDocument();
  });

  it('shows the forbidden state on 403', async () => {
    api.acceptInvitation.mockRejectedValue(new ApiError(403, null));
    view();
    accept();
    expect(await screen.findByText(text.forbiddenTitle)).toBeInTheDocument();
  });
});
