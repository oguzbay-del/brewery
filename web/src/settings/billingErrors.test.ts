import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/errors';
import { billingProblem } from './billingErrors';

type Problem = ConstructorParameters<typeof ApiError>[1];

function makeError(status: number, code: string, issues: string[] = []): ApiError {
  const problem = {
    code,
    status,
    title: 'billing error',
    type: 'about:blank',
    errors: issues.map((issue) => ({
      code: issue,
      field: 'billing',
      description: 'billing conflict',
    })),
  } as unknown as Problem;
  return new ApiError(status, problem);
}

describe('billingProblem', () => {
  it('returns null for a non-ApiError input', () => {
    expect(billingProblem(new Error('network'))).toBeNull();
    expect(billingProblem(null)).toBeNull();
    expect(billingProblem(undefined)).toBeNull();
    expect(billingProblem({ status: 403, code: 'forbidden' })).toBeNull();
  });

  it('returns forbidden for a 403 with code forbidden', () => {
    expect(billingProblem(makeError(403, 'forbidden'))).toBe('forbidden');
  });

  it('returns billing_unavailable for a 503 with code billing_unavailable', () => {
    expect(billingProblem(makeError(503, 'billing_unavailable'))).toBe('billing_unavailable');
  });

  it('returns already_subscribed for a 409 with issue code already_subscribed', () => {
    expect(billingProblem(makeError(409, 'conflict', ['already_subscribed']))).toBe(
      'already_subscribed',
    );
  });

  it('returns other_source_active for a 409 with issue code other_source_active', () => {
    expect(billingProblem(makeError(409, 'conflict', ['other_source_active']))).toBe(
      'other_source_active',
    );
  });

  it('returns null for a 409 with no known issue code', () => {
    expect(billingProblem(makeError(409, 'conflict'))).toBeNull();
    expect(billingProblem(makeError(409, 'conflict', ['unrelated_issue']))).toBeNull();
  });

  it('returns null for an ApiError that does not match a billing problem', () => {
    expect(billingProblem(makeError(500, 'internal'))).toBeNull();
    expect(billingProblem(makeError(403, 'module_disabled'))).toBeNull();
    expect(billingProblem(makeError(503, 'forbidden'))).toBeNull();
  });
});
