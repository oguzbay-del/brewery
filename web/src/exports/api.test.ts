import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExport, getExport, isFinished } from './api';

let fetchMock: ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: true,
    status,
    headers: { get: () => 'application/json' } as unknown as Headers,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

beforeEach(() => {
  fetchMock = vi.fn().mockResolvedValue(jsonResponse({ id: 'j', status: 'queued' }, 202));
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('exports api', () => {
  it('posts export_create and reads export_get', async () => {
    await createExport('w 1', { scope: 'recipe', scope_id: 'r', format: 'beerxml' });
    await getExport('w 1', 'j/1');
    const [postUrl, postInit] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(postUrl).toContain('/v1/workspaces/w%201/exports');
    expect(postInit.method).toBe('POST');
    expect(JSON.parse(String(postInit.body))).toEqual({
      scope: 'recipe',
      scope_id: 'r',
      format: 'beerxml',
    });
    expect((fetchMock.mock.calls[1] as [string])[0]).toContain(
      '/v1/workspaces/w%201/exports/j%2F1',
    );
  });

  it('knows which job states are final', () => {
    const job = (status: string) => ({ status }) as Parameters<typeof isFinished>[0];
    expect(isFinished(job('queued'))).toBe(false);
    expect(isFinished(job('running'))).toBe(false);
    expect(isFinished(job('done'))).toBe(true);
    expect(isFinished(job('failed'))).toBe(true);
    expect(isFinished(job('expired'))).toBe(true);
  });
});
