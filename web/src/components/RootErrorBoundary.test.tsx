import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { translate } from '../i18n/catalog';
import { ApiErrorState, RootErrorBoundary } from './RootErrorBoundary';

const SECRET_ERROR_MESSAGE = 'boom-secret-token';
const thrownError = new Error(SECRET_ERROR_MESSAGE);
const fallbackNode = <p>localized fallback</p>;

function ThrowingChild(): ReactNode {
  throw thrownError;
}

function ThrowingStatus({ status }: { status: number }): ReactNode {
  const error = new Error(SECRET_ERROR_MESSAGE);
  Object.assign(error, { status });
  throw error;
}

function expectedErrorKey(status: number): string {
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

/**
 * React 19 reports caught render errors through `console.error` (default
 * `onCaughtError`). Tests that render a failing child trigger that log on
 * purpose, so silence it locally and restore the spy afterwards.
 */
function silenceExpectedReactErrorLogs(): void {
  vi.spyOn(console, 'error').mockImplementation(() => {});
}

beforeEach(() => {
  localStorage.setItem('demleme.locale', 'en');
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('RootErrorBoundary', () => {
  it('renders children while no descendant throws', () => {
    render(
      <RootErrorBoundary fallback={fallbackNode}>
        <p>healthy content</p>
      </RootErrorBoundary>,
    );

    expect(screen.queryByText('healthy content')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('renders the fallback in an alert region on render errors', () => {
    silenceExpectedReactErrorLogs();

    render(
      <RootErrorBoundary fallback={fallbackNode}>
        <ThrowingChild />
      </RootErrorBoundary>,
    );

    expect(screen.queryByRole('alert')).not.toBeNull();
    expect(screen.queryByText('localized fallback')).not.toBeNull();
  });

  it('does not expose raw exception text in the UI', () => {
    silenceExpectedReactErrorLogs();

    render(
      <RootErrorBoundary fallback={fallbackNode}>
        <ThrowingChild />
      </RootErrorBoundary>,
    );

    const bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toContain(SECRET_ERROR_MESSAGE);
    expect(screen.queryByText(SECRET_ERROR_MESSAGE)).toBeNull();
  });

  it('renders a mapped feature error state for an API status', () => {
    silenceExpectedReactErrorLogs();

    render(
      <RootErrorBoundary fallback={fallbackNode}>
        <ThrowingStatus status={429} />
      </RootErrorBoundary>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent(translate(expectedErrorKey(429), 'en'));
    expect(document.body.textContent ?? '').not.toContain(SECRET_ERROR_MESSAGE);
  });

  it('uses the fallback for a status without a mapped state', () => {
    silenceExpectedReactErrorLogs();

    render(
      <RootErrorBoundary fallback={fallbackNode}>
        <ThrowingStatus status={404} />
      </RootErrorBoundary>,
    );

    expect(screen.queryByText('localized fallback')).not.toBeNull();
  });

  it('invokes onError with the thrown error', () => {
    silenceExpectedReactErrorLogs();
    const onError = vi.fn();

    render(
      <RootErrorBoundary fallback={fallbackNode} onError={onError}>
        <ThrowingChild />
      </RootErrorBoundary>,
    );

    expect(onError).toHaveBeenCalledTimes(1);
    expect(onError).toHaveBeenCalledWith(thrownError, expect.anything());
  });

  it('does not invoke onError for healthy children', () => {
    const onError = vi.fn();

    render(
      <RootErrorBoundary fallback={fallbackNode} onError={onError}>
        <p>healthy content</p>
      </RootErrorBoundary>,
    );

    expect(onError).not.toHaveBeenCalled();
  });
});

describe('ApiErrorState', () => {
  it.each([403, 409, 412, 429, 500, 503])('shows the localized message for status %i', (status) => {
    render(<ApiErrorState status={status} />);

    expect(screen.getByRole('alert')).toHaveTextContent(translate(expectedErrorKey(status), 'en'));
    expect(screen.getByRole('alert').textContent ?? '').not.toContain(String(status));
  });

  it('does not render raw server text', () => {
    const rawServerText = 'RAW_SERVER_TEXT_SHOULD_NOT_RENDER';

    render(<ApiErrorState status={500} />);

    expect(screen.getByRole('alert').textContent ?? '').not.toContain(rawServerText);
  });

  it('runs the retry action', () => {
    const onRetry = vi.fn();

    render(<ApiErrorState status={429} onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button', { name: translate('ui.errors.retry', 'en') }));

    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});
