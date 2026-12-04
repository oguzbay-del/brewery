import { useSyncExternalStore } from 'react';

export type ShellLayout = 'compact' | 'medium' | 'wide';

// Both values repeat tokens.json (bp-sidebar, bp-inspector); a unit test compares them with shell.css too. The inspector follows bp-inspector.
export const SHELL_MEDIA = {
  sidebar: '(min-width: 740px)',
  inspector: '(min-width: 1060px)',
} as const;

function getLayout(): ShellLayout {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'compact';
  if (window.matchMedia(SHELL_MEDIA.inspector).matches) return 'wide';
  return window.matchMedia(SHELL_MEDIA.sidebar).matches ? 'medium' : 'compact';
}

function subscribe(onChange: () => void) {
  if (typeof window.matchMedia !== 'function') return () => {};
  const queries = Object.values(SHELL_MEDIA).map((query) => window.matchMedia(query));
  queries.forEach((query) => query.addEventListener('change', onChange));
  return () => queries.forEach((query) => query.removeEventListener('change', onChange));
}

export function useShellLayout(): ShellLayout {
  return useSyncExternalStore(subscribe, getLayout, () => 'compact');
}
