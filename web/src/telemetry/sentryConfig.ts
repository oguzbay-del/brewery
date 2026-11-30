export type SentryEnvironment = {
  VITE_SENTRY_DSN?: string;
  VITE_APP_VERSION?: string;
  VITE_SENTRY_ENVIRONMENT?: string;
};

export type SentryBeforeSendHook<Event, Hint> = (event: Event, hint: Hint) => Event | null;

export type SentryInitializationOptions<Event, Hint> = {
  dsn: string;
  release: string | undefined;
  environment: string | undefined;
  sendDefaultPii: false;
  beforeSend: SentryBeforeSendHook<Event, Hint>;
};

export type SentryInitializer<Event, Hint> = (
  options: SentryInitializationOptions<Event, Hint>,
) => void;

export function initializeSentry<Event, Hint>(
  environment: SentryEnvironment,
  beforeSend: SentryBeforeSendHook<Event, Hint>,
  initialize: SentryInitializer<Event, Hint>,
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
