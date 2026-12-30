import { ApiError } from '../api/errors';
import { translate, type Locale } from './catalog';

export interface SupportErrorCopy {
  readonly title: string;
  readonly description: string;
  readonly retryable: boolean;
}

export function describeSupportError(error: unknown, locale: Locale): SupportErrorCopy {
  if (error instanceof ApiError) {
    if (error.status === 401) {
      return {
        title: translate(locale, 'error.unauthorized.title'),
        description: translate(locale, 'error.unauthorized.description'),
        retryable: false,
      };
    }
    if (error.status === 403) {
      return {
        title: translate(locale, 'error.forbidden.title'),
        description: translate(locale, 'error.forbidden.description'),
        retryable: false,
      };
    }
    if (error.status === 503) {
      return {
        title: translate(locale, 'error.unavailable.title'),
        description: translate(locale, 'error.unavailable.description'),
        retryable: true,
      };
    }
    return {
      title: translate(locale, 'error.generic.title'),
      description: translate(locale, 'error.generic.description', {
        status: error.status,
        code: error.code,
        requestId: error.requestId ?? translate(locale, 'common.notAvailable'),
      }),
      retryable: true,
    };
  }
  return {
    title: translate(locale, 'error.network.title'),
    description: translate(locale, 'error.network.description'),
    retryable: true,
  };
}
