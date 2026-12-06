import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell, type ShellLabels } from './AppShell';
import { ThemeProvider } from './ThemeProvider';

const labels: ShellLabels = {
  appName: 'Demleme',
  skipToContent: 'Skip to content',
  navigation: 'Primary navigation',
  home: 'Home',
  recipes: 'Recipes',
  batches: 'Batches',
  stock: 'Stock',
  containers: 'Kegs',
  settings: 'Settings',
  readOnly: 'Read only',
  theme: 'Theme',
  light: 'Light',
  dark: 'Dark',
  highContrast: 'High contrast',
};

function media(matches: Record<string, boolean>) {
  return (query: string) =>
    ({
      matches: matches[query] ?? false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }) as unknown as MediaQueryList;
}

function renderShell() {
  return render(
    <ThemeProvider>
      <AppShell labels={labels}>
        <h1>Page</h1>
      </AppShell>
    </ThemeProvider>,
  );
}

function navLink(name: string) {
  return screen.getByRole('link', { name });
}

function fireHashChange() {
  act(() => {
    window.dispatchEvent(new Event('hashchange'));
  });
}

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '#/';
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: media({
      '(min-width: 740px)': true,
      '(prefers-color-scheme: dark)': false,
      '(prefers-contrast: more)': false,
    }),
  });
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe('active navigation link', () => {
  it('marks only the link of the current route with aria-current="page"', () => {
    window.location.hash = '#/recipes';
    renderShell();

    expect(navLink('Recipes')).toHaveAttribute('aria-current', 'page');
    expect(navLink('Home')).not.toHaveAttribute('aria-current');
    expect(navLink('Batches')).not.toHaveAttribute('aria-current');
    expect(navLink('Settings')).not.toHaveAttribute('aria-current');
  });

  it('moves aria-current="page" when the route changes', () => {
    window.location.hash = '#/recipes';
    renderShell();
    expect(navLink('Recipes')).toHaveAttribute('aria-current', 'page');

    act(() => {
      window.location.hash = '#/settings';
    });
    fireHashChange();

    expect(navLink('Settings')).toHaveAttribute('aria-current', 'page');
    expect(navLink('Recipes')).not.toHaveAttribute('aria-current');
    expect(navLink('Home')).not.toHaveAttribute('aria-current');
  });

  it('marks the Home link for an unknown hash', () => {
    window.location.hash = '#/nope';
    renderShell();

    expect(navLink('Home')).toHaveAttribute('aria-current', 'page');
    expect(navLink('Recipes')).not.toHaveAttribute('aria-current');
    expect(navLink('Batches')).not.toHaveAttribute('aria-current');
    expect(navLink('Settings')).not.toHaveAttribute('aria-current');
  });
});
