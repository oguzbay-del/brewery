import { describe, expect, it } from 'vitest';
import { ApiError, moduleErrorKind, type ApiProblem } from './errors';

function apiError(status: number, code: string): ApiError {
  return new ApiError(status, { code } as unknown as ApiProblem);
}

describe('moduleErrorKind', () => {
  it('returns disabled for module_disabled', () => {
    expect(moduleErrorKind(apiError(403, 'module_disabled'))).toBe('disabled');
  });

  it('returns read_only for entitlement_required', () => {
    expect(moduleErrorKind(apiError(403, 'entitlement_required'))).toBe('read_only');
  });

  it('returns null for other 403 codes', () => {
    expect(moduleErrorKind(apiError(403, 'forbidden'))).toBeNull();
  });

  it('returns null for a non-403 status', () => {
    expect(moduleErrorKind(apiError(401, 'module_disabled'))).toBeNull();
  });
});
