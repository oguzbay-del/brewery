import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { e18Text } from '../screens/e18/text';
import { formatLitres, formatPercent, web06Locale } from '../screens/web-06/text';
import { LOCALE_STORAGE_KEY, setSessionLocale } from './catalog';
import {
  getLocale,
  setLocale,
  startDocumentLocaleSync,
  subscribeLocale,
  useLocale,
} from './locale';

let stopSync: (() => void) | undefined;

beforeEach(() => {
  window.localStorage.clear();
  document.documentElement.lang = '';
});

afterEach(() => {
  stopSync?.();
  stopSync = undefined;
  setSessionLocale(null);
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe('locale store', () => {
  it('saves the locale, sets <html lang> and tells the subscribers in the same tab', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeLocale(listener);

    setLocale('tr');

    expect(window.localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('tr');
    expect(getLocale()).toBe('tr');
    expect(document.documentElement.lang).toBe('tr');
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    setLocale('en');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(document.documentElement.lang).toBe('en');
  });

  it('updates useLocale when the locale changes in this tab', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    const { result } = renderHook(() => useLocale());
    expect(result.current).toBe('en');

    act(() => setLocale('tr'));

    expect(result.current).toBe('tr');
  });

  it('follows a change that another tab writes to storage', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    stopSync = startDocumentLocaleSync();
    expect(document.documentElement.lang).toBe('en');
    const { result } = renderHook(() => useLocale());

    act(() => {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, 'tr');
      window.dispatchEvent(
        new StorageEvent('storage', { key: LOCALE_STORAGE_KEY, newValue: 'tr' }),
      );
    });

    expect(result.current).toBe('tr');
    expect(document.documentElement.lang).toBe('tr');
  });

  it('ignores storage events for other keys', () => {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    const listener = vi.fn();
    const unsubscribe = subscribeLocale(listener);

    window.dispatchEvent(new StorageEvent('storage', { key: 'demleme.theme', newValue: 'dark' }));

    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('keeps the choice in this tab when storage cannot be written', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });

    setLocale('tr');

    expect(getLocale()).toBe('tr');
    expect(document.documentElement.lang).toBe('tr');
  });
});

describe('screen dictionaries', () => {
  it('follow the shell locale and not the <html lang> attribute', () => {
    document.documentElement.lang = 'en';
    window.localStorage.setItem(LOCALE_STORAGE_KEY, 'tr');

    expect(e18Text()).toEqual(e18Text('tr'));
    expect(web06Locale()).toBe('tr');

    setLocale('en');
    expect(e18Text()).toEqual(e18Text('en'));
    expect(web06Locale()).toBe('en');
  });

  it('format numbers for the active locale', () => {
    expect(formatPercent(75, 'en')).toBe('75.0%');
    expect(formatPercent(75, 'tr')).toBe('%75,0');
    expect(formatLitres(1200.5, 'en')).toBe('1,200.5\u00a0L');
    expect(formatLitres(1200.5, 'tr')).toBe('1.200,5\u00a0L');

    setLocale('tr');
    expect(formatPercent(72.25)).toBe('%72,3');
  });
});
