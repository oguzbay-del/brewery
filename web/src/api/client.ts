import { ApiError, apiErrorFromResponse, moduleErrorKind, type ModuleErrorKind } from './errors';

type ModuleErrorListener = (kind: ModuleErrorKind) => void;
const moduleErrorListeners = new Set<ModuleErrorListener>();

/** Calls `listener` when a request fails with 403 `module_disabled` or `module_read_only`. */
export function onModuleError(listener: ModuleErrorListener): () => void {
  moduleErrorListeners.add(listener);
  return () => {
    moduleErrorListeners.delete(listener);
  };
}

/** Window event that the client dispatches when a request outside `/v1/auth/` gets 401. */
export const UNAUTHORIZED_EVENT = 'gristora:unauthorized';

export interface UnauthorizedDetail {
  /** Request path without the API base URL, for example `/v1/me`. */
  path: string;
  error: ApiError;
}

/** Calls `listener` once for each 401 response outside `/v1/auth/`. Returns the unsubscribe function. */
export function onUnauthorized(listener: (detail: UnauthorizedDetail) => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const handler = (event: Event) => {
    listener((event as CustomEvent<UnauthorizedDetail>).detail);
  };
  window.addEventListener(UNAUTHORIZED_EVENT, handler);
  return () => {
    window.removeEventListener(UNAUTHORIZED_EVENT, handler);
  };
}

export type ApiContentType =
  'application/json' | 'application/merge-patch+json' | 'application/octet-stream';

export interface ApiRequestOptions extends Omit<RequestInit, 'body' | 'headers' | 'method'> {
  method?: string;
  /** Sent as JSON text. */
  body?: unknown;
  /** Sent without change (for example a file upload). Use it in place of `body`. */
  rawBody?: BodyInit;
  /** `Content-Type` of the request body. The default is `application/json`. */
  contentType?: ApiContentType;
  headers?: HeadersInit;
  ifMatch?: string;
  idempotencyKey?: string;
}

/** API base URL from `VITE_API_BASE_URL`, without a trailing slash. Empty for the same origin. */
function apiBaseUrl(): string {
  return (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
}

/** Full URL of an API path (for example for a download link). Absolute URLs stay the same. */
export function apiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${apiBaseUrl()}${path.startsWith('/') ? path : `/${path}`}`;
}

function pathOf(path: string): string {
  if (!/^https?:\/\//i.test(path)) return path.startsWith('/') ? path : `/${path}`;
  const url = new URL(path);
  return `${url.pathname}${url.search}`;
}

function isAuthPath(path: string): boolean {
  return pathOf(path).startsWith('/v1/auth/');
}

/** Random version 4 UUID (for request IDs and idempotency keys). */
export function newUuid(): string {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  if (cryptoApi?.getRandomValues) {
    const bytes = cryptoApi.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    return [
      hex.slice(0, 8),
      hex.slice(8, 12),
      hex.slice(12, 16),
      hex.slice(16, 20),
      hex.slice(20),
    ].join('-');
  }
  throw new Error('Secure UUID generation is unavailable');
}

function notifyUnauthorized(path: string, error: ApiError): void {
  if (typeof window === 'undefined' || isAuthPath(path)) return;
  window.dispatchEvent(
    new CustomEvent<UnauthorizedDetail>(UNAUTHORIZED_EVENT, {
      detail: { path: pathOf(path), error },
    }),
  );
}

async function send(path: string, options: ApiRequestOptions, accept: string): Promise<Response> {
  const {
    method,
    body,
    rawBody,
    contentType,
    headers: suppliedHeaders,
    ifMatch,
    idempotencyKey,
    ...rest
  } = options;
  const payload = rawBody ?? (body === undefined ? undefined : JSON.stringify(body));
  const headers = new Headers(suppliedHeaders);
  headers.set('Accept', accept);
  headers.set('X-Request-ID', newUuid());
  if (payload !== undefined) headers.set('Content-Type', contentType ?? 'application/json');
  if (ifMatch !== undefined) headers.set('If-Match', ifMatch);
  if (idempotencyKey !== undefined) headers.set('Idempotency-Key', idempotencyKey);

  const response = await fetch(apiUrl(path), {
    ...rest,
    method: method ?? (payload === undefined ? 'GET' : 'POST'),
    credentials: 'include',
    headers,
    body: payload,
  });
  if (!response.ok) {
    const error = await apiErrorFromResponse(response);
    const kind = moduleErrorKind(error);
    if (kind) moduleErrorListeners.forEach((listener) => listener(kind));
    if (error.status === 401) notifyUnauthorized(path, error);
    throw error;
  }
  return response;
}

/** Sends a JSON API request and returns its decoded response. */
export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const response = await send(path, options, 'application/json');
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

/**
 * Sends a JSON API request and returns the response itself, for callers that read headers
 * (for example `ETag`). Errors are handled as in `apiFetch`.
 */
export function apiFetchResponse(path: string, options: ApiRequestOptions = {}): Promise<Response> {
  return send(path, options, 'application/json');
}

/** Sends an API request that answers with a file (for example a PDF) and returns the file. */
export async function apiFetchBlob(
  path: string,
  options: ApiRequestOptions = {},
  accept = 'application/pdf',
): Promise<Blob> {
  return (await send(path, options, accept)).blob();
}
