import { createEvent, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Link } from './useRouter';

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('Link with download', () => {
  it('does not change the route and is not prevented', () => {
    const pushState = vi.spyOn(window.history, 'pushState');

    render(
      <Link href="/f.pdf" download>
        download
      </Link>,
    );

    const link = screen.getByRole('link', { name: 'download' });
    const event = createEvent.click(link);

    fireEvent(link, event);

    expect(event.defaultPrevented).toBe(false);
    expect(pushState).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/');

    pushState.mockRestore();
  });

  it('navigates when the download attribute is absent', () => {
    const pushState = vi.spyOn(window.history, 'pushState');

    render(<Link href="/f.pdf">open</Link>);

    const link = screen.getByRole('link', { name: 'open' });
    const event = createEvent.click(link);

    fireEvent(link, event);

    expect(event.defaultPrevented).toBe(true);
    expect(pushState).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe('/f.pdf');

    pushState.mockRestore();
  });
});
