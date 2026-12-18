import { useSyncExternalStore } from 'react';
import { LOCALE_STORAGE_KEY, resolveLocale, setSessionLocale, type Locale } from './catalog';

type Listener = () => void;

const listeners = new Set<Listener>();

/** Returns the active locale. It is the same value as `resolveLocale()`. */
export function getLocale(): Locale {
  return resolveLocale();
}

function applyDocumentLocale(locale: Locale): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = locale;
}

function notify(): void {
  applyDocumentLocale(getLocale());
  for (const listener of [...listeners]) listener();
}

function onStorage(event: StorageEvent): void {
  if (event.key !== null && event.key !== LOCALE_STORAGE_KEY) return;
  setSessionLocale(null);
  notify();
}

/** Calls the listener when the locale changes in this tab or in another tab. */
export function subscribeLocale(listener: Listener): () => void {
  if (listeners.size === 0 && typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage);
    }
  };
}

/** Saves the locale, updates `<html lang>` and tells the subscribers. */
export function setLocale(locale: Locale): void {
  try {
    if (!globalThis.localStorage) throw new Error('Storage is unavailable');
    globalThis.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    setSessionLocale(null);
  } catch {
    // The current tab still changes when storage is unavailable.
    setSessionLocale(locale);
  }
  notify();
}

/** Sets `<html lang>` to the active locale and keeps it in sync. Returns a stop function. */
export function startDocumentLocaleSync(): () => void {
  applyDocumentLocale(getLocale());
  return subscribeLocale(() => undefined);
}

export function useLocale(): Locale {
  return useSyncExternalStore(subscribeLocale, getLocale, getLocale);
}
