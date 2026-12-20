import type { ErrorInfo } from 'react';
import type { ErrorEvent, EventHint } from '@sentry/react';
import { sanitizeEvent } from './sanitizeEvent';
import { initializeSentry, type SentryEnvironment } from './sentryConfig';

/** The part of the Sentry SDK that the web app uses. */
export interface SentrySdk {
  init: (options: {
    dsn: string;
    release: string | undefined;
    environment: string | undefined;
    sendDefaultPii: false;
    beforeSend: (event: ErrorEvent, hint: EventHint) => ErrorEvent | null;
  }) => unknown;
  captureException: (
    error: unknown,
    context?: { contexts?: Record<string, Record<string, unknown>> },
  ) => unknown;
}

let sdk: SentrySdk | null = null;

/**
 * Starts Sentry (ADR-0010) only when `VITE_SENTRY_DSN` is set. Without a DSN it does nothing
 * and the SDK chunk does not load. Tracing and session replay stay off: the default
 * integrations of `init` include neither, and OpenTelemetry owns traces.
 */
export function startSentry(
  environment: SentryEnvironment,
  load: () => Promise<SentrySdk> = () => import('@sentry/react'),
): Promise<void> {
  let started: Promise<void> = Promise.resolve();
  initializeSentry<ErrorEvent, EventHint>(
    environment,
    (event) => sanitizeEvent(event),
    (options) => {
      started = load().then(
        (module) => {
          module.init(options);
          sdk = module;
        },
        () => {
          // The app works without telemetry when the SDK chunk does not load.
        },
      );
    },
  );
  return started;
}

/** Sends a render error of the root error boundary. Does nothing before Sentry starts. */
export function reportRenderError(error: Error, errorInfo: ErrorInfo): void {
  sdk?.captureException(error, {
    contexts: { react: { componentStack: errorInfo.componentStack ?? null } },
  });
}

/** Test helper: forgets the started SDK. */
export function resetSentryForTests(): void {
  sdk = null;
}
