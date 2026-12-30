import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/errors';
import { describeSupportError } from './errorState';

describe('describeSupportError', () => {
  it('shows a clear state for 401, 403 and 503', () => {
    const unauthenticated = describeSupportError(new ApiError(401, null), 'en');
    expect(unauthenticated.title).toBe('Staff sign-in is required');
    expect(unauthenticated.retryable).toBe(false);

    const forbidden = describeSupportError(new ApiError(403, null), 'en');
    expect(forbidden.title).toBe('Access is not allowed');
    expect(forbidden.retryable).toBe(false);

    const unavailable = describeSupportError(new ApiError(503, null), 'en');
    expect(unavailable.title).toBe('Support panel is unavailable');
    expect(unavailable.retryable).toBe(true);
  });

  it('names the missing support grant', () => {
    const copy = describeSupportError({ status: 403, code: 'support_grant_required' }, 'tr');
    expect(copy.title).toBe('Destek izni gerekli');
    expect(copy.retryable).toBe(false);
  });

  it('falls back to the generic state', () => {
    const copy = describeSupportError(new Error('boom'), 'en');
    expect(copy.title).toBe('Something went wrong');
    expect(copy.retryable).toBe(true);
  });
});
