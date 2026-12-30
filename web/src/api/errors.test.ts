import { describe, expect, it, vi } from 'vitest';
import {
  ApiError,
  apiErrorFromResponse,
  isForbidden,
  isStepUpRequired,
  moduleErrorKind,
  StaleVersionError,
} from './errors';
import type { ApiFieldIssue, ApiProblem } from './errors';

vi.mock('./client', () => ({ apiFetch: vi.fn() }));

function makeProblem(overrides: Record<string, unknown> = {}): ApiProblem {
  return {
    code: 'not_found',
    status: 404,
    title: 'Not found',
    type: 'about:blank',
    ...overrides,
  } as unknown as ApiProblem;
}

describe('ApiError construction', () => {
  it('takes status and code from the problem', () => {
    const error = new ApiError(404, makeProblem());
    expect(error.status).toBe(404);
    expect(error.code).toBe('not_found');
  });

  it('uses internal and an empty errors list without a problem', () => {
    const error = new ApiError(500, null);
    expect(error.code).toBe('internal');
    expect(error.errors).toEqual([]);
  });

  it('reads requestId from the problem first', () => {
    const error = new ApiError(404, makeProblem({ request_id: 'req-1' }), 'fallback');
    expect(error.requestId).toBe('req-1');
  });

  it('uses the fallback requestId when the problem has none', () => {
    const error = new ApiError(404, makeProblem(), 'fallback');
    expect(error.requestId).toBe('fallback');
  });

  it('uses null when neither requestId source is present', () => {
    const error = new ApiError(404, null);
    expect(error.requestId).toBeNull();
  });

  it('copies the field issues of the problem', () => {
    const issues = [
      { field: 'name', description: 'is required' },
      { field: 'amount', description: 'is negative' },
    ] as unknown as ApiFieldIssue[];
    const error = new ApiError(422, makeProblem({ code: 'validation_failed', errors: issues }));
    expect(error.errors).toEqual(issues);
  });

  it('stores the problem as given', () => {
    const problem = makeProblem();
    const error = new ApiError(404, problem);
    expect(error.problem).toBe(problem);
  });

  it('stores a null problem when absent', () => {
    const error = new ApiError(500, null);
    expect(error.problem).toBeNull();
  });

  it('sets the name and message', () => {
    const error = new ApiError(404, makeProblem());
    expect(error.name).toBe('ApiError');
    expect(error.message).toBe('HTTP 404 (not_found)');
  });
});

describe('apiErrorFromResponse', () => {
  it('extracts problem body and requestId from a 404 response', async () => {
    const response = new Response(
      JSON.stringify({
        code: 'not_found',
        status: 404,
        title: 'Not found',
        type: 'about:blank',
        request_id: 'req-42',
      }),
      { status: 404, headers: { 'x-request-id': 'req-42' } },
    );
    const error = await apiErrorFromResponse(response);
    expect(error.status).toBe(404);
    expect(error.code).toBe('not_found');
    expect(error.requestId).toBe('req-42');
    expect(error).toBeInstanceOf(ApiError);
    expect(error).not.toBeInstanceOf(StaleVersionError);
  });

  it('extracts field errors from a validation response', async () => {
    const response = new Response(
      JSON.stringify({
        code: 'validation_failed',
        status: 422,
        title: 'Validation failed',
        type: 'about:blank',
        errors: [
          { field: 'name', description: 'is required' },
          { field: 'amount', description: 'is negative' },
        ],
      }),
      { status: 422 },
    );
    const error = await apiErrorFromResponse(response);
    expect(error.code).toBe('validation_failed');
    expect(error.errors).toEqual([
      { field: 'name', description: 'is required' },
      { field: 'amount', description: 'is negative' },
    ]);
  });

  it('handles a non-JSON body by producing an error with empty errors', async () => {
    const response = new Response('Internal Server Error', {
      status: 500,
      headers: { 'x-request-id': 'req-err' },
    });
    const error = await apiErrorFromResponse(response);
    expect(error.status).toBe(500);
    expect(error.code).toBe('internal');
    expect(error.errors).toEqual([]);
    expect(error.problem).toBeNull();
    expect(error.requestId).toBe('req-err');
  });

  it('returns a StaleVersionError for a 412 response', async () => {
    const response = new Response(
      JSON.stringify({
        code: 'stale_version',
        status: 412,
        title: 'Precondition failed',
        type: 'about:blank',
        current: { conflicting_fields: ['name'] },
      }),
      { status: 412, headers: { 'x-request-id': 'req-412' } },
    );
    const error = await apiErrorFromResponse(response);
    expect(error).toBeInstanceOf(StaleVersionError);
    expect(error.status).toBe(412);
    expect(error.requestId).toBe('req-412');
  });
});

describe('isForbidden and isStepUpRequired', () => {
  const stepUpIssue = [{ field: '', code: 'step_up_required' }] as unknown as ApiFieldIssue[];

  it.each([
    ['403', new ApiError(403, makeProblem({ code: 'forbidden' })), true, false],
    ['403 without a problem body', new ApiError(403, null), true, false],
    ['403 step-up code', new ApiError(403, makeProblem({ code: 'step_up_required' })), true, true],
    [
      '403 step-up field issue',
      new ApiError(403, makeProblem({ code: 'forbidden', errors: stepUpIssue })),
      true,
      true,
    ],
    ['412', new StaleVersionError(412, makeProblem({ code: 'stale_version' })), false, false],
    [
      'step-up code with another status',
      new ApiError(401, makeProblem({ code: 'step_up_required' })),
      false,
      false,
    ],
    ['network error', new TypeError('Failed to fetch'), false, false],
    ['no error value', null, false, false],
  ])('classifies %s', (_name, error, forbidden, stepUp) => {
    expect(isForbidden(error)).toBe(forbidden);
    expect(isStepUpRequired(error)).toBe(stepUp);
  });
});

describe('moduleErrorKind', () => {
  it('returns disabled for a 403 module_disabled error', () => {
    const error = new ApiError(403, makeProblem({ code: 'module_disabled' }));
    expect(moduleErrorKind(error)).toBe('disabled');
  });

  it('returns read_only for a 403 entitlement_required error', () => {
    const error = new ApiError(403, makeProblem({ code: 'entitlement_required' }));
    expect(moduleErrorKind(error)).toBe('read_only');
  });

  it('returns null for a 403 with an unrelated code', () => {
    const error = new ApiError(403, makeProblem({ code: 'forbidden' }));
    expect(moduleErrorKind(error)).toBeNull();
  });

  it('returns null for a non-403 error', () => {
    const error = new ApiError(404, makeProblem({ code: 'not_found' }));
    expect(moduleErrorKind(error)).toBeNull();
  });
});
