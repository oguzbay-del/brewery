import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  apiFetch,
}));

import { ApiError } from '../../api/errors';
import { MashHistory } from './MashHistory';

const BASE = '/v1/workspaces/w1/mash-profiles/m1/history';
const entry = {
  id: 'h1',
  created_at: '2026-12-01T10:00:00Z',
  created_by: null,
  previous_value: { name: 'Old' },
  record_version: 3,
};

function renderHistory(canWrite = true) {
  const onRestored = vi.fn();
  render(
    <MashHistory
      workspaceId="w1"
      profileId="m1"
      canWrite={canWrite}
      locale="en"
      onRestored={onRestored}
    />,
  );
  return onRestored;
}

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
});

describe('MashHistory', () => {
  it('lists the history and restores a row', async () => {
    const restored = { id: 'm1', name: 'Old', version: 5 };
    apiFetch.mockImplementation((path: string) =>
      Promise.resolve(path.endsWith('/restore') ? restored : { items: [entry], next_cursor: null }),
    );
    const onRestored = renderHistory();
    fireEvent.click(screen.getByRole('button', { name: 'Change history' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Restore: Version 3/ }));
    await waitFor(() => expect(onRestored).toHaveBeenCalledWith(restored));
    expect(apiFetch).toHaveBeenCalledWith(`${BASE}/h1/restore`, { method: 'POST' });
    expect(await screen.findByText('The earlier version is restored.')).toBeInTheDocument();
  });

  it('keeps restore off without write access', async () => {
    apiFetch.mockResolvedValue({ items: [entry], next_cursor: null });
    renderHistory(false);
    fireEvent.click(screen.getByRole('button', { name: 'Change history' }));
    expect(await screen.findByRole('button', { name: /^Restore/ })).toBeDisabled();
  });

  it('shows the refusal of the server', async () => {
    apiFetch.mockImplementation((path: string) =>
      path.endsWith('/restore')
        ? Promise.reject(new ApiError(403, { code: 'forbidden', errors: [] } as never))
        : Promise.resolve({ items: [entry], next_cursor: null }),
    );
    const onRestored = renderHistory();
    fireEvent.click(screen.getByRole('button', { name: 'Change history' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Restore/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'You do not have permission to restore.',
    );
    expect(onRestored).not.toHaveBeenCalled();
  });
});
