import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));
const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  apiFetch,
}));

import { E35Route } from './E35Route';

function billing(overrides: object = {}, subscription: object = {}) {
  return {
    subscription: {
      access: 'full',
      access_source: 'trial',
      trial_ends_at: '2027-03-01T09:00:00Z',
      subscriptions: [],
      ...subscription,
    },
    web_billing_available: true,
    ...overrides,
  };
}

function serve(view: object, post?: () => Promise<unknown>) {
  apiFetch.mockImplementation((path: string) => {
    if (path === '/v1/me/session') return Promise.resolve({ session: { csrf_token: 'token-1' } });
    if (path.startsWith('/v1/billing?')) return Promise.resolve(view);
    return post ? post() : Promise.reject(new Error(path));
  });
}

const paid = billing(
  { active_source: 'web' },
  {
    access_source: 'subscription',
    plan_key: 'business',
    seats: 5,
    subscriptions: [{ source: 'web', product_key: 'business', status: 'active' }],
  },
);

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
});

describe('E35Route', () => {
  it('starts a checkout with the session CSRF token and the plan of the workspace mode', async () => {
    serve(billing(), () =>
      Promise.reject(new ApiError(503, { code: 'billing_unavailable' } as never)),
    );
    render(<E35Route workspaceId="w1" mode="business" canManage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Start subscription' }));
    expect(await screen.findByText(/Billing is unavailable right now/)).toBeTruthy();
    expect(apiFetch).toHaveBeenCalledWith('/v1/billing/checkout', {
      method: 'POST',
      headers: { 'X-CSRF-Token': 'token-1' },
      body: { workspace_id: 'w1', plan: 'business', seats: 1 },
    });
    expect(screen.getByText('Trial end')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Manage subscription' })).toBeNull();
  });

  it('offers the portal for a web subscription and reports a failed action', async () => {
    serve(paid, () => Promise.reject(new ApiError(500, null)));
    render(<E35Route workspaceId="w1" mode="business" canManage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage subscription' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('could not be completed');
    expect(screen.getByText('5')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Start subscription' })).toBeNull();
  });

  it('shows no action without the billing.manage permission', async () => {
    serve(paid);
    render(<E35Route workspaceId="w1" mode="business" canManage={false} />);
    expect(await screen.findByText('Full access')).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('removes the actions and says why after a 403', async () => {
    serve(paid, () => Promise.reject(new ApiError(403, { code: 'forbidden' } as never)));
    render(<E35Route workspaceId="w1" mode="business" canManage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage subscription' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('permission');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the App Store notice and no web action', async () => {
    serve(billing({ active_source: 'app_store' }, { access_source: 'subscription' }));
    render(<E35Route workspaceId="w1" mode="home" canManage />);
    expect(await screen.findByText(/managed through the App Store/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('reads again after a load error', async () => {
    apiFetch.mockRejectedValue(new ApiError(500, null));
    render(<E35Route workspaceId="w1" mode="home" canManage />);
    const retry = await screen.findByRole('button', { name: 'Retry' });
    serve(billing());
    fireEvent.click(retry);
    expect(await screen.findByRole('button', { name: 'Start subscription' })).toBeTruthy();
  });
});
