import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type ApiProblem } from '../../api/errors';

const api = vi.hoisted(() => ({
  getAccountDeletion: vi.fn(),
  requestAccountDeletion: vi.fn(),
  cancelAccountDeletion: vi.fn(),
  runStepUp: vi.fn(),
}));
vi.mock('./api', () => api);

import { E48Route } from './E48Route';
import { e48Text } from './text';

const text = e48Text('en');
const pending = {
  id: 'r1',
  requested_at: '2026-12-01T10:00:00Z',
  purge_at: '2026-12-31T10:00:00Z',
  status: 'pending',
  restored_at: null,
};

function problem(code: string, errors?: { field: string; code: string }[]): ApiProblem {
  return { code, errors } as unknown as ApiProblem;
}

async function startDeletion(): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name: text.start }));
  fireEvent.click(await screen.findByRole('button', { name: text.confirmAction }));
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E48Route', () => {
  it('shows the empty state when there is no request', async () => {
    api.getAccountDeletion.mockResolvedValue(null);
    render(<E48Route />);
    expect(screen.getByText(text.loading)).toBeInTheDocument();
    expect(await screen.findByText(text.emptyTitle)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: text.start })).toBeInTheDocument();
  });

  it('shows the error state and retries', async () => {
    api.getAccountDeletion.mockRejectedValueOnce(new ApiError(500, problem('internal')));
    api.getAccountDeletion.mockResolvedValueOnce(null);
    render(<E48Route />);
    expect(await screen.findByText(text.errorTitle)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText(text.emptyTitle)).toBeInTheDocument();
  });

  it('shows the forbidden state', async () => {
    api.getAccountDeletion.mockRejectedValue(new ApiError(403, problem('forbidden')));
    render(<E48Route />);
    expect(await screen.findByText(text.forbiddenTitle)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.start })).not.toBeInTheDocument();
  });

  it('starts deletion and shows purge_at', async () => {
    api.getAccountDeletion.mockResolvedValue(null);
    api.requestAccountDeletion.mockResolvedValue(pending);
    render(<E48Route />);
    await startDeletion();
    expect(await screen.findByText(text.started)).toBeInTheDocument();
    expect(screen.getByText(text.statusPending)).toBeInTheDocument();
    expect(screen.getByText(text.purgeAt)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: text.cancel })).toBeInTheDocument();
  });

  it('shows a pending request from the server and cancels it', async () => {
    api.getAccountDeletion.mockResolvedValue(pending);
    api.cancelAccountDeletion.mockResolvedValue({ ...pending, status: 'cancelled' });
    render(<E48Route />);
    expect(await screen.findByText(text.statusPending)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: text.cancel }));
    expect(await screen.findByText(text.cancelled)).toBeInTheDocument();
    expect(screen.getByText(text.emptyTitle)).toBeInTheDocument();
  });

  it('opens the step-up prompt on 403 step_up_required and never shows success', async () => {
    api.getAccountDeletion.mockResolvedValue(null);
    api.requestAccountDeletion.mockRejectedValueOnce(
      new ApiError(403, problem('step_up_required')),
    );
    render(<E48Route />);
    await startDeletion();
    expect(await screen.findByText(text.stepUpTitle)).toBeInTheDocument();
    expect(screen.queryByText(text.started)).not.toBeInTheDocument();
    expect(screen.queryByText(text.statusPending)).not.toBeInTheDocument();

    api.runStepUp.mockResolvedValue(undefined);
    api.requestAccountDeletion.mockResolvedValueOnce(pending);
    fireEvent.click(screen.getByRole('button', { name: text.stepUpAction }));
    expect(await screen.findByText(text.started)).toBeInTheDocument();
    expect(api.requestAccountDeletion).toHaveBeenCalledTimes(2);
  });

  it('keeps the prompt open and shows no success when the step-up fails', async () => {
    api.getAccountDeletion.mockResolvedValue(null);
    api.requestAccountDeletion.mockRejectedValue(new ApiError(403, problem('step_up_required')));
    api.runStepUp.mockRejectedValue(new Error('cancelled'));
    render(<E48Route />);
    await startDeletion();
    fireEvent.click(await screen.findByRole('button', { name: text.stepUpAction }));
    expect(await screen.findByText(text.stepUpFailed)).toBeInTheDocument();
    expect(api.requestAccountDeletion).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(text.started)).not.toBeInTheDocument();
  });

  it('shows the last_admin message on 409', async () => {
    api.getAccountDeletion.mockResolvedValue(null);
    api.requestAccountDeletion.mockRejectedValue(
      new ApiError(409, problem('conflict', [{ field: '/', code: 'last_admin' }])),
    );
    render(<E48Route />);
    await startDeletion();
    expect(await screen.findByText(text.lastAdmin)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(text.started)).not.toBeInTheDocument());
  });

  it('shows a generic error for other action failures', async () => {
    api.getAccountDeletion.mockResolvedValue(null);
    api.requestAccountDeletion.mockRejectedValue(new ApiError(500, problem('internal')));
    render(<E48Route />);
    await startDeletion();
    expect(await screen.findByText(text.actionError)).toBeInTheDocument();
  });
});
