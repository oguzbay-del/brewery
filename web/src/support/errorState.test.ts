import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/errors';
import { describeSupportError } from './errorState';

function apiError(status: number): ApiError {
  return new ApiError(status, { code: 'internal', title: 'x', status } as never);
}

describe('describeSupportError', () => {
  it('returns a clear state for 401', () => {
    const copy = describeSupportError(apiError(401), 'en');
    expect(copy.title).toBe('Session not verified');
    expect(copy.retryable).toBe(false);
  });

  it('returns a clear state for 403', () => {
    const copy = describeSupportError(apiError(403), 'tr');
    expect(copy.title).toBe('Erişim reddedildi');
    expect(copy.retryable).toBe(false);
  });

  it('returns a clear state for 503', () => {
    const copy = describeSupportError(apiError(503), 'en');
    expect(copy.title).toBe('Support panel is disabled');
    expect(copy.retryable).toBe(false);
  });

  it('marks a generic failure retryable', () => {
    const copy = describeSupportError(new Error('network'), 'en');
    expect(copy.title).toBe('Something went wrong');
    expect(copy.retryable).toBe(true);
    expect(copy.status).toBeNull();
  });
});
