import { describe, expect, it } from 'vitest';

import { ApiError, StaleVersionError, apiErrorFromResponse } from './errors';

describe('apiErrorFromResponse', () => {
  it('uses the header request id and internal code for a non-JSON body', async () => {
    const response = new Response('not json', {
      status: 500,
      headers: { 'x-request-id': 'req-abc' },
    });

    const error = await apiErrorFromResponse(response);

    expect(error).toBeInstanceOf(ApiError);
    expect(error).not.toBeInstanceOf(StaleVersionError);
    expect(error.code).toBe('internal');
    expect(error.requestId).toBe('req-abc');
    expect(error.problem).toBeNull();
  });

  it('keeps the request id from a problem body over the header', async () => {
    const problem = { code: 'not_found', request_id: 'problem-req' };
    const response = new Response(JSON.stringify(problem), {
      status: 404,
      headers: {
        'content-type': 'application/problem+json',
        'x-request-id': 'header-req',
      },
    });

    const error = await apiErrorFromResponse(response);

    expect(error.code).toBe('not_found');
    expect(error.requestId).toBe('problem-req');
  });

  it('returns a StaleVersionError for a 412 response', async () => {
    const problem = {
      code: 'stale_version',
      request_id: 'req-stale',
      current: { id: 'r-1', conflicting_fields: ['name', 7, 'notes'] },
    };
    const response = new Response(JSON.stringify(problem), {
      status: 412,
      headers: { 'content-type': 'application/json' },
    });

    const error = await apiErrorFromResponse(response);

    expect(error).toBeInstanceOf(StaleVersionError);
    const stale = error as StaleVersionError;
    expect(stale.status).toBe(412);
    expect(stale.current.id).toBe('r-1');
    expect(stale.current.conflicting_fields).toEqual(['name', 'notes']);
  });
});
