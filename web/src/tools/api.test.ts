import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import {
  alcohol,
  carbonation,
  dilution,
  extractFieldErrors,
  gravityConvert,
  hydrometerCorrect,
  refractometerFermenting,
  refractometerUnfermented,
} from './api';

let fetchMock: ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => 'application/json' } as unknown as Headers,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function calledUrl(call: unknown[]): string {
  const input = call[0];

  if (typeof input === 'string') {
    return input;
  }

  if (input instanceof URL) {
    return input.toString();
  }

  if (input && typeof input === 'object' && 'url' in input) {
    return String((input as { url: unknown }).url);
  }

  return String(input);
}

function calledBody(call: unknown[]): unknown {
  const init = call[1] as RequestInit | undefined;
  return init?.body ? JSON.parse(String(init.body)) : undefined;
}

function firstCall(): unknown[] {
  return fetchMock.mock.calls[0] as unknown[];
}

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('tools api', () => {
  it('posts refractometer-unfermented to the encoded workspace URL', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ specific_gravity: 1.048 }));

    const result = await refractometerUnfermented('ws 1', { brix: 12 });

    expect(result).toEqual({ specific_gravity: 1.048 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(calledUrl(firstCall())).toContain(
      '/v1/workspaces/ws%201/tools/refractometer-unfermented',
    );
    expect(calledBody(firstCall())).toEqual({ brix: 12 });
  });

  it('posts refractometer-fermenting', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ specific_gravity: 1.012 }));

    const result = await refractometerFermenting('ws-1', {
      brix: 8,
      original_gravity: 1.06,
    });

    expect(result).toEqual({ specific_gravity: 1.012 });
    expect(calledUrl(firstCall())).toContain('/v1/workspaces/ws-1/tools/refractometer-fermenting');
    expect(calledBody(firstCall())).toEqual({
      brix: 8,
      original_gravity: 1.06,
    });
  });

  it('posts carbonation', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ volumes_co2: 2.4 }));

    const result = await carbonation('ws-1', {
      temperature_c: 18,
      pressure_kpa: 150,
    });

    expect(result).toEqual({ volumes_co2: 2.4 });
    expect(calledUrl(firstCall())).toContain('/v1/workspaces/ws-1/tools/carbonation');
    expect(calledBody(firstCall())).toEqual({
      temperature_c: 18,
      pressure_kpa: 150,
    });
  });

  it('posts dilution', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ water_l: 1.5 }));

    const result = await dilution('ws-1', {
      current_gravity: 1.06,
      current_volume_l: 20,
      target_gravity: 1.05,
    });

    expect(result).toEqual({ water_l: 1.5 });
    expect(calledUrl(firstCall())).toContain('/v1/workspaces/ws-1/tools/dilution');
    expect(calledBody(firstCall())).toEqual({
      current_gravity: 1.06,
      current_volume_l: 20,
      target_gravity: 1.05,
    });
  });

  it('posts gravity-convert', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ value: 1.048 }));

    const result = await gravityConvert('ws-1', {
      value: 12,
      from: 'plato',
      to: 'sg',
    });

    expect(result).toEqual({ value: 1.048 });
    expect(calledUrl(firstCall())).toContain('/v1/workspaces/ws-1/tools/gravity-convert');
    expect(calledBody(firstCall())).toEqual({
      value: 12,
      from: 'plato',
      to: 'sg',
    });
  });

  it('posts hydrometer-correct', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ corrected: 1.051 }));

    const result = await hydrometerCorrect('ws-1', {
      reading: 1.05,
      temperature_c: 25,
      calibration_temperature_c: 20,
    });

    expect(result).toEqual({ corrected: 1.051 });
    expect(calledUrl(firstCall())).toContain('/v1/workspaces/ws-1/tools/hydrometer-correct');
    expect(calledBody(firstCall())).toEqual({
      reading: 1.05,
      temperature_c: 25,
      calibration_temperature_c: 20,
    });
  });

  it('posts alcohol', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ abv: 6.3 }));

    const result = await alcohol('ws-1', {
      original_gravity: 1.06,
      final_gravity: 1.012,
    });

    expect(result).toEqual({ abv: 6.3 });
    expect(calledUrl(firstCall())).toContain('/v1/workspaces/ws-1/tools/alcohol');
    expect(calledBody(firstCall())).toEqual({
      original_gravity: 1.06,
      final_gravity: 1.012,
    });
  });
});

describe('extractFieldErrors', () => {
  it('maps the FieldIssue array of a problem+json response to field names', () => {
    const problem = {
      code: 'validation_failed',
      errors: [
        { field: '/brix', code: 'out_of_range' },
        { field: '/original_gravity', code: 'out_of_range' },
      ],
    };
    const error = new ApiError(422, problem as never);

    expect(extractFieldErrors(error, 'invalid')).toEqual({
      brix: 'invalid',
      original_gravity: 'invalid',
    });
  });

  it('ignores an error that is not an ApiError', () => {
    expect(extractFieldErrors(new Error('boom'), 'invalid')).toEqual({});
  });

  it('skips an issue with an empty field pointer', () => {
    const error = new ApiError(422, {
      code: 'validation_failed',
      errors: [{ field: '/', code: 'required' }],
    } as never);

    expect(extractFieldErrors(error, 'invalid')).toEqual({});
  });
});
