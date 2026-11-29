import { apiFetch } from '../api/client';

/**
 * Values accepted by the `format` field of `POST /v1/workspaces/{workspace_id}/imports`.
 * The server owns parsing, so the client never interprets the file content.
 */
export const IMPORT_FORMATS = ['BeerXML', 'BeerJSON', 'beersmith', 'Brewfather'] as const;

export type ImportFormat = (typeof IMPORT_FORMATS)[number];

export type ImportStatus = 'pending' | 'applied' | 'failed';

export interface UnmatchedLine {
  /** 1-based line number inside the uploaded file. */
  line: number;
  /** Reason reported by the server for not matching the line. */
  reason: string;
  /** Raw text of the line, when the server sends it back. */
  text: string | null;
}

export interface ImportRecipe {
  id: string;
  name: string;
  style: string | null;
  batchSizeLiters: number | null;
}

export interface ImportPreview {
  id: string;
  format: ImportFormat | null;
  status: ImportStatus;
  sourceName: string | null;
  recipes: ImportRecipe[];
  unmatchedLines: UnmatchedLine[];
}

export interface CreateImportInput {
  format: ImportFormat;
  /** File upload variant: sent as `multipart/form-data`. */
  file?: File;
  /** JSON variant: raw file content sent as `application/json`. */
  content?: string;
  sourceName?: string;
}

const BASE_PATH = '/v1/workspaces';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readString(source: Record<string, unknown>, ...keys: string[]): string | null {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'string' && value.trim() !== '') {
      return value;
    }
  }
  return null;
}

function readNumber(source: Record<string, unknown>, ...keys: string[]): number | null {
  for (const key of keys) {
    const value = source[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
  }
  return null;
}

function readRecords(
  source: Record<string, unknown>,
  ...keys: string[]
): Record<string, unknown>[] {
  for (const key of keys) {
    const value = source[key];
    if (Array.isArray(value)) {
      return value.filter(isRecord);
    }
  }
  return [];
}

function toImportFormat(value: string | null): ImportFormat | null {
  if (value === null) {
    return null;
  }
  const normalized = value.toLowerCase();
  return IMPORT_FORMATS.find((format) => format.toLowerCase() === normalized) ?? null;
}

function toImportStatus(value: string | null): ImportStatus {
  switch (value) {
    case 'applied':
    case 'completed':
      return 'applied';
    case 'failed':
    case 'error':
      return 'failed';
    default:
      return 'pending';
  }
}

function toImportRecipe(value: Record<string, unknown>, index: number): ImportRecipe {
  return {
    id: readString(value, 'id', 'recipe_id', 'recipeId') ?? `recipe-${index + 1}`,
    name: readString(value, 'name', 'recipe_name', 'recipeName') ?? '',
    style: readString(value, 'style', 'style_name', 'styleName'),
    batchSizeLiters: readNumber(
      value,
      'batch_size_liters',
      'batchSizeLiters',
      'batch_size',
      'batchSize',
    ),
  };
}

function toUnmatchedLine(value: Record<string, unknown>, index: number): UnmatchedLine {
  return {
    line: readNumber(value, 'line', 'line_number', 'lineNumber') ?? index + 1,
    reason: readString(value, 'reason', 'message', 'detail', 'error') ?? '',
    text: readString(value, 'text', 'raw', 'content'),
  };
}

/**
 * Maps the response body of the import endpoints onto the UI model.
 * Accepts both `snake_case` (OpenAPI style) and `camelCase` keys.
 */
export function toImportPreview(payload: unknown): ImportPreview {
  const source = isRecord(payload) ? payload : {};
  return {
    id: readString(source, 'id', 'import_id', 'importId') ?? '',
    format: toImportFormat(readString(source, 'format')),
    status: toImportStatus(readString(source, 'status')),
    sourceName: readString(source, 'source_name', 'sourceName', 'file_name', 'fileName'),
    recipes: readRecords(source, 'recipes', 'items').map(toImportRecipe),
    unmatchedLines: readRecords(source, 'unmatched_lines', 'unmatchedLines', 'unmatched').map(
      toUnmatchedLine,
    ),
  };
}

export function importsPath(workspaceId: string): string {
  return `${BASE_PATH}/${encodeURIComponent(workspaceId)}/imports`;
}

export function importPath(workspaceId: string, importId: string): string {
  return `${importsPath(workspaceId)}/${encodeURIComponent(importId)}`;
}

function toRequestBody(input: CreateImportInput): FormData | string {
  if (input.file) {
    const form = new FormData();
    form.append('format', input.format);
    form.append('file', input.file, input.sourceName ?? input.file.name);
    return form;
  }
  const payload: Record<string, unknown> = {
    format: input.format,
    content: input.content ?? '',
  };
  if (input.sourceName) {
    payload.source_name = input.sourceName;
  }
  return JSON.stringify(payload);
}

/** Creates an import (upload + server side parse) and returns its preview. */
export async function createImport(
  workspaceId: string,
  input: CreateImportInput,
  idempotencyKey: string,
): Promise<ImportPreview> {
  const body = toRequestBody(input);
  const headers: Record<string, string> = { 'Idempotency-Key': idempotencyKey };
  if (typeof body === 'string') {
    headers['Content-Type'] = 'application/json';
  }
  const payload: unknown = await apiFetch(importsPath(workspaceId), {
    method: 'POST',
    headers,
    body,
  });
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
  idempotencyKey: string,
): Promise<ImportPreview> {
  const payload: unknown = await apiFetch(`${importPath(workspaceId, importId)}/apply`, {
    method: 'POST',
    headers: { 'Idempotency-Key': idempotencyKey },
  });
  return toImportPreview(payload);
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
  if (isRecord(error)) {
    const message = readString(error, 'message', 'detail', 'error');
    if (message) {
      return message;
    }
  }
  return '';
}
