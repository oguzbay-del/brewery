import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api/client', () => ({ apiFetch: vi.fn() }));
vi.stubGlobal('crypto', { randomUUID: () => 'request-id' });

import { apiFetch } from '../api/client';
import {
  createSupportRequest,
  getSupportRequest,
  listSupportRequests,
  resolveSupportRequest,
} from './api';

afterEach(() => vi.clearAllMocks());

describe('support API', () => {
  it('uses workspace-scoped list and detail paths', async () => {
    vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
    await listSupportRequests('ws/1');
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%2F1/support/requests?limit=100', {
      signal: undefined,
    });

    await getSupportRequest('ws/1', 'request/1');
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%2F1/support/requests/request%2F1', {
      signal: undefined,
    });
  });

  it('creates and resolves requests with the documented operations', async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    const request = { topic: 'other', title: 'Help', body: 'Please help.' };
    await createSupportRequest('ws-1', request);
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/support/requests', {
      body: request,
      idempotencyKey: 'request-id',
    });

    await resolveSupportRequest('ws-1', 'r-1');
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/support/requests/r-1/resolve', {
      method: 'POST',
    });
  });
});
