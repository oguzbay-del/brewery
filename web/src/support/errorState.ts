import { ApiError, isForbidden } from '../api/errors';
import { translate, type Locale } from './catalog';

export interface SupportErrorCopy {
  title: string;
  description: string;
  retryable: boolean;
  status: number | null;
}

const NON_RETRYABLE = new Set([401, 403, 404, 503]);

/**
 * Turns any error thrown by the support API into copy and whether a retry can help.
 * A 401, 403 or 503 answer is a clear state of its own, not a generic failure.
 */
export function describeSupportError(error: unknown, locale: Locale): SupportErrorCopy {
  const status = error instanceof ApiError ? error.status : isForbidden(error) ? 403 : null;
  if (status === 401) {
    return {
      title: translate(locale, 'error.unauthorized.title'),
      description: translate(locale, 'error.unauthorized.description'),
      retryable: false,
      status,
    };
  }
  if (status === 403) {
    return {
      title: translate(locale, 'error.forbidden.title'),
      description: translate(locale, 'error.forbidden.description'),
      retryable: false,
      status,
    };
  }
  if (status === 503) {
    return {
      title: translate(locale, 'error.unavailable.title'),
      description: translate(locale, 'error.unavailable.description'),
      retryable: false,
      status,
    };
  }
  if (status === 404) {
    return {
      title: translate(locale, 'error.not_found.title'),
      description: translate(locale, 'error.not_found.description'),
      retryable: false,
      status,
    };
  }
  return {
    title: translate(locale, 'error.generic.title'),
    description: translate(locale, 'error.generic.description'),
    retryable: status === null || !NON_RETRYABLE.has(status),
    status,
  };
}
