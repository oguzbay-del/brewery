import { describe, expect, it, vi } from 'vitest';

import { initializeSentry } from './sentryConfig';

describe('initializeSentry', () => {
  it('does not initialize without a DSN', () => {
    const initialize = vi.fn();
    const beforeSend = vi.fn();

    initializeSentry(
      {
        VITE_APP_VERSION: '1.2.3',
        VITE_SENTRY_ENVIRONMENT: 'production',
      },
      beforeSend,
      initialize,
    );

    expect(initialize).not.toHaveBeenCalled();
  });

  it('does not initialize for a blank DSN', () => {
    const initialize = vi.fn();
    const beforeSend = vi.fn();

    initializeSentry(
      {
        VITE_SENTRY_DSN: '   ',
        VITE_APP_VERSION: '1.2.3',
        VITE_SENTRY_ENVIRONMENT: 'production',
      },
      beforeSend,
      initialize,
    );

    expect(initialize).not.toHaveBeenCalled();
  });

  it('initializes once with privacy-safe options', () => {
    const initialize = vi.fn();
    const beforeSend = vi.fn();
    const dsn = 'https://public@example.com/1';

    initializeSentry(
      {
        VITE_SENTRY_DSN: dsn,
        VITE_APP_VERSION: '1.2.3',
        VITE_SENTRY_ENVIRONMENT: 'production',
      },
      beforeSend,
      initialize,
    );

    expect(initialize).toHaveBeenCalledTimes(1);
    expect(initialize).toHaveBeenCalledWith({
      dsn,
      release: '1.2.3',
      environment: 'production',
      sendDefaultPii: false,
      beforeSend,
    });
  });

  it('forwards beforeSend unchanged', () => {
    const initialize = vi.fn();
    const beforeSend = vi.fn();

    initializeSentry(
      {
        VITE_SENTRY_DSN: 'https://public@example.com/1',
      },
      beforeSend,
      initialize,
    );

    expect(initialize).toHaveBeenCalledWith(expect.objectContaining({ beforeSend }));
  });
});
