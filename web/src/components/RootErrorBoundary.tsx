import { Component, type ErrorInfo, type ReactNode } from 'react';
import { resolveLocale, translate, type TextKey } from '../i18n/catalog';
import { useText } from '../i18n/useText';
import { Button } from '../kit/Button/Button';

export interface RootErrorBoundaryProps {
  /** Localized fallback rendered when a descendant throws while rendering. */
  fallback: ReactNode;
  /** Optional telemetry hook reserved for the later SDK integration. */
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  children: ReactNode;
}

interface RootErrorBoundaryState {
  hasError: boolean;
  /** A mapped API status when the thrown error carries one. */
  apiStatus: number | null;
}

const RETRY_KEY: TextKey = 'ui.errors.retry';

function isMappedApiErrorStatus(status: number): boolean {
  return status === 403 || status === 409 || status === 412 || status === 429 || status >= 500;
}

function apiErrorTextKey(status: number): TextKey {
  if (status >= 500) return 'ui.errors.server';
  switch (status) {
    case 403:
      return 'ui.errors.forbidden';
    case 409:
      return 'ui.errors.conflict';
    case 412:
      return 'ui.errors.precondition_failed';
    case 429:
      return 'ui.errors.rate_limited';
    default:
      return 'ui.errors.unexpected';
  }
}

function readApiErrorStatus(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const status = (error as { status?: unknown }).status;
  return typeof status === 'number' ? status : null;
}

export interface ApiErrorStateProps {
  /** HTTP status of the failed request. Raw response text is never rendered. */
  status: number;
  /** Optional retry handler; adds a localized retry button when provided. */
  onRetry?: () => void;
}

/**
 * Localized visible state for a failed feature request.
 *
 * The component renders catalog text only. Do not pass a server message or an
 * exception string to it.
 */
export function ApiErrorState({ status, onRetry }: ApiErrorStateProps) {
  const message = useText(apiErrorTextKey(status));
  const retry = useText(RETRY_KEY);

  return (
    <div role="alert">
      <p>{message}</p>
      {onRetry && (
        <Button variant="secondary" type="button" onClick={onRetry}>
          {retry}
        </Button>
      )}
    </div>
  );
}

/**
 * Root-level React error boundary for the web app shell.
 *
 * The component is intentionally decoupled from any telemetry SDK: callers
 * supply a localized `fallback` node and, optionally, an `onError` handler so
 * the eventual wrapper can forward failures to Sentry (or anything else).
 *
 * The fallback is rendered inside a single `role="alert"` live region, so it
 * should not contain another alert or `aria-live` region. Never render raw
 * error messages, stack traces, secrets or user data here.
 *
 * A thrown error that carries a mapped API status (403, 409, 412, 429 or 5xx)
 * renders the localized feature error state instead of the fallback. The raw
 * exception message is not shown.
 *
 * Known React limitation: error boundaries only catch errors thrown while
 * rendering, in lifecycle methods or in constructors of descendants. Errors
 * thrown from event handlers, promises or other async callbacks are not
 * caught and must be handled at their call sites.
 */
export class RootErrorBoundary extends Component<RootErrorBoundaryProps, RootErrorBoundaryState> {
  static getDerivedStateFromError(error: unknown): RootErrorBoundaryState {
    const status = readApiErrorStatus(error);
    return {
      hasError: true,
      apiStatus: status !== null && isMappedApiErrorStatus(status) ? status : null,
    };
  }

  constructor(props: RootErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, apiStatus: null };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.props.onError?.(error, errorInfo);
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      if (this.state.apiStatus !== null) {
        return (
          <div role="alert">
            <p>{translate(apiErrorTextKey(this.state.apiStatus), resolveLocale())}</p>
          </div>
        );
      }

      return <div role="alert">{this.props.fallback}</div>;
    }

    return this.props.children;
  }
}

export default RootErrorBoundary;
