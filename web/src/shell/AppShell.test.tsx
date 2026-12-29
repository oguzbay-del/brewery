// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell, type ShellLabels } from './AppShell';
import { PrimaryAction } from './PrimaryAction';

vi.mock('../i18n/locale', () => ({
  setLocale: vi.fn(),
  useLocale: () => 'en',
}));

vi.mock('../i18n/useText', () => ({
  useText: (key: string) => key,
  useTranslate: () => (key: string) => key,
}));

vi.mock('../kit/Dialog/Dialog', () => ({
  Dialog: ({ children }: { children?: ReactNode }) => children ?? null,
}));

vi.mock('../kit/Toolbar/Toolbar', () => ({
  Toolbar: () => null,
}));

vi.mock('./BrandSymbol', () => ({
  BrandSymbol: () => null,
}));

vi.mock('./navAccess', () => ({
  useNavAccess: () => () => 'full',
}));

vi.mock('./navCurrent', () => ({
  currentNavTarget: () => null,
}));

vi.mock('./navigation', () => ({
  NAV_GROUPS: [
    {
      id: 'main',
      label: null,
      entries: [
        {
          kind: 'screen',
          key: 'E36',
          label: 'ui.nav.search',
        },
      ],
    },
  ],
  screenHash: (key: string) => `#/screen/${key}`,
}));

vi.mock('./routes', () => ({
  useHashLocation: () => ({ kind: 'route', route: '/' }),
}));

vi.mock('./ThemeProvider', () => ({
  useTheme: () => ({ theme: 'light', setTheme: vi.fn() }),
}));

vi.mock('./useShellLayout', () => ({
  useShellLayout: () => 'wide',
}));

const labels: ShellLabels = {
  appName: 'Gristora',
  skipToContent: 'Skip to content',
  navigation: 'Navigation',
  home: 'Home',
  recipes: 'Recipes',
  batches: 'Batches',
  stock: 'Stock',
  containers: 'Containers',
  settings: 'Settings',
  readOnly: 'Read only',
  theme: 'Theme',
  light: 'Light',
  dark: 'Dark',
  highContrast: 'High contrast',
};

function renderShell() {
  return render(
    <AppShell labels={labels}>
      <div>content</div>
    </AppShell>,
  );
}

describe('AppShell global search shortcut', () => {
  beforeEach(() => {
    window.history.replaceState(null, '', '/');
    Object.defineProperty(window.navigator, 'platform', {
      configurable: true,
      value: 'Linux x86_64',
    });
  });

  afterEach(() => {
    cleanup();
    document
      .querySelectorAll('[role="dialog"][aria-modal="true"]')
      .forEach((node) => node.remove());
    vi.clearAllMocks();
  });

  it('opens the search route with Ctrl+K', () => {
    renderShell();
    const event = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
      key: 'k',
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(window.location.hash).toBe('#/screen/E36');
  });

  it('opens the search route with Cmd+K', () => {
    renderShell();
    const event = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      key: 'k',
      metaKey: true,
    });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
    expect(window.location.hash).toBe('#/screen/E36');
  });

  it('does nothing when a modal dialog is open', () => {
    renderShell();
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    document.body.appendChild(dialog);

    const event = new KeyboardEvent('keydown', {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
      key: 'k',
    });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(window.location.hash).toBe('');
  });

  it('shows the shortcut in the search menu item', () => {
    renderShell();
    expect(screen.getByText('Ctrl+K')).toBeTruthy();
  });
});

describe('AppShell primary action', () => {
  afterEach(cleanup);

  it('shows the action of the page in the top bar', () => {
    render(
      <AppShell labels={labels}>
        <PrimaryAction href="#/recipes/new">New recipe</PrimaryAction>
      </AppShell>,
    );
    const link = screen.getByRole('link', { name: 'New recipe' });
    expect(screen.getByRole('banner')).toContainElement(link);
    expect(screen.getByRole('main')).not.toContainElement(link);
  });

  it('shows nothing for a page without an action', () => {
    renderShell();
    expect(document.querySelector('.app-shell__primary')).toBeEmptyDOMElement();
  });
});
