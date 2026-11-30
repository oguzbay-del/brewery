import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetchBlob } from './client';
import { ApiError } from './errors';

afterEach(() => {
  vi.unstubAllGlobals();
});

function pdf(body = '%PDF-1.7'): Response {
  return new Response(body, { status: 200, headers: { 'content-type': 'application/pdf' } });
}

function problem(status: number, code: string): Response {
  return new Response(
    JSON.stringify({
      type: `/errors/${code}`,
      title: code,
      status,
      code,
      request_id: `request-${status}`,
    }),
    { status, headers: { 'content-type': 'application/problem+json' } },
  );
}

describe('apiFetchBlob', () => {
  it('sends the default PDF Accept header and returns the blob', async () => {
    const fetchMock = vi.fn().mockResolvedValue(pdf());
    vi.stubGlobal('fetch', fetchMock);

    const blob = await apiFetchBlob('/v1/batches/1/report');
    expect(blob.type).toBe('application/pdf');
    await expect(blob.text()).resolves.toBe('%PDF-1.7');

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get('Accept')).toBe('application/pdf');
    expect(init.credentials).toBe('include');
  });

  it('sends a custom Accept header', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response('PNG', { status: 200, headers: { 'content-type': 'image/png' } }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const blob = await apiFetchBlob('/v1/batches/1/label', {}, 'image/png');
    expect(blob.type).toBe('image/png');
    await expect(blob.text()).resolves.toBe('PNG');

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    const headers = new Headers(init.headers);
    expect(headers.get('Accept')).toBe('image/png');
  });

  it('rejects a problem response with ApiError', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(problem(404, 'not_found')));
    const request = apiFetchBlob('/v1/batches/1/report');
    await expect(request).rejects.toBeInstanceOf(ApiError);
    await expect(request).rejects.toMatchObject({
      status: 404,
      code: 'not_found',
      requestId: 'request-404',
    });
  });
});
