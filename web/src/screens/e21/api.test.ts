import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn(), newUuid: () => 'key-1' }));

import { apiFetch } from '../../api/client';
import { decideRelease, getBatchQuality } from './api';

const apiFetchMock = vi.mocked(apiFetch);

describe('e21 api', () => {
  afterEach(() => {
    apiFetchMock.mockReset();
  });

  it('getBatchQuality requests the quality of the batch', async () => {
    await getBatchQuality('ws1', 'b 1');
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws1/batches/b%201/quality');
  });

  it('decideRelease posts the decision with an idempotency key', async () => {
    await decideRelease('ws1', 'b1', 'held');
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws1/batches/b1/quality/release', {
      method: 'POST',
      body: { decision: 'held' },
      idempotencyKey: 'key-1',
    });
  });
});
