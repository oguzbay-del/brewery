export type SentryBeforeSendHook = (event: unknown, hint?: unknown) => unknown;

export type SentryEnvironment = {
  VITE_SENTRY_DSN?: string;
  VITE_APP_VERSION?: string;
  VITE_SENTRY_ENVIRONMENT?: string;
};

export type SentryInitializationOptions = {
  dsn: string;
  release: string | undefined;
  environment: string | undefined;
  sendDefaultPii: false;
  beforeSend: SentryBeforeSendHook;
};

export type SentryInitializer = (options: SentryInitializationOptions) => void;

export function initializeSentry(
  environment: SentryEnvironment,
  beforeSend: SentryBeforeSendHook,
  initialize: SentryInitializer,
): void {
  const dsn = environment.VITE_SENTRY_DSN?.trim();

  if (!dsn) {
    return;
  }

  initialize({
    dsn,
    release: environment.VITE_APP_VERSION,
    environment: environment.VITE_SENTRY_ENVIRONMENT,
    sendDefaultPii: false,
    beforeSend,
  });
}
