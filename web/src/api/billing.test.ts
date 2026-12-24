import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./client', () => ({
  apiFetch: vi.fn(),
}));

import { apiFetch } from './client';
import { createCheckout, createPortal, fetchBilling } from './billing';
import type { BillingView } from './billing';

const apiFetchMock = vi.mocked(apiFetch);

const billingView: BillingView = {
  subscription: {
    access: 'trial',
    access_source: 'trial',
    subscriptions: [],
  },
  web_billing_available: true,
};

beforeEach(() => {
  apiFetchMock.mockReset();
});

describe('fetchBilling', () => {
  it('calls apiFetch with the encoded workspace id and passes the signal', async () => {
    const controller = new AbortController();
    apiFetchMock.mockResolvedValueOnce(billingView);

    await fetchBilling('ws 1/2', controller.signal);

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/billing?workspace_id=ws%201%2F2', {
      signal: controller.signal,
    });
  });
});

describe('createCheckout', () => {
  it('posts to /v1/billing/checkout with the body and the CSRF header', async () => {
    apiFetchMock.mockResolvedValueOnce({ checkout_url: 'https://billing.example/checkout' });

    await createCheckout('ws-1', 'business', 5, 'csrf-token');

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/billing/checkout', {
      method: 'POST',
      headers: { 'X-CSRF-Token': 'csrf-token' },
      body: { workspace_id: 'ws-1', plan: 'business', seats: 5 },
    });
  });
});
describe('createPortal', () => {
  it('posts to /v1/billing/portal with the workspace id and the CSRF header', async () => {
    apiFetchMock.mockResolvedValueOnce({ portal_url: 'https://billing.example/portal' });

    await createPortal('ws-1', 'csrf-token');

    expect(apiFetchMock).toHaveBeenCalledTimes(1);
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/billing/portal', {
      method: 'POST',
      headers: { 'X-CSRF-Token': 'csrf-token' },
      body: { workspace_id: 'ws-1' },
    });
  });

  it('propagates a 403 rejection from the server', async () => {
    apiFetchMock.mockRejectedValueOnce(new Error('Forbidden'));

    await expect(createPortal('ws-1', 'bad-csrf')).rejects.toThrow('Forbidden');
  });
});
