import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/errors';
import { describeSupportError } from './errorState';

describe('support error state', () => {
  it('explains a missing staff identity', () => {
    const copy = describeSupportError(new ApiError(401, null), 'tr');
    expect(copy.title).toBe('Destek oturumu doğrulanamadı');
    expect(copy.retryable).toBe(false);
  });

  it('explains forbidden access', () => {
    const copy = describeSupportError(new ApiError(403, null), 'en');
    expect(copy.title).toBe('Staff access required');
    expect(copy.retryable).toBe(false);
  });

  it('allows a retry when the panel is unavailable', () => {
    const copy = describeSupportError(new ApiError(503, null), 'en');
    expect(copy.title).toBe('Support panel unavailable');
    expect(copy.retryable).toBe(true);
  });
});
