import { afterEach, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import {
  createFolder,
  createTag,
  deleteFolder,
  deleteTag,
  listRecipes,
  setRecipeFavorite,
  setRecipeTag,
  updateFolder,
} from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

afterEach(() => vi.clearAllMocks());

it('sends an encoded workspace and every supported query parameter', async () => {
  const signal = new AbortController().signal;
  vi.mocked(apiFetch).mockResolvedValue({ items: [], next_cursor: null });
  await listRecipes(
    'ws / 1',
    {
      q: 'pale ale',
      folder_id: 'folder',
      tag_id: 'tag',
      favorite: true,
      kind: 'mead',
      limit: 20,
      cursor: 'a+b',
      sort: '-name',
    },
    signal,
  );
  const [url, options] = vi.mocked(apiFetch).mock.calls[0]!;
  const [path, query] = url.split('?');
  expect(path).toBe('/v1/workspaces/ws%20%2F%201/recipes');
  expect(Object.fromEntries(new URLSearchParams(query))).toEqual({
    q: 'pale ale',
    folder_id: 'folder',
    tag_id: 'tag',
    favorite: 'true',
    kind: 'mead',
    limit: '20',
    cursor: 'a+b',
    sort: '-name',
  });
  expect(options).toEqual({ signal });
});

it('omits empty optional parameters', async () => {
  vi.mocked(apiFetch).mockResolvedValue({ items: [] });
  await listRecipes('ws', { q: '' });
  expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws/recipes', { signal: undefined });
});
describe('createFolder', () => {
  it('sends a POST with body and idempotency key', async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    await createFolder('ws', { name: 'My Folder' }, 'key-123', new AbortController().signal);
    const [url, options] = vi.mocked(apiFetch).mock.calls[0]!;
    expect(url).toBe('/v1/workspaces/ws/folders');
    expect(options!.method).toBe('POST');
    expect(options!.headers).toEqual({
      'content-type': 'application/json',
      'Idempotency-Key': 'key-123',
    });
    expect(JSON.parse(options!.body as string)).toEqual({ name: 'My Folder' });
  });
});

describe('updateFolder', () => {
  it('sends a PATCH with merge-patch content type and optional If-Match', async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    await updateFolder('ws', 'folder 1', { name: 'Updated' }, '"v1"', new AbortController().signal);
    const [url, options] = vi.mocked(apiFetch).mock.calls[0]!;
    expect(url).toBe('/v1/workspaces/ws/folders/folder%201');
    expect(options!.method).toBe('PATCH');
    expect(options!.headers).toEqual({
      'content-type': 'application/merge-patch+json',
      'If-Match': '"v1"',
    });
    expect(JSON.parse(options!.body as string)).toEqual({ name: 'Updated' });
  });
});

describe('deleteFolder', () => {
  it('sends a DELETE with encoded folder id and optional If-Match', async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);
    await deleteFolder('ws', 'folder 1', '"v2"', new AbortController().signal);
    const [url, options] = vi.mocked(apiFetch).mock.calls[0]!;
    expect(url).toBe('/v1/workspaces/ws/folders/folder%201');
    expect(options!.method).toBe('DELETE');
    expect(options!.headers).toEqual({ 'If-Match': '"v2"' });
  });
});

describe('createTag', () => {
  it('sends a POST with body and idempotency key', async () => {
    vi.mocked(apiFetch).mockResolvedValue({});
    await createTag('ws', { name: 'Sour' }, 'key-456', new AbortController().signal);
    const [url, options] = vi.mocked(apiFetch).mock.calls[0]!;
    expect(url).toBe('/v1/workspaces/ws/tags');
    expect(options!.method).toBe('POST');
    expect(options!.headers).toEqual({
      'content-type': 'application/json',
      'Idempotency-Key': 'key-456',
    });
    expect(JSON.parse(options!.body as string)).toEqual({ name: 'Sour' });
  });
});

describe('deleteTag', () => {
  it('sends a DELETE with encoded tag id and optional If-Match', async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);
    await deleteTag('ws', 'tag 1', '"v3"', new AbortController().signal);
    const [url, options] = vi.mocked(apiFetch).mock.calls[0]!;
    expect(url).toBe('/v1/workspaces/ws/tags/tag%201');
    expect(options!.method).toBe('DELETE');
    expect(options!.headers).toEqual({ 'If-Match': '"v3"' });
  });
});

describe('setRecipeTag', () => {
  it('sends a PUT when on is true', async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);
    await setRecipeTag('ws', 'recipe 1', 'tag 1', true);
    const [url, options] = vi.mocked(apiFetch).mock.calls[0]!;
    expect(url).toBe('/v1/workspaces/ws/recipes/recipe%201/tags/tag%201');
    expect(options!.method).toBe('PUT');
  });

  it('sends a DELETE when on is false', async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);
    await setRecipeTag('ws', 'recipe 1', 'tag 1', false);
    const [url, options] = vi.mocked(apiFetch).mock.calls[0]!;
    expect(url).toBe('/v1/workspaces/ws/recipes/recipe%201/tags/tag%201');
    expect(options!.method).toBe('DELETE');
  });
});

describe('setRecipeFavorite', () => {
  it('sends a PUT when on is true', async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);
    await setRecipeFavorite('ws', 'recipe 1', true);
    const [url, options] = vi.mocked(apiFetch).mock.calls[0]!;
    expect(url).toBe('/v1/workspaces/ws/recipes/recipe%201/favorite');
    expect(options!.method).toBe('PUT');
  });

  it('sends a DELETE when on is false', async () => {
    vi.mocked(apiFetch).mockResolvedValue(undefined);
    await setRecipeFavorite('ws', 'recipe 1', false);
    const [url, options] = vi.mocked(apiFetch).mock.calls[0]!;
    expect(url).toBe('/v1/workspaces/ws/recipes/recipe%201/favorite');
    expect(options!.method).toBe('DELETE');
  });
});
