import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import tokensSource from '../../../tasarim-sistemi/tokens.json?raw';
import { SHELL_MEDIA, useShellLayout } from './useShellLayout';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function mockViewport(initialWidth: number) {
  let width = initialWidth;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return width >= Number(query.match(/\d+/)?.[0]);
    },
    addEventListener: (_event: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_event: string, listener: () => void) => listeners.delete(listener),
  }));
  return {
    resize(nextWidth: number) {
      act(() => {
        width = nextWidth;
        listeners.forEach((listener) => listener());
      });
    },
    listeners,
  };
}

describe('useShellLayout', () => {
  it('matches the breakpoint tokens in the hook', () => {
    const tokens = JSON.parse(tokensSource) as {
      layout: { tokens: { name: string; value: string }[] };
    };
    const sidebar = tokens.layout.tokens.find((entry) => entry.name === 'bp-sidebar');
    expect(sidebar).toBeDefined();
    expect(SHELL_MEDIA.sidebar).toBe(`(min-width: ${sidebar?.value})`);
    const inspector = tokens.layout.tokens.find((entry) => entry.name === 'bp-inspector');
    expect(inspector).toBeDefined();
    expect(SHELL_MEDIA.inspector).toBe(`(min-width: ${inspector?.value})`);
  });

  it('updates at both boundaries and removes subscriptions on unmount', () => {
    const viewport = mockViewport(739);
    const { result, unmount } = renderHook(useShellLayout);
    expect(result.current).toBe('compact');
    viewport.resize(740);
    expect(result.current).toBe('medium');
    viewport.resize(1059);
    expect(result.current).toBe('medium');
    viewport.resize(1060);
    expect(result.current).toBe('wide');
    viewport.resize(739);
    expect(result.current).toBe('compact');
    expect(viewport.listeners.size).toBeGreaterThan(0);
    unmount();
    expect(viewport.listeners.size).toBe(0);
  });

  it('uses compact mode when media queries are unavailable', () => {
    vi.stubGlobal('matchMedia', undefined);
    expect(renderHook(useShellLayout).result.current).toBe('compact');
  });
});
