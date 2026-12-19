import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ErrorEvent } from '@sentry/react';
import { reportRenderError, resetSentryForTests, startSentry, type SentrySdk } from './sentry';

function fakeSdk() {
  return {
    init: vi.fn<SentrySdk['init']>(),
    captureException: vi.fn<SentrySdk['captureException']>(),
  };
}

afterEach(() => resetSentryForTests());

describe('startSentry', () => {
  it('does not load or start the SDK without a DSN', async () => {
    const sdk = fakeSdk();
    const load = vi.fn(() => Promise.resolve(sdk));
    await startSentry({}, load);
    await startSentry({ VITE_SENTRY_DSN: '   ' }, load);
    expect(load).not.toHaveBeenCalled();
    reportRenderError(new Error('x'), { componentStack: '' });
    expect(sdk.captureException).not.toHaveBeenCalled();
  });

  it('starts the SDK with the DSN, release and environment and no personal data', async () => {
    const sdk = fakeSdk();
    await startSentry(
      {
        VITE_SENTRY_DSN: 'https://key@o1.ingest.us.sentry.io/1',
        VITE_APP_VERSION: '1.2.3',
        VITE_SENTRY_ENVIRONMENT: 'staging',
      },
      () => Promise.resolve(sdk),
    );
    expect(sdk.init).toHaveBeenCalledTimes(1);
    const options = sdk.init.mock.calls[0]![0];
    expect(options).toMatchObject({
      dsn: 'https://key@o1.ingest.us.sentry.io/1',
      release: '1.2.3',
      environment: 'staging',
      sendDefaultPii: false,
    });
    const event = {
      type: undefined,
      user: { id: 'u-1', email: 'a@example.com' },
      request: { url: 'https://app.example/x?token=secret', cookies: { s: '1' } },
    } as unknown as ErrorEvent;
    const sent = options.beforeSend(event, {});
    expect(sent).not.toHaveProperty('user');
    expect(sent?.request).toEqual({ url: 'https://app.example/x' });
  });

  it('forwards a render error of the root boundary after start', async () => {
    const sdk = fakeSdk();
    await startSentry({ VITE_SENTRY_DSN: 'https://key@o1.ingest.us.sentry.io/1' }, () =>
      Promise.resolve(sdk),
    );
    const error = new Error('render failed');
    reportRenderError(error, { componentStack: '\n    at Screen' });
    expect(sdk.captureException).toHaveBeenCalledWith(error, {
      contexts: { react: { componentStack: '\n    at Screen' } },
    });
  });

  it('keeps the app working when the SDK chunk does not load', async () => {
    await expect(
      startSentry({ VITE_SENTRY_DSN: 'https://key@o1.ingest.us.sentry.io/1' }, () =>
        Promise.reject(new Error('offline')),
      ),
    ).resolves.toBeUndefined();
    expect(() => reportRenderError(new Error('x'), { componentStack: '' })).not.toThrow();
  });
});
