import { useSyncExternalStore } from 'react';

export type ShellLayout = 'compact' | 'medium' | 'wide';

// The sidebar follows the design token. UIQ-06 sets the inspector to 1024px for web.
export const SHELL_MEDIA = {
  sidebar: '(min-width: 740px)',
  inspector: '(min-width: 1024px)',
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
