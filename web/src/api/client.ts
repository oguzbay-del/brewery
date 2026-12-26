import { ApiError, apiErrorFromResponse, moduleErrorKind, type ModuleErrorKind } from './errors';

type ModuleErrorListener = (kind: ModuleErrorKind) => void;
const moduleErrorListeners = new Set<ModuleErrorListener>();

/** Calls `listener` when a request fails with 403 `module_disabled` or `entitlement_required`. */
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

/** Header that carries the CSRF token of a cookie session (ADR-0009 rule 3.5). */
export const CSRF_HEADER = 'X-CSRF-Token';

let csrfToken: string | null = null;
/** User that this page shows. A 401 keeps it; a sign-in in this tab changes it. */
let pageUserId: string | null = null;
/** True after the session cookie changed to another user. All writes stop until a page load. */
let userChanged = false;
let csrfLoad: Promise<string | null> | null = null;

/** Sets the CSRF token of the current web session (`null` clears it). */
export function setCsrfToken(token: string | null): void {
  csrfToken = token;
  if (token === null) {
    pageUserId = null;
    userChanged = false;
  }
}

/**
 * Reads `session.csrf_token` and `user.id` of a `SessionInfo` or `LoginResponse` answer.
 * `signIn` is true for a sign-in in this tab, which is the only way to change the user.
 */
function keepSession(body: unknown, signIn: boolean): void {
  if (typeof body !== 'object' || body === null) return;
  const { session, user } = body as {
    session?: { csrf_token?: unknown };
    user?: { id?: unknown };
  };
  const token = session?.csrf_token;
  if (typeof token !== 'string' || token === '') return;
  const userId = typeof user?.id === 'string' ? user.id : null;
  if (signIn) userChanged = false;
  else if (userChanged || (pageUserId !== null && userId !== null && userId !== pageUserId)) {
    // Another tab signed in. Do not keep the token of that user.
    userChanged = true;
    csrfToken = null;
    return;
  }
  csrfToken = token;
  pageUserId = userId ?? pageUserId;
}

function isUnsafe(method: string): boolean {
  return !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
}

/** Sign-in endpoints run before a session exists, so they need no CSRF token. */
function needsCsrf(path: string): boolean {
  return !pathOf(path).startsWith('/v1/auth/');
}

/** The CSRF token, read once from `GET /v1/me/session` when not known yet. */
function loadCsrfToken(): Promise<string | null> {
  if (csrfToken !== null) return Promise.resolve(csrfToken);
  csrfLoad ??= fetch(apiUrl('/v1/me/session'), {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  })
    .then(async (response) => (response.ok ? ((await response.json()) as unknown) : null))
    .then((body) => {
      keepSession(body, false);
      return csrfToken;
    })
    .catch(() => null)
    .finally(() => {
      csrfLoad = null;
    });
  return csrfLoad;
}

function isCsrfRejection(error: ApiError): boolean {
  // The server writes the header name in lower case.
  const header = CSRF_HEADER.toLowerCase();
  return error.status === 403 && error.errors.some((issue) => issue.field.toLowerCase() === header);
}

/** Keeps the CSRF token from a sign-in answer or from the current session. */
function rememberCsrf(path: string, body: unknown): void {
  const p = pathOf(path);
  if (p.startsWith('/v1/auth/')) keepSession(body, true);
  else if (p === '/v1/me/session') keepSession(body, false);
}

/** The refusal of a write after the user changed. The request is not sent. */
function userChangedError(): ApiError {
  return new ApiError(403, {
    type: '/errors/forbidden',
    title: 'Forbidden',
    status: 403,
    code: 'forbidden',
    request_id: newUuid(),
  });
}

async function send(path: string, options: ApiRequestOptions, accept: string): Promise<Response> {
  return sendOnce(path, options, accept, true);
}

async function sendOnce(
  path: string,
  options: ApiRequestOptions,
  accept: string,
  retryCsrf: boolean,
): Promise<Response> {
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
  const resolvedMethod = method ?? (payload === undefined ? 'GET' : 'POST');
  if (userChanged && isUnsafe(resolvedMethod) && needsCsrf(path)) throw userChangedError();
  // The token comes from the sign-in answer or from `GET /v1/me/session`, which the shell
  // reads at start. Bearer sessions need none.
  // The repeat replaces a token that the caller set, because the server refused it.
  if (isUnsafe(resolvedMethod) && needsCsrf(path) && (!retryCsrf || !headers.has(CSRF_HEADER))) {
    const token = retryCsrf ? csrfToken : await loadCsrfToken();
    if (token !== null) headers.set(CSRF_HEADER, token);
  }

  const response = await fetch(apiUrl(path), {
    ...rest,
    method: resolvedMethod,
    credentials: 'include',
    headers,
    body: payload,
  });
  if (!response.ok) {
    const error = await apiErrorFromResponse(response);
    const kind = moduleErrorKind(error);
    if (kind) moduleErrorListeners.forEach((listener) => listener(kind));
    if (error.status === 401) {
      csrfToken = null;
      notifyUnauthorized(path, error);
    }
    // A stale token (for example after a new sign-in) is read again once; the server did not
    // run the request when it refused the token.
    if (retryCsrf && isCsrfRejection(error)) {
      csrfToken = null;
      await loadCsrfToken();
      // Another tab can sign in as a different user. Do not send this write for that user.
      if (!userChanged) return sendOnce(path, options, accept, false);
    }
    throw error;
  }
  return response;
}

/** Sends a JSON API request and returns its decoded response. */
export async function apiFetch<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const response = await send(path, options, 'application/json');
  if (response.status === 204) return undefined as T;
  const data = (await response.json()) as T;
  rememberCsrf(path, data);
  return data;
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
