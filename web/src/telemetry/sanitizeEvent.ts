/**
 * Privacy sanitizer for Sentry-style events.
 *
 * Removed from the returned copy:
 * - `user` (all user identity fields)
 * - `request.cookies`, `request.headers`, `request.query_string`,
 *   `request.queryString`, `request.body`, `request.data`, `request.fragment`
 * - credentials, query strings and fragments from `request.url`;
 *   malformed or unsupported request URLs are dropped entirely
 * - request-like security fields from breadcrumb data and from the breadcrumb
 *   level
 * - credentials, queries and fragments from breadcrumb HTTP/navigation URL
 *   fields (`url`, `from`, `to`, `link`, `href`) at both the breadcrumb data
 *   and breadcrumb level
 *
 * Preserved: `event_id`, `timestamp`, `platform`, `level`, `message`,
 * `exception`, stack traces, `tags`, `extra`, `contexts`, `transaction`,
 * `release`, `environment`, `fingerprint` and other non-sensitive metadata.
 *
 * This helper does not anonymize arbitrary free-form text in `message`,
 * exception values, stack frames, tags, extra or contexts. Review those fields
 * at Sentry SDK integration time.
 *
 * The generic return type intentionally matches the input type so the helper
 * can be plugged into a Sentry `beforeSend` adapter without importing the SDK.
 * Sensitive fields are removed at runtime.
 */

export interface SentryEventLike {
  readonly user?: unknown;
  readonly request?: unknown;
  readonly breadcrumbs?: unknown;
  readonly event_id?: unknown;
  readonly timestamp?: unknown;
  readonly platform?: unknown;
  readonly level?: unknown;
  readonly message?: unknown;
  readonly exception?: unknown;
  readonly tags?: unknown;
  readonly extra?: unknown;
  readonly contexts?: unknown;
  readonly transaction?: unknown;
  readonly release?: unknown;
  readonly environment?: unknown;
  readonly fingerprint?: unknown;
  readonly sdk?: unknown;
  readonly server_name?: unknown;
  readonly modules?: unknown;
  readonly type?: unknown;
}

export interface SanitizedBreadcrumbsContainer {
  readonly [key: string]: unknown;
  readonly values: ReadonlyArray<Record<string, unknown>>;
}

export type SanitizedBreadcrumbs =
  ReadonlyArray<Record<string, unknown>> | SanitizedBreadcrumbsContainer;

const REQUEST_SENSITIVE_FIELDS = [
  'url',
  'cookies',
  'headers',
  'query_string',
  'queryString',
  'body',
  'data',
  'fragment',
] as const;

const BREADCRUMB_DATA_SENSITIVE_FIELDS = [
  'url',
  'from',
  'to',
  'link',
  'href',
  'cookies',
  'headers',
  'query_string',
  'queryString',
  'body',
  'request',
  'fragment',
] as const;

const BREADCRUMB_URL_FIELDS = ['url', 'from', 'to', 'link', 'href'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Returns a URL with credentials, query string and fragment removed.
 *
 * Only HTTP(S), protocol-relative and relative values are supported. Anything
 * else, including malformed URLs, returns `undefined` so callers can drop the
 * field rather than preserve raw input.
 */
function sanitizeUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') {
    return undefined;
  }

  const input = value.trim();

  if (input.length === 0) {
    return undefined;
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(input);
  const isProtocolRelative = !hasScheme && input.startsWith('//');

  try {
    if (hasScheme) {
      const parsed = new URL(input);

      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return undefined;
      }

      parsed.username = '';
      parsed.password = '';
      parsed.search = '';
      parsed.hash = '';

      return parsed.toString();
    }

    if (isProtocolRelative) {
      const parsed = new URL(input, 'https://redacted.invalid');
      parsed.username = '';
      parsed.password = '';
      parsed.search = '';
      parsed.hash = '';

      return `//${parsed.host}${parsed.pathname}`;
    }

    const parsed = new URL(input, 'https://redacted.invalid/');
    parsed.username = '';
    parsed.password = '';
    parsed.search = '';
    parsed.hash = '';

    if (input.startsWith('/')) {
      return parsed.pathname;
    }

    return parsed.pathname === '/' ? '/' : parsed.pathname.replace(/^\//, '');
  } catch {
    return undefined;
  }
}

function sanitizeRequest(request: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = { ...request };

  for (const field of REQUEST_SENSITIVE_FIELDS) {
    Reflect.deleteProperty(sanitized, field);
  }

  const safeUrl = sanitizeUrl(request.url);

  if (safeUrl !== undefined) {
    Reflect.set(sanitized, 'url', safeUrl);
  }

  return sanitized;
}

function sanitizeBreadcrumbData(data: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = { ...data };

  for (const field of BREADCRUMB_DATA_SENSITIVE_FIELDS) {
    Reflect.deleteProperty(sanitized, field);
  }

  for (const field of BREADCRUMB_URL_FIELDS) {
    const safeUrl = sanitizeUrl(data[field]);

    if (safeUrl !== undefined) {
      Reflect.set(sanitized, field, safeUrl);
    }
  }

  if (isRecord(data.request)) {
    Reflect.set(sanitized, 'request', sanitizeRequest(data.request));
  }

  return sanitized;
}

function sanitizeBreadcrumb(breadcrumb: Record<string, unknown>): Record<string, unknown> {
  const sanitized: Record<string, unknown> = { ...breadcrumb };

  for (const field of BREADCRUMB_DATA_SENSITIVE_FIELDS) {
    Reflect.deleteProperty(sanitized, field);
  }

  if (isRecord(breadcrumb.data)) {
    Reflect.set(sanitized, 'data', sanitizeBreadcrumbData(breadcrumb.data));
  } else {
    Reflect.deleteProperty(sanitized, 'data');
  }

  for (const field of BREADCRUMB_URL_FIELDS) {
    const safeUrl = sanitizeUrl(breadcrumb[field]);

    if (safeUrl !== undefined) {
      Reflect.set(sanitized, field, safeUrl);
    }
  }

  return sanitized;
}

function sanitizeBreadcrumbs(value: unknown): SanitizedBreadcrumbs | undefined {
  if (Array.isArray(value)) {
    return value.filter(isRecord).map((breadcrumb) => sanitizeBreadcrumb(breadcrumb));
  }

  if (isRecord(value)) {
    const values = value.values;

    if (Array.isArray(values)) {
      return {
        ...value,
        values: values.filter(isRecord).map((breadcrumb) => sanitizeBreadcrumb(breadcrumb)),
      };
    }
  }

  return undefined;
}

/**
 * Returns a privacy-sanitized copy of a Sentry-style event.
 *
 * The input is never mutated. If `request` or `breadcrumbs` is absent or
 * malformed, it is omitted from the returned event. Malformed URL fields inside
 * an otherwise valid request or breadcrumb are omitted too.
 */
export function sanitizeEvent<T extends SentryEventLike>(event: T): T {
  const sanitized: T = { ...event };

  Reflect.deleteProperty(sanitized, 'user');

  if (isRecord(event.request)) {
    Reflect.set(sanitized, 'request', sanitizeRequest(event.request));
  } else {
    Reflect.deleteProperty(sanitized, 'request');
  }

  const breadcrumbs = sanitizeBreadcrumbs(event.breadcrumbs);

  if (breadcrumbs === undefined) {
    Reflect.deleteProperty(sanitized, 'breadcrumbs');
  } else {
    Reflect.set(sanitized, 'breadcrumbs', breadcrumbs);
  }

  return sanitized;
}
