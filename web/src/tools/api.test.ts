import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import openapiSource from '../../../sozlesme/openapi/openapi.json?raw';
import { extractFieldErrors, runTool } from './api';
import { TOOLS } from './definitions';
import type { ToolId } from './definitions';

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
  it('posts a tool body to the encoded workspace URL', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ og_sg: 1.048 }));

    const result = await runTool('ws 1', 'refractometer-unfermented', { brix: 12 });

    expect(result).toEqual({ og_sg: 1.048 });
    expect(calledUrl(firstCall())).toContain(
      '/v1/workspaces/ws%201/tools/refractometer-unfermented',
    );
    expect((firstCall()[1] as RequestInit).method).toBe('POST');
    expect(calledBody(firstCall())).toEqual({ brix: 12 });
  });
});

type Operation = {
  requestBody?: { content?: { 'application/json'?: { example?: Record<string, unknown> } } };
};

const contract = JSON.parse(openapiSource) as { paths: Record<string, { post?: Operation }> };

/** Request field names of the example of a tool operation in the contract. */
function exampleKeys(endpoint: string): string[] {
  const operation = contract.paths[`/v1/workspaces/{workspace_id}/tools/${endpoint}`]?.post;
  const example = operation?.requestBody?.content?.['application/json']?.example;
  if (!example) throw new Error(`No contract example for ${endpoint}`);
  return Object.keys(example);
}

/** The request field of a form field (`lab.moisture_pct` is part of `lab`). */
function root(name: string): string {
  return name.split('.')[0] ?? name;
}

/**
 * Optional server fields that the screen does not offer: the tun data (mass and
 * heat capacity), the refractometer zero reading and the sugar of a forced keg.
 */
const NOT_OFFERED: Partial<Record<ToolId, string[]>> = {
  'refractometer-unfermented': ['zero_brix'],
  'keg-pressure': ['agent'],
  'strike-temp': ['tun'],
  'infusion-temp': ['tun'],
  'infusion-amount': ['tun'],
  // The salt exclusion list is not on the screen; the server then uses all salts.
  'profile-tool': ['excluded'],
};

describe('tool definitions against the contract', () => {
  it.each(TOOLS.map((tool) => [tool.id, tool] as const))(
    '%s offers every field of the contract example',
    (_id, tool) => {
      const sent = new Set([
        ...tool.fields.map((field) => root(field.name)),
        ...Object.keys(tool.fixed ?? {}),
        ...(NOT_OFFERED[tool.id] ?? []),
      ]);
      for (const key of exampleKeys(tool.endpoint)) {
        expect(sent, `${tool.id} must send ${key}`).toContain(key);
      }
    },
  );

  it.each(TOOLS.map((tool) => [tool.id, tool] as const))(
    '%s sends no required field that the contract example does not name',
    (_id, tool) => {
      const known = new Set(exampleKeys(tool.endpoint));
      for (const field of tool.fields) {
        // An unset checkbox is `false`, the default of the server.
        if (!field.optional && field.kind !== 'checkbox') {
          expect(known, `${tool.id} sends ${field.name}`).toContain(root(field.name));
        }
      }
    },
  );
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
