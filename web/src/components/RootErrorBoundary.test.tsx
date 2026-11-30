import { cleanup, render, screen } from '@testing-library/react';
import { type ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { RootErrorBoundary } from './RootErrorBoundary';

const SECRET_ERROR_MESSAGE = 'boom-secret-token';
const thrownError = new Error(SECRET_ERROR_MESSAGE);
const fallbackNode = <p>localized fallback</p>;

function ThrowingChild(): ReactNode {
  throw thrownError;
}

/**
 * React 19 reports caught render errors through `console.error` (default
 * `onCaughtError`). Tests that render a failing child trigger that log on
 * purpose, so silence it locally and restore the spy afterwards.
 */
function silenceExpectedReactErrorLogs(): void {
  vi.spyOn(console, 'error').mockImplementation(() => {});
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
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
