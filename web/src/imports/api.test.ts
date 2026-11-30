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
    apiFetch.mockReset();
  });

  it('uploads the file as multipart with an idempotency key', async () => {
    apiFetch.mockResolvedValue({ id: 'imp-1', status: 'pending', recipes: [] });

    const file = new File(['<recipes/>'], 'recipe.xml', { type: 'text/xml' });
    const preview = await createImport('ws 1', { format: 'BeerXML', file }, 'key-1');

    expect(preview.id).toBe('imp-1');
    expect(apiFetch).toHaveBeenCalledTimes(1);

    const call = apiFetch.mock.calls[0];
    if (!call) throw new Error('apiFetch was not called');
    const [url, init] = call;

    expect(url).toBe('/v1/workspaces/ws%201/imports');
    expect(init.method).toBe('POST');
    expect(init.headers['Idempotency-Key']).toBe('key-1');
    expect(init.headers['Content-Type']).toBeUndefined();

    const body = init.body as FormData;
    expect(body).toBeInstanceOf(FormData);
    expect(body.get('format')).toBe('BeerXML');
    expect((body.get('file') as File).name).toBe('recipe.xml');
  });

  it('sends raw content as JSON when there is no file', async () => {
    apiFetch.mockResolvedValue({ id: 'imp-2', status: 'pending' });

    await createImport('ws-1', { format: 'beersmith', content: '{"recipes":[]}' }, 'key-2');

    const call = apiFetch.mock.calls[0];
    if (!call) throw new Error('apiFetch was not called');
    const [url, init] = call;

    expect(url).toBe('/v1/workspaces/ws-1/imports');
    expect(init.headers['Idempotency-Key']).toBe('key-2');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body as string)).toEqual({
      format: 'beersmith',
      content: '{"recipes":[]}',
    });
  });
});

describe('getImport', () => {
  it('reads a preview from the encoded endpoint', async () => {
    apiFetch.mockReset();
    apiFetch.mockResolvedValue({
      id: 'imp/2',
      status: 'pending',
      unmatched_lines: [{ line: 3, reason: 'unknown hop' }],
    });

    const preview = await getImport('ws 1', 'imp/2');

    const call = apiFetch.mock.calls[0];
    if (!call) throw new Error('apiFetch was not called');
    const [url, init] = call;

    expect(url).toBe('/v1/workspaces/ws%201/imports/imp%2F2');
    expect(init.method).toBe('GET');
    expect(preview.unmatchedLines).toHaveLength(1);
  });
});

describe('applyImport', () => {
  it('posts to the apply endpoint with an idempotency key', async () => {
    apiFetch.mockReset();
    apiFetch.mockResolvedValue({ id: 'imp-1', status: 'applied', recipes: [{ name: 'Saison' }] });

    const preview = await applyImport('ws 1', 'imp-1', 'key-3');

    const call = apiFetch.mock.calls[0];
    if (!call) throw new Error('apiFetch was not called');
    const [url, init] = call;

    expect(url).toBe('/v1/workspaces/ws%201/imports/imp-1/apply');
    expect(init.method).toBe('POST');
    expect(init.headers['Idempotency-Key']).toBe('key-3');
    expect(preview.status).toBe('applied');
  });
});

describe('toImportPreview', () => {
  it('normalizes snake_case payloads', () => {
    const preview = toImportPreview({
      id: 'imp-1',
      format: 'BeerJSON',
      status: 'applied',
      source_name: 'batch.json',
      recipes: [{ id: 'r1', name: 'Saison', style: 'Saison', batch_size_liters: 20 }],
      unmatched_lines: [{ line: 7, reason: 'unknown ingredient', text: 'Mystery hops' }],
    });

    expect(preview).toEqual({
      id: 'imp-1',
      format: 'BeerJSON',
      status: 'applied',
      sourceName: 'batch.json',
      recipes: [{ id: 'r1', name: 'Saison', style: 'Saison', batchSizeLiters: 20 }],
      unmatchedLines: [{ line: 7, reason: 'unknown ingredient', text: 'Mystery hops' }],
    });
  });

  it('accepts camelCase payloads and normalizes the format casing', () => {
    const preview = toImportPreview({
      importId: 'imp-2',
      format: 'beerxml',
      status: 'unknown',
      sourceName: 'recipe.xml',
      unmatchedLines: [{ lineNumber: 2, message: 'bad row' }],
    });

    expect(preview.id).toBe('imp-2');
    expect(preview.format).toBe('BeerXML');
    expect(preview.status).toBe('pending');
    expect(preview.sourceName).toBe('recipe.xml');
    expect(preview.unmatchedLines).toEqual([{ line: 2, reason: 'bad row', text: null }]);
  });

  it('falls back to safe defaults for unknown payloads', () => {
    expect(toImportPreview(null)).toEqual({
      id: '',
      format: null,
      status: 'pending',
      sourceName: null,
      recipes: [],
      unmatchedLines: [],
    });
  });

  it('numbers unmatched lines when the server omits the line number', () => {
    const preview = toImportPreview({ unmatched_lines: [{ reason: 'a' }, { reason: 'b' }] });
    expect(preview.unmatchedLines.map((line) => line.line)).toEqual([1, 2]);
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
