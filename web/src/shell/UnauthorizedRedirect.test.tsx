import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../api/client';
import { UnauthorizedRedirect } from './UnauthorizedRedirect';

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify({ status: 401, code: 'unauthorized' }), {
          status: 401,
          headers: { 'Content-Type': 'application/problem+json' },
        }),
      ),
    ),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.location.hash = '';
});

async function request(hash: string, path = '/v1/me/deletion') {
  window.location.hash = hash;
  render(<UnauthorizedRedirect />);
  await apiFetch(path).catch(() => undefined);
}

describe('UnauthorizedRedirect', () => {
  it.each(['#/settings/data', '#/settings/account-deletion', '#/stock'])(
    'opens sign-in from %s and keeps the page',
    async (hash) => {
      await request(hash);
      await waitFor(() => expect(window.location.hash).toBe('#/signin'));
      expect(sessionStorage.getItem('gristora.signin_return')).toBe(hash);
    },
  );

  it.each([
    ['#/signin/token', '/v1/me/identities'],
    ['#/invite/token', '/v1/invitations'],
    ['#/settings', '/v1/shared-devices/d-1/switch'],
  ])('keeps %s', async (hash, path) => {
    await request(hash, path);
    expect(window.location.hash).toBe(hash);
  });
});
