import { afterEach, describe, expect, it, vi } from 'vitest';
import { fileIssue, MAX_FILE_BYTES, mediaType, putFile, sha256Hex } from './upload';

const upload = {
  method: 'PUT',
  url: 'https://files.example.com/object',
  headers: { 'content-type': 'image/png', 'content-length': '3' },
  expires_at: '2026-12-24T10:00:00Z',
};

class FakeRequest {
  static status = 200;
  static last: FakeRequest | null = null;
  static fail = false;
  upload: { onprogress: ((event: unknown) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  status = 0;
  headers: Record<string, string> = {};
  opened: string[] = [];
  open(method: string, url: string) {
    this.opened = [method, url];
  }
  setRequestHeader(name: string, value: string) {
    this.headers[name] = value;
  }
  send() {
    FakeRequest.last = this;
    this.upload.onprogress?.({ lengthComputable: true, loaded: 1, total: 4 });
    if (FakeRequest.fail) {
      this.onerror?.();
      return;
    }
    this.status = FakeRequest.status;
    this.onload?.();
  }
}

afterEach(() => {
  FakeRequest.status = 200;
  FakeRequest.fail = false;
  vi.unstubAllGlobals();
});

describe('upload', () => {
  it('refuses a type and a size that the server refuses', () => {
    const allowed = ['image/png', 'image/heic'];
    expect(fileIssue(new File(['abc'], 'a.txt', { type: 'text/plain' }), allowed)).toBe('type');
    expect(fileIssue(new File([], 'a.png', { type: 'image/png' }), allowed)).toBe('size');
    const large = new File(['a'], 'a.png', { type: 'image/png' });
    Object.defineProperty(large, 'size', { value: MAX_FILE_BYTES + 1 });
    expect(fileIssue(large, allowed)).toBe('size');
    expect(mediaType(new File(['a'], 'IMG.HEIC'))).toBe('image/heic');
  });

  it('gives the SHA-256 in hex', async () => {
    await expect(sha256Hex(new Blob(['abc']))).resolves.toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });

  it('sends the presigned headers and reports the progress', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeRequest);
    const progress = vi.fn();
    await putFile(upload, new Blob(['abc']), progress);
    expect(FakeRequest.last?.opened).toEqual(['PUT', upload.url]);
    expect(FakeRequest.last?.headers).toEqual({ 'content-type': 'image/png' });
    expect(progress).toHaveBeenCalledWith(25);
  });

  it('fails on a refusal and on a network error', async () => {
    vi.stubGlobal('XMLHttpRequest', FakeRequest);
    FakeRequest.status = 403;
    await expect(putFile(upload, new Blob(['abc']), vi.fn())).rejects.toThrow('403');
    FakeRequest.fail = true;
    await expect(putFile(upload, new Blob(['abc']), vi.fn())).rejects.toThrow('Upload failed');
  });
});
