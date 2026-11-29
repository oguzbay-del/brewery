import { act, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { Link, navigate, useLocation, useRouteMatch } from './useRouter';

type RouteViewProps = {
  patterns: readonly string[];
};

const RouteView = ({ patterns }: RouteViewProps) => {
  const location = useLocation();
  const match = useRouteMatch(patterns);

  return (
    <div>
      <span data-testid="path">{location.path}</span>
      <span data-testid="pattern">{match === null ? 'none' : match.pattern}</span>
      <span data-testid="id">{match?.params.id ?? 'none'}</span>
      <span data-testid="tab">{location.query.get('tab') ?? 'none'}</span>
      <span data-testid="page">{location.query.get('page') ?? 'none'}</span>
    </div>
  );
};

beforeEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('useRouter', () => {
  it('changes the path and the route match on a Link click', () => {
    render(
      <>
        <RouteView patterns={['/recipes/:id']} />
        <Link href="/recipes/42?tab=mash">open</Link>
      </>,
    );

    expect(screen.getByTestId('pattern').textContent).toBe('none');

    fireEvent.click(screen.getByRole('link', { name: 'open' }));

    expect(window.location.pathname).toBe('/recipes/42');
    expect(window.location.search).toBe('?tab=mash');
    expect(screen.getByTestId('path').textContent).toBe('/recipes/42');
    expect(screen.getByTestId('pattern').textContent).toBe('/recipes/:id');
    expect(screen.getByTestId('id').textContent).toBe('42');
    expect(screen.getByTestId('tab').textContent).toBe('mash');
  });

  it('updates the location after the browser goes back', async () => {
    render(<RouteView patterns={['/', '/recipes']} />);

    act(() => {
      navigate('/recipes');
    });

    expect(window.location.pathname).toBe('/recipes');
    expect(screen.getByTestId('pattern').textContent).toBe('/recipes');

    act(() => {
      window.history.back();
    });

    await waitFor(() => {
      expect(window.location.pathname).toBe('/');
    });

    expect(screen.getByTestId('path').textContent).toBe('/');
    expect(screen.getByTestId('pattern').textContent).toBe('/');
  });

  it('keeps the default behavior on a ctrl click', () => {
    const pushState = vi.spyOn(window.history, 'pushState');

    render(<Link href="/recipes">open</Link>);

    const link = screen.getByRole('link', { name: 'open' });
    const event = createEvent.click(link, { ctrlKey: true });

    fireEvent(link, event);

    expect(event.defaultPrevented).toBe(false);
    expect(pushState).not.toHaveBeenCalled();
    expect(window.location.pathname).toBe('/');

    pushState.mockRestore();
  });

  it('reads the query values of the current location', () => {
    window.history.replaceState(null, '', '/recipes?tab=mash&page=2');

    render(<RouteView patterns={['/recipes']} />);

    expect(screen.getByTestId('path').textContent).toBe('/recipes');
    expect(screen.getByTestId('pattern').textContent).toBe('/recipes');
    expect(screen.getByTestId('tab').textContent).toBe('mash');
    expect(screen.getByTestId('page').textContent).toBe('2');
  });
});
