import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyImport,
  createImport,
  errorMessage,
  getImport,
  importPath,
  importsPath,
  newIdempotencyKey,
  toImportPreview,
} from './api';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../api/client', () => ({ apiFetch }));

describe('import paths', () => {
  it('url encodes workspace and import ids', () => {
    expect(importsPath('ws 1')).toBe('/v1/workspaces/ws%201/imports');
    expect(importPath('ws 1', 'imp/2')).toBe('/v1/workspaces/ws%201/imports/imp%2F2');
  });
});

describe('createImport', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
  });

  it('uploads raw bytes with format and file-name query parameters', async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({
          id: 'imp-1',
          format: 'beerxml',
          status: 'parsed',
          recipes: [],
          equipment: [],
          warnings: [],
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const file = new File(['<recipes/>'], 'recipe.xml', { type: 'text/xml' });
    const preview = await createImport(
      'ws 1',
      { format: 'BeerXML', file, sourceName: 'recipe.xml' },
      'key-1',
    );

    expect(preview.id).toBe('imp-1');
    const call = vi.mocked(fetch).mock.calls[0];
    if (!call) throw new Error('fetch was not called');
    const [url, init] = call;
    expect(String(url)).toBe('/v1/workspaces/ws%201/imports?format=beerxml&file_name=recipe.xml');
    expect(init?.method).toBe('POST');
    expect(new Headers(init?.headers).get('Content-Type')).toBe('application/octet-stream');
    expect(new Headers(init?.headers).get('Idempotency-Key')).toBe('key-1');
    expect(init?.body).toBe(file);
  });
});

describe('getImport', () => {
  it('reads a preview from the encoded endpoint', async () => {
    apiFetch.mockReset();
    apiFetch.mockResolvedValue({
      id: 'imp/2',
      format: 'beerxml',
      status: 'parsed',
      recipes: [],
      equipment: [],
      warnings: ['unknown hop'],
    });

    const preview = await getImport('ws 1', 'imp/2');

    const call = apiFetch.mock.calls[0];
    if (!call) throw new Error('apiFetch was not called');
    const [url, init] = call;

    expect(url).toBe('/v1/workspaces/ws%201/imports/imp%2F2');
    expect(init.method).toBe('GET');
    expect(preview.warnings).toEqual(['unknown hop']);
  });
});

describe('applyImport', () => {
  it('posts to the apply endpoint with an idempotency key', async () => {
    apiFetch.mockReset();
    apiFetch.mockResolvedValue({
      import_id: 'imp-1',
      equipment_ids: [],
      mapping_decisions: {},
      recipes: [{ index: 0, recipe_id: 'r-1', version_id: 'v-1', name: 'Saison', source: {} }],
    });

    const result = await applyImport('ws 1', 'imp-1', 'key-3');

    const call = apiFetch.mock.calls[0];
    if (!call) throw new Error('apiFetch was not called');
    const [url, init] = call;

    expect(url).toBe('/v1/workspaces/ws%201/imports/imp-1/apply');
    expect(init.method).toBe('POST');
    expect(result.import_id).toBe('imp-1');
    expect(init.body).toEqual({});
    expect(init.idempotencyKey).toBe('key-3');
    expect(init.idempotencyKey).toBe('key-3');
  });
});

describe('toImportPreview', () => {
  it('returns the live OpenAPI preview shape', () => {
    const payload = {
      id: 'imp-1',
      format: 'beerjson',
      status: 'parsed',
      file_name: 'batch.json',
      recipes: [
        {
          index: 0,
          name: 'Saison',
          kind: 'all_grain',
          source: {},
          lines: [1, 1, 1, 0],
          warnings: [],
        },
      ],
      equipment: [],
      warnings: ['unknown ingredient'],
    };
    expect(toImportPreview(payload)).toEqual(payload);
  });

  it('falls back to safe defaults for unknown payloads', () => {
    expect(() => toImportPreview(null)).toThrow('Invalid import preview response');
  });
});

describe('newIdempotencyKey', () => {
  it('produces distinct non empty keys', () => {
    const first = newIdempotencyKey();
    const second = newIdempotencyKey();
    expect(first.length).toBeGreaterThan(0);
    expect(first).not.toBe(second);
  });
});

describe('errorMessage', () => {
  it('reads messages from errors, strings and records', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom');
    expect(errorMessage('plain text')).toBe('plain text');
    expect(errorMessage({ message: 'object message' })).toBe('object message');
    expect(errorMessage(undefined)).toBe('');
  });
});
