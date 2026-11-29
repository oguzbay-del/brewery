import { describe, expect, it, vi } from 'vitest';

import { initializeSentry } from './sentryConfig';
import type { SentryBeforeSendHook } from './sentryConfig';

type TestEvent = {
  event_id: string;
  message: string;
};

type TestHint = {
  event_id: string;
};

const droppedEventID = 'drop-me';

const typedBeforeSend: SentryBeforeSendHook<TestEvent, TestHint> = (event, hint) => {
  if (hint.event_id === droppedEventID) {
    return null;
  }

  return { event_id: event.event_id, message: `redacted:${event.message}` };
};

describe('initializeSentry', () => {
  it('does not initialize without a DSN', () => {
    const initialize = vi.fn();

    initializeSentry(
      {
        VITE_APP_VERSION: '1.2.3',
        VITE_SENTRY_ENVIRONMENT: 'production',
      },
      typedBeforeSend,
      initialize,
    );

    expect(initialize).not.toHaveBeenCalled();
  });

  it('does not initialize for a blank DSN', () => {
    const initialize = vi.fn();

    initializeSentry(
      {
        VITE_SENTRY_DSN: '   ',
        VITE_APP_VERSION: '1.2.3',
        VITE_SENTRY_ENVIRONMENT: 'production',
      },
      typedBeforeSend,
      initialize,
    );

    expect(initialize).not.toHaveBeenCalled();
  });

  it('initializes once with privacy-safe options', () => {
    const initialize = vi.fn();
    const dsn = 'https://public@example.com/1';

    initializeSentry(
      {
        VITE_SENTRY_DSN: dsn,
        VITE_APP_VERSION: '1.2.3',
        VITE_SENTRY_ENVIRONMENT: 'production',
      },
      typedBeforeSend,
      initialize,
    );

    expect(initialize).toHaveBeenCalledTimes(1);
    expect(initialize).toHaveBeenCalledWith({
      dsn,
      release: '1.2.3',
      environment: 'production',
      sendDefaultPii: false,
      beforeSend: typedBeforeSend,
    });
  });

  it('forwards the supplied hook unchanged', () => {
    const initialize = vi.fn();

    initializeSentry(
      { VITE_SENTRY_DSN: 'https://public@example.com/1' },
      typedBeforeSend,
      initialize,
    );

    const firstCall = initialize.mock.calls[0];

    expect(firstCall?.[0].beforeSend).toBe(typedBeforeSend);
  });

  it('keeps the event-or-null contract of the typed hook', () => {
    const event: TestEvent = { event_id: 'e1', message: 'x' };

    expect(typedBeforeSend(event, { event_id: droppedEventID })).toBeNull();
    expect(typedBeforeSend(event, { event_id: 'keep' })).toEqual({
      event_id: 'e1',
      message: 'redacted:x',
    });
  });
});
