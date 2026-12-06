import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client', () => ({
  apiFetch: vi.fn(),
}));

import { apiFetch } from '../../api/client';
import { listVessels } from './api';

const apiFetchMock = vi.mocked(apiFetch);

beforeEach(() => {
  apiFetchMock.mockReset();
});

describe('listVessels', () => {
  it('passes the AbortSignal', async () => {
    const controller = new AbortController();
    apiFetchMock.mockResolvedValueOnce({ items: [], next_cursor: null });

    await listVessels('ws-1', controller.signal);

    expect(apiFetchMock).toHaveBeenCalledWith(
      '/v1/workspaces/ws-1/vessels',
      expect.objectContaining({ signal: controller.signal }),
    );
  });
});
