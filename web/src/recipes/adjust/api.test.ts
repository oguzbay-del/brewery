import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  adjustRecipeVersion,
  calculateVersion,
  getVersionWithEtag,
  linesWithProposedAmounts,
  saveProposedAmounts,
} from './api';
import type { AdjustResult } from './api';

let fetchMock: ReturnType<typeof vi.fn>;

function jsonResponse(body: unknown, headers: Record<string, string> = {}): Response {
  const all: Record<string, string> = { 'content-type': 'application/json', ...headers };
  return {
    ok: true,
    status: 200,
    headers: { get: (name: string) => all[name.toLowerCase()] ?? null } as unknown as Headers,
    json: async () => body,
    text: async () => JSON.stringify(body),
  } as unknown as Response;
}

function call(index: number): { url: string; init: RequestInit } {
  const c = fetchMock.mock.calls[index] as [string, RequestInit];
  return { url: c[0], init: c[1] };
}

beforeEach(() => {
  fetchMock = vi.fn();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const result: AdjustResult = {
  target: 'ibu',
  value: 30,
  status: 'adjusted',
  reached: true,
  color_min_srm: null,
  color_max_srm: null,
  fermentables: [{ name: 'Pale malt', amount_kg: 4.5 }],
  hops: [
    { name: 'Cascade', amount_kg: 0.02 },
    { name: 'Citra', amount_kg: 0.04 },
  ],
  summary: null,
};

describe('target adjust api', () => {
  it('posts the target to recipe_version_adjust', async () => {
    fetchMock.mockResolvedValue(jsonResponse(result));
    await adjustRecipeVersion('w 1', 'v', { target: 'ibu', value: 30 });
    const { url, init } = call(0);
    expect(url).toContain('/v1/workspaces/w%201/recipe-versions/v/adjust');
    expect(init.method).toBe('POST');
    expect(JSON.parse(String(init.body))).toEqual({ target: 'ibu', value: 30 });
  });

  it('keeps line ids and other properties and changes only the amount', () => {
    const lines = linesWithProposedAmounts(
      [
        { id: 'a', name: 'Cascade', amount_kg: 0.03, alpha_pct: 5.5 },
        { id: 'b', name: 'Citra', amount_kg: 0.05 },
      ],
      result.hops,
    );
    expect(lines).toEqual([
      { id: 'a', name: 'Cascade', amount_kg: 0.02, alpha_pct: 5.5 },
      { id: 'b', name: 'Citra', amount_kg: 0.04 },
    ]);
  });

  it('saves fermentables and hops with If-Match as a merge patch', async () => {
    fetchMock.mockResolvedValue(jsonResponse({}, { etag: '"v2"' }));
    await saveProposedAmounts(
      'w',
      'v',
      {
        version: {
          fermentables: [{ id: 'f', name: 'Pale malt', amount_kg: 4 }],
          hops: [
            { id: 'a', amount_kg: 0.03 },
            { id: 'b', amount_kg: 0.05 },
          ],
        },
        etag: '"v1"',
      },
      result,
    );
    const { url, init } = call(0);
    expect(url).toContain('/v1/workspaces/w/recipe-versions/v');
    expect(init.method).toBe('PATCH');
    const headers = new Headers(init.headers);
    expect(headers.get('If-Match')).toBe('"v1"');
    expect(headers.get('Content-Type')).toBe('application/merge-patch+json');
    expect(JSON.parse(String(init.body))).toEqual({
      fermentables: [{ id: 'f', name: 'Pale malt', amount_kg: 4.5 }],
      hops: [
        { id: 'a', amount_kg: 0.02 },
        { id: 'b', amount_kg: 0.04 },
      ],
    });
  });

  it('refuses to save without an ETag', async () => {
    await expect(
      saveProposedAmounts('w', 'v', { version: {}, etag: null }, result),
    ).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('recipe version request api', () => {
  it('getVersionWithEtag sends GET to the version path and returns the etag header', async () => {
    const body = { status: 'draft', fermentables: [] };
    fetchMock.mockResolvedValue(jsonResponse(body, { etag: '"v7"' }));
    const answer = await getVersionWithEtag('w 1', 'v');
    const { url, init } = call(0);
    expect(url).toContain('/v1/workspaces/w%201/recipe-versions/v');
    expect(url).not.toContain('/adjust');
    expect(url).not.toContain('/calculate');
    expect(init.method).toBeUndefined();
    expect(answer.etag).toBe('"v7"');
    expect(answer.version).toEqual(body);
  });

  it('getVersionWithEtag propagates a server error', async () => {
    fetchMock.mockRejectedValueOnce(new Error('not found'));
    await expect(getVersionWithEtag('w', 'bad')).rejects.toThrow('not found');
  });

  it('calculateVersion posts to the calculate path and returns the summary', async () => {
    const summary = { og_sg: 1.05, abv_pct: 5 };
    fetchMock.mockResolvedValue(jsonResponse(summary));
    const answer = await calculateVersion('w', 'v');
    const { url, init } = call(0);
    expect(url).toContain('/v1/workspaces/w/recipe-versions/v/calculate');
    expect(init.method).toBe('POST');
    expect(answer).toEqual(summary);
  });

  it('calculateVersion propagates a server error', async () => {
    fetchMock.mockRejectedValueOnce(new Error('server error'));
    await expect(calculateVersion('w', 'v')).rejects.toThrow('server error');
  });
});
