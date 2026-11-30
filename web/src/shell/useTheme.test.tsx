import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';

import { ThemeProvider, useTheme } from './ThemeProvider';

const STORAGE_KEY = 'demleme.theme';

interface SystemPreference {
  dark?: boolean;
  contrast?: boolean;
}

function makeMediaQueryList(query: string, matches: boolean): MediaQueryList {
  return {
    matches,
    media: query,
    onchange: null,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    addListener: () => undefined,
    removeListener: () => undefined,
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
}

function stubMatchMedia({ dark = false, contrast = false }: SystemPreference = {}): void {
  vi.stubGlobal('matchMedia', (query: string) => {
    if (query.includes('prefers-contrast: more')) return makeMediaQueryList(query, contrast);
    if (query.includes('prefers-color-scheme: dark')) return makeMediaQueryList(query, dark);
    return makeMediaQueryList(query, false);
  });
}

function ThemeProbe(): ReactElement {
  const { theme, setTheme } = useTheme();
  return (
    <div>
      <span data-testid="theme">{theme}</span>
      <button type="button" onClick={() => setTheme('high-contrast')}>
        use high contrast
      </button>
    </div>
  );
}

function resetDocumentTheme(): void {
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-theme-preference');
}

describe('useTheme', () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetDocumentTheme();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.localStorage.clear();
    resetDocumentTheme();
  });

  it('throws when used outside ThemeProvider', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(() => render(<ThemeProbe />)).toThrow('useTheme must be used within ThemeProvider');
    } finally {
      errorSpy.mockRestore();
    }
  });

  it('uses the contrast-dark theme when the choice is high contrast and the system is dark', () => {
    stubMatchMedia({ dark: true });

    render(
      <ThemeProvider>
        <ThemeProbe />
      </ThemeProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'use high contrast' }));

    expect(screen.getByTestId('theme').textContent).toBe('high-contrast');
    expect(document.documentElement.dataset.theme).toBe('contrast-dark');
    expect(document.documentElement.dataset.themePreference).toBe('high-contrast');
    expect(window.localStorage.getItem(STORAGE_KEY)).toBe('high-contrast');
  });
});
