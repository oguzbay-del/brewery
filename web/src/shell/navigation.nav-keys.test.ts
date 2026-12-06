import { describe, expect, it } from 'vitest';
import { getTextKeys, translate } from '../i18n/catalog';
import type { Locale } from '../i18n/catalog';
import { ROUTES, ROUTE_MODULES } from './navigation';
import type { AppRoute } from './navigation';

/**
 * Navigation text key candidates for each route. The test uses the first
 * candidate that the text catalog has. The root route has no path segment, so
 * it has two candidates for the start screen.
 */
const NAV_KEY_CANDIDATES: Record<AppRoute, readonly string[]> = {
  '/': ['ui.nav.home', 'ui.nav.today'],
  '/recipes': ['ui.nav.recipes'],
  '/batches': ['ui.nav.batches'],
  '/stock': ['ui.module.stock'],
  '/containers': ['ui.nav.containers'],
  '/settings': ['ui.nav.settings'],
};

const LOCALES: readonly Locale[] = ['tr', 'en'];

/** The only module ids that a route can need. `null` means no module. */
const ALLOWED_MODULE_IDS = ['core', 'production', 'stock'];

const KEYS_BY_LOCALE: Record<Locale, ReadonlySet<string>> = {
  tr: new Set(getTextKeys('tr')),
  en: new Set(getTextKeys('en')),
};

function existingNavKey(route: AppRoute): string | undefined {
  return NAV_KEY_CANDIDATES[route].find((key) => KEYS_BY_LOCALE.tr.has(key));
}

describe('navigation text keys', () => {
  it('has a navigation text key for every route', () => {
    const missing = ROUTES.filter((route) => existingNavKey(route) === undefined);
    expect(missing).toEqual([]);
  });

  it('has every navigation text key in both locales', () => {
    const problems: string[] = [];
    for (const route of ROUTES) {
      const key = existingNavKey(route);
      if (key === undefined) {
        problems.push(`${route}: no navigation text key`);
        continue;
      }
      for (const locale of LOCALES) {
        if (!KEYS_BY_LOCALE[locale].has(key)) {
          problems.push(`${route}: "${key}" is missing in ${locale}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it('gives a non-empty navigation text for every route in both locales', () => {
    const problems: string[] = [];
    for (const route of ROUTES) {
      const key = existingNavKey(route);
      if (key === undefined) {
        problems.push(`${route}: no navigation text key`);
        continue;
      }
      for (const locale of LOCALES) {
        const text = translate(key, locale);
        if (text === key || text.trim() === '') {
          problems.push(`${route}: "${key}" gives no ${locale} text`);
        }
      }
    }
    expect(problems).toEqual([]);
  });
});

describe('navigation modules', () => {
  it('uses only the known module ids for the routes', () => {
    const unknown = Object.entries(ROUTE_MODULES)
      .filter(([, moduleId]) => moduleId !== null && !ALLOWED_MODULE_IDS.includes(moduleId))
      .map(([route, moduleId]) => `${route}: ${String(moduleId)}`);
    expect(unknown).toEqual([]);
  });
});
