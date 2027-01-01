// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { listShares, removeShare, type Share } from './api';
import MySharesScreen from './MySharesScreen';

vi.mock('../i18n/locale', () => ({ useLocale: () => 'en' }));
vi.mock('./api', () => ({ listShares: vi.fn(), removeShare: vi.fn() }));
vi.mock('../screens/e48/api', () => ({ runStepUp: vi.fn() }));

const accepted: Share = {
  id: 's-1',
  kind: 'recipe',
  record_id: 'r-1',
  record_name: 'Pale ale',
  access: 'viewer',
  status: 'accepted',
  friend_name: 'Sam',
  created_at: '2026-11-14T10:00:00Z',
  expires_at: null,
};

const pending: Share = {
  ...accepted,
  id: 's-2',
  kind: 'batch',
  record_name: 'B-7',
  status: 'pending',
  friend_name: null,
  expires_at: '2026-11-21T10:00:00Z',
};

function problem(status: number, code: string, issue?: string) {
  return new ApiError(status, {
    type: 'x',
    title: 'x',
    status,
    code,
    request_id: 'r',
    errors: issue ? [{ field: '/', code: issue }] : [],
  } as never);
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function open() {
  render(<MySharesScreen workspaceId="ws-1" mode="home" canWrite />);
}

async function removeFirst() {
  fireEvent.click(
    await screen.findByRole('button', { name: 'Remove the share of Pale ale with Sam' }),
  );
  const dialog = await screen.findByRole('dialog');
  fireEvent.click(within(dialog).getByRole('button', { name: 'Remove' }));
}

it('lists accepted shares and open invitations', async () => {
  vi.mocked(listShares).mockResolvedValue([accepted, pending]);
  open();
  expect(await screen.findByText('Sam')).toBeInTheDocument();
  expect(screen.getByText('Accepted')).toBeInTheDocument();
  expect(screen.getByText(/Invitation open until/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: /^Withdraw the invitation to B-7/ })).toBeEnabled();
});

it('removes a share after a question and reads the list again', async () => {
  vi.mocked(listShares).mockResolvedValueOnce([accepted]).mockResolvedValue([]);
  vi.mocked(removeShare).mockResolvedValue();
  open();
  await removeFirst();
  expect(await screen.findByText('Nothing shared yet')).toBeInTheDocument();
  expect(screen.getByText('Removed.')).toBeInTheDocument();
  expect(removeShare).toHaveBeenCalledWith('ws-1', 's-1');
});

it('asks to sign in again when the server wants a fresh sign-in', async () => {
  vi.mocked(listShares).mockResolvedValue([accepted]);
  vi.mocked(removeShare).mockRejectedValue(
    problem(403, 'step_up_required', 'reauthentication_required'),
  );
  open();
  await removeFirst();
  expect(await screen.findByRole('alert')).toHaveTextContent('Sign in again');
});

it('offers the passkey check', async () => {
  vi.mocked(listShares).mockResolvedValue([accepted]);
  vi.mocked(removeShare).mockRejectedValue(problem(403, 'step_up_required', 'passkey_required'));
  open();
  await removeFirst();
  expect(await screen.findByRole('button', { name: 'Verify with passkey' })).toBeInTheDocument();
});

it('reads the list again when the share is gone', async () => {
  vi.mocked(listShares).mockResolvedValueOnce([accepted]).mockResolvedValue([]);
  vi.mocked(removeShare).mockRejectedValue(problem(404, 'not_found'));
  open();
  await removeFirst();
  expect(await screen.findByText('Nothing shared yet')).toBeInTheDocument();
  expect(screen.getByText(/had already changed/)).toBeInTheDocument();
});

it('shows a refusal without a retry', async () => {
  vi.mocked(listShares).mockRejectedValue(problem(403, 'forbidden'));
  open();
  expect(
    await screen.findByText('You do not have permission to see the shares.'),
  ).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
});

it('reads no list in a Business workspace', () => {
  render(<MySharesScreen workspaceId="ws-1" mode="business" canWrite />);
  expect(screen.getByText('Only a Home workspace has this list.')).toBeInTheDocument();
  expect(listShares).not.toHaveBeenCalled();
});
