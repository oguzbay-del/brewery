import type { components, operations } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type Recipe = components['schemas']['Recipe'];
export type RecipePage = components['schemas']['Page_Recipe'];
export type RecipeQuery = NonNullable<operations['recipe_list']['parameters']['query']>;

export type Batch = components['schemas']['Batch'];
export type BatchPage = components['schemas']['Page_Batch'];
export type BatchQuery = NonNullable<operations['batch_list']['parameters']['query']>;

export type Folder = components['schemas']['Folder'];
export type FolderPage = components['schemas']['Page_Folder'];
export type FolderQuery = NonNullable<operations['folder_list']['parameters']['query']>;
export type NewFolder = components['schemas']['NewFolder'];

export type Tag = components['schemas']['Tag'];
export type TagPage = components['schemas']['Page_Tag'];
export type TagQuery = NonNullable<operations['tag_list']['parameters']['query']>;
export type NewTag = components['schemas']['NewTag'];

export type SearchResults = components['schemas']['SearchResults'];
export type SearchQuery = NonNullable<operations['search']['parameters']['query']>;

function queryString(query: object): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return params.size ? `?${params.toString()}` : '';
}

function workspacePath(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

export function listRecipes(
  workspaceId: string,
  query: RecipeQuery = {},
  signal?: AbortSignal,
): Promise<RecipePage> {
  return apiFetch(`${workspacePath(workspaceId)}/recipes${queryString(query)}`, { signal });
}

export function listBatches(
  workspaceId: string,
  query: BatchQuery = {},
  signal?: AbortSignal,
): Promise<BatchPage> {
  return apiFetch(`${workspacePath(workspaceId)}/batches${queryString(query)}`, { signal });
}

export function listFolders(
  workspaceId: string,
  query: FolderQuery = {},
  signal?: AbortSignal,
): Promise<FolderPage> {
  return apiFetch(`${workspacePath(workspaceId)}/folders${queryString(query)}`, { signal });
}

export function createFolder(
  workspaceId: string,
  body: NewFolder,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<Folder> {
  return apiFetch(`${workspacePath(workspaceId)}/folders`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(body),
    signal,
  });
}

export function updateFolder(
  workspaceId: string,
  folderId: string,
  body: NewFolder,
  ifMatch?: string,
  signal?: AbortSignal,
): Promise<Folder> {
  const headers: Record<string, string> = {
    'content-type': 'application/merge-patch+json',
  };
  if (ifMatch) headers['If-Match'] = ifMatch;
  return apiFetch(`${workspacePath(workspaceId)}/folders/${encodeURIComponent(folderId)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(body),
    signal,
  });
}

export function deleteFolder(
  workspaceId: string,
  folderId: string,
  ifMatch?: string,
  signal?: AbortSignal,
): Promise<void> {
  const headers: Record<string, string> = {};
  if (ifMatch) headers['If-Match'] = ifMatch;
  return apiFetch(`${workspacePath(workspaceId)}/folders/${encodeURIComponent(folderId)}`, {
    method: 'DELETE',
    headers,
    signal,
  });
}

export function listTags(
  workspaceId: string,
  query: TagQuery = {},
  signal?: AbortSignal,
): Promise<TagPage> {
  return apiFetch(`${workspacePath(workspaceId)}/tags${queryString(query)}`, { signal });
}

export function createTag(
  workspaceId: string,
  body: NewTag,
  idempotencyKey: string,
  signal?: AbortSignal,
): Promise<Tag> {
  return apiFetch(`${workspacePath(workspaceId)}/tags`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify(body),
    signal,
  });
}

export function updateTag(
  workspaceId: string,
  tagId: string,
  body: NewTag,
  ifMatch?: string,
  signal?: AbortSignal,
): Promise<Tag> {
  const headers: Record<string, string> = {
    'content-type': 'application/merge-patch+json',
  };
  if (ifMatch) headers['If-Match'] = ifMatch;
  return apiFetch(`${workspacePath(workspaceId)}/tags/${encodeURIComponent(tagId)}`, {
    method: 'PATCH',
    headers,
    body: JSON.stringify(body),
    signal,
  });
}

export function deleteTag(
  workspaceId: string,
  tagId: string,
  ifMatch?: string,
  signal?: AbortSignal,
): Promise<void> {
  const headers: Record<string, string> = {};
  if (ifMatch) headers['If-Match'] = ifMatch;
  return apiFetch(`${workspacePath(workspaceId)}/tags/${encodeURIComponent(tagId)}`, {
    method: 'DELETE',
    headers,
    signal,
  });
}

export function search(
  workspaceId: string,
  query: SearchQuery,
  signal?: AbortSignal,
): Promise<SearchResults> {
  return apiFetch(`${workspacePath(workspaceId)}/search${queryString(query)}`, { signal });
}
