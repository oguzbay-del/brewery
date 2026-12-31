import { afterEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../api/client';
import { downloadBatchFile, listBatchFiles } from './storedFilesApi';

vi.mock('../api/client', () => ({ apiFetch: vi.fn() }));
const apiFetchMock = vi.mocked(apiFetch);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

describe('stored files API', () => {
  it('filters the attachments and the scans by the batch', async () => {
    apiFetchMock.mockResolvedValue({ items: [] });
    await listBatchFiles('w 1', 'attachments', 'b1');
    await listBatchFiles('w 1', 'scanned-documents', 'b1', 'c2');
    expect(apiFetchMock.mock.calls.map((call) => call[0])).toEqual([
      '/v1/workspaces/w%201/attachments?record_kind=batch&record_id=b1',
      '/v1/workspaces/w%201/scanned-documents?batch_id=b1&cursor=c2',
    ]);
  });

  it('reads the presigned link without cookies and keeps the media type of the server', async () => {
    apiFetchMock.mockResolvedValue({
      url: 'https://files.example.com/o',
      content_type: 'image/png',
    });
    const fetchMock = vi.fn().mockResolvedValue(new Response('abc'));
    vi.stubGlobal('fetch', fetchMock);
    const blob = await downloadBatchFile('w', 'attachments', 'a1');
    expect(apiFetchMock.mock.calls[0]?.[0]).toBe('/v1/workspaces/w/attachments/a1/download');
    expect(fetchMock).toHaveBeenCalledWith('https://files.example.com/o', {
      credentials: 'omit',
      signal: undefined,
    });
    expect(blob.type).toBe('image/png');
    expect(blob.size).toBe(3);
  });

  it('fails when the object store refuses the link', async () => {
    apiFetchMock.mockResolvedValue({
      url: 'https://files.example.com/o',
      content_type: 'image/png',
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 403 })));
    await expect(downloadBatchFile('w', 'attachments', 'a1')).rejects.toThrow('403');
  });
});
