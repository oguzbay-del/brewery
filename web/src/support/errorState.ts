import { ApiError } from '../api/errors';
import { translate, type Locale } from './catalog';

export interface SupportErrorCopy {
  title: string;
  description: string;
  retryable: boolean;
}

function statusOf(error: unknown): number | null {
  if (error instanceof ApiError) return error.status;
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const status = (error as { status: unknown }).status;
    if (typeof status === 'number') return status;
  }
  return null;
}

function hasCode(error: unknown, code: string): boolean {
  if (error instanceof ApiError) {
    if (error.code === code) return true;
    return error.errors.some((issue) => issue.code === code);
  }
  if (typeof error === 'object' && error !== null) {
    const value = error as { code?: unknown; errors?: Array<{ code?: unknown }> };
    if (value.code === code) return true;
    return Array.isArray(value.errors) && value.errors.some((issue) => issue.code === code);
  }
  return false;
}

function copy(
  locale: Locale,
  title: string,
  description: string,
  retryable: boolean,
): SupportErrorCopy {
  return {
    title: translate(locale, title as 'error.generic.title'),
    description: translate(locale, description as 'error.generic.description'),
    retryable,
  };
}

/** A 401, 403 or 503 answer gets its own clear state; the grant problem is named. */
export function describeSupportError(error: unknown, locale: Locale): SupportErrorCopy {
  if (hasCode(error, 'support_grant_required')) {
    return {
      title: translate(locale, 'error.grantRequired.title'),
      description: translate(locale, 'error.grantRequired.description'),
      retryable: false,
    };
  }
  switch (statusOf(error)) {
    case 401:
      return copy(
        locale,
        'error.unauthenticated.title',
        'error.unauthenticated.description',
        false,
      );
    case 403:
      return copy(locale, 'error.forbidden.title', 'error.forbidden.description', false);
    case 404:
      return copy(locale, 'error.notFound.title', 'error.notFound.description', false);
    case 422:
      return copy(locale, 'error.validation.title', 'error.validation.description', false);
    case 503:
      return copy(locale, 'error.unavailable.title', 'error.unavailable.description', true);
    default:
      return copy(locale, 'error.generic.title', 'error.generic.description', true);
  }
}
