import { Component, type ErrorInfo, type ReactNode } from 'react';

export interface RootErrorBoundaryProps {
  /** Localized fallback rendered when a descendant throws while rendering. */
  fallback: ReactNode;
  /** Optional telemetry hook reserved for the later SDK integration. */
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  children: ReactNode;
}

interface RootErrorBoundaryState {
  hasError: boolean;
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
 * Known React limitation: error boundaries only catch errors thrown while
 * rendering, in lifecycle methods or in constructors of descendants. Errors
 * thrown from event handlers, promises or other async callbacks are not
 * caught and must be handled at their call sites.
 */
export class RootErrorBoundary extends Component<RootErrorBoundaryProps, RootErrorBoundaryState> {
  static getDerivedStateFromError(): RootErrorBoundaryState {
    return { hasError: true };
  }

  constructor(props: RootErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.props.onError?.(error, errorInfo);
  }

  override render(): ReactNode {
    if (this.state.hasError) {
      return <div role="alert">{this.props.fallback}</div>;
    }

    return this.props.children;
  }
}

export default RootErrorBoundary;
