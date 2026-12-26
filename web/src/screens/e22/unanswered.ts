import { ApiError } from '../../api/errors';

/** True when the server can have stored the record: the same idempotency key must go out again. */
export function unanswered(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  if (error.status >= 500 || error.status === 429 || error.status === 408) return true;
  return String(error.code) === 'idempotency_in_progress';
}
