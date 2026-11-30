import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Link } from './useRouter';

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

type DownloadValue = boolean | string | null | undefined;

// Render one Link, click it and report the result.
// The caller must restore the `pushState` spy.
const clickLink = (download: DownloadValue) => {
  const pushState = vi.spyOn(window.history, 'pushState');

  render(
    <Link href="/f.pdf" download={download}>
      file
    </Link>,
  );

  const link = screen.getByRole('link', { name: 'file' });
  const event = createEvent.click(link);

  fireEvent(link, event);

  return { event, link, pushState };
};

describe('Link with the download attribute', () => {
  it('does not change the route and is not prevented when download is true', () => {
    const { event, link, pushState } = clickLink(true);

    expect(link.hasAttribute('download')).toBe(true);
    expect(event.defaultPrevented).toBe(false);
    expect(pushState).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/');

    pushState.mockRestore();
  });

  it('does not change the route when download is an empty string', () => {
    const { event, link, pushState } = clickLink('');

    expect(link.hasAttribute('download')).toBe(true);
    expect(event.defaultPrevented).toBe(false);
    expect(pushState).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/');

    pushState.mockRestore();
  });

  it('does not change the route when download is a file name', () => {
    const { event, link, pushState } = clickLink('f.pdf');

    expect(link.hasAttribute('download')).toBe(true);
    expect(event.defaultPrevented).toBe(false);
    expect(pushState).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/');

    pushState.mockRestore();
  });

  it('navigates when download is false', () => {
    const { event, link, pushState } = clickLink(false);

    expect(link.hasAttribute('download')).toBe(false);
    expect(event.defaultPrevented).toBe(true);
    expect(pushState).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe('/f.pdf');

    pushState.mockRestore();
  });

  it('navigates when download is null', () => {
    const { event, link, pushState } = clickLink(null);

    expect(link.hasAttribute('download')).toBe(false);
    expect(event.defaultPrevented).toBe(true);
    expect(pushState).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe('/f.pdf');

    pushState.mockRestore();
  });

  it('navigates when the download attribute is absent', () => {
    const { event, link, pushState } = clickLink(undefined);

    expect(link.hasAttribute('download')).toBe(false);
    expect(event.defaultPrevented).toBe(true);
    expect(pushState).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe('/f.pdf');

    pushState.mockRestore();
  });
});
