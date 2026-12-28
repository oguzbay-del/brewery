import { useSyncExternalStore } from 'react';

export type ShellLayout = 'compact' | 'wide';

// The value repeats tokens.json (bp-sidebar); a unit test compares them.
export const SHELL_MEDIA = {
  sidebar: '(min-width: 740px)',
} as const;

function getLayout(): ShellLayout {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'compact';
  return window.matchMedia(SHELL_MEDIA.sidebar).matches ? 'wide' : 'compact';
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
