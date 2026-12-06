import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';
import { apiErrorFromResponse } from '../api/errors';

/**
 * Values accepted by the `format` field of `POST /v1/workspaces/{workspace_id}/imports`.
 * The server owns parsing, so the client never interprets the file content.
 */
export const IMPORT_FORMATS = ['BeerXML', 'BeerJSON', 'beersmith', 'Brewfather'] as const;

export type ImportFormat = (typeof IMPORT_FORMATS)[number];
export type ImportStatus = 'parsed' | 'applied';

export type ImportPreview = components['schemas']['ImportPreview'];
export type ImportRecipe = components['schemas']['ImportItem'];
export type ApplyResult = components['schemas']['ApplyResult'];

/** Source column name to recipe field name. */
export type ImportMapping = Record<string, string>;

export interface CreateImportInput {
  format: ImportFormat;
  file: File;
  sourceName?: string;
}

const BASE_PATH = '/v1/workspaces';

export function toImportPreview(payload: unknown): ImportPreview {
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Invalid import preview response');
  }
  return payload as ImportPreview;
}

export function importsPath(workspaceId: string): string {
  return `${BASE_PATH}/${encodeURIComponent(workspaceId)}/imports`;
}

export function importPath(workspaceId: string, importId: string): string {
  return `${importsPath(workspaceId)}/${encodeURIComponent(importId)}`;
}

function formatQuery(format: ImportFormat): string {
  const values: Record<ImportFormat, string> = {
    BeerXML: 'beerxml',
    BeerJSON: 'beerjson',
    beersmith: 'beersmith',
    Brewfather: 'brewfather',
  };
  return values[format];
}

const baseUrl = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

/** Request id for the `X-Request-ID` header, as the JSON client sends. */
function requestId(): string {
  const cryptoApi = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  return `request-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function requestUrl(path: string): string {
  return /^https?:\/\//i.test(path) ? path : `${baseUrl}${path}`;
}

/** Creates an import (upload + server side parse) and returns its preview. */
export async function createImport(
  workspaceId: string,
  input: CreateImportInput,
  idempotencyKey: string,
): Promise<ImportPreview> {
  const params = new URLSearchParams({ format: formatQuery(input.format) });
  if (input.sourceName) params.set('file_name', input.sourceName);
  const response = await fetch(requestUrl(`${importsPath(workspaceId)}?${params.toString()}`), {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/octet-stream',
      'Idempotency-Key': idempotencyKey,
      'X-Request-ID': requestId(),
    },
    body: input.file,
  });
  if (!response.ok) throw await apiErrorFromResponse(response);
  const payload: unknown = await response.json();
  return toImportPreview(payload);
}

/** Reads an existing import, including its unmatched lines. */
export async function getImport(workspaceId: string, importId: string): Promise<ImportPreview> {
  const payload: unknown = await apiFetch(importPath(workspaceId, importId), { method: 'GET' });
  return toImportPreview(payload);
}

/** Applies the import; the same `Idempotency-Key` makes retries safe. */
export async function applyImport(
  workspaceId: string,
  importId: string,
  mapping: ImportMapping,
  idempotencyKey: string,
): Promise<ApplyResult> {
  return apiFetch<ApplyResult>(`${importPath(workspaceId, importId)}/apply`, {
    method: 'POST',
    body: { mapping_decisions: mapping },
    idempotencyKey,
  });
}

/** Generates a key for the `Idempotency-Key` header of the POST calls. */
export function newIdempotencyKey(): string {
  const source = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (source && typeof source.randomUUID === 'function') {
    return source.randomUUID();
  }
  return `import-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** Extracts a readable message from whatever the client layer throws. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim() !== '') {
    return error.message;
  }
  if (typeof error === 'string' && error.trim() !== '') {
    return error;
  }
  if (typeof error === 'object' && error !== null) {
    const record = error as Record<string, unknown>;
    for (const key of ['message', 'detail', 'title', 'error']) {
      const value = record[key];
      if (typeof value === 'string' && value.trim() !== '') return value;
    }
  }
  return '';
}
