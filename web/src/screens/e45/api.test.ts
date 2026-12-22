import { expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { getTankTour } from './api';

vi.mock('../../api/client');

it('encodes the workspace, supplies the required date, and forwards cancellation', async () => {
  const { signal } = new AbortController();
  await getTankTour('west / 1', '2026-12-21', signal);
  expect(apiFetch).toHaveBeenCalledExactlyOnceWith(
    '/v1/workspaces/west%20%2F%201/tank-tour?date=2026-12-21',
    { signal },
  );
});
