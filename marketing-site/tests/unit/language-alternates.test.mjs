import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { features } from '../../src/data/features.ts';
import { featuresTr } from '../../src/data/features.tr.ts';
import {
  buildLanguageRoutes,
  getLanguageAlternates,
  insertLanguageAlternates,
  routeFromPathname,
} from '../../src/data/languageAlternates.ts';

const site = 'https://gristora.com';
const routes = buildLanguageRoutes(features.map((f) => f.slug), featuresTr.map((f) => f.slug));
const pagesDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../src/pages');

test('an English page links itself, its Turkish pair and x-default', () => {
  assert.deepEqual(getLanguageAlternates('/pricing/', { site, routes }), [
    { hreflang: 'en', href: 'https://gristora.com/pricing/' },
    { hreflang: 'tr', href: 'https://gristora.com/tr/pricing/' },
    { hreflang: 'x-default', href: 'https://gristora.com/pricing/' },
  ]);
});

test('a Turkish page gives the same set, with x-default on the English page', () => {
  assert.deepEqual(getLanguageAlternates('/tr/features/brew-day/', { site, routes }), [
    { hreflang: 'en', href: 'https://gristora.com/features/brew-day/' },
    { hreflang: 'tr', href: 'https://gristora.com/tr/features/brew-day/' },
    { hreflang: 'x-default', href: 'https://gristora.com/features/brew-day/' },
  ]);
});

test('the home pages pair with each other', () => {
  const en = getLanguageAlternates('/', { site, routes });
  const tr = getLanguageAlternates('/tr/', { site, routes });
  assert.deepEqual(en, tr);
  assert.deepEqual(en.map((a) => a.href), ['https://gristora.com/', 'https://gristora.com/tr/', 'https://gristora.com/']);
});

test('a page without a pair gets only its own language', () => {
  const onlyEnglish = buildLanguageRoutes(['analytics-reports'], []);
  assert.deepEqual(getLanguageAlternates('/features/analytics-reports/', { site, routes: onlyEnglish }), [
    { hreflang: 'en', href: 'https://gristora.com/features/analytics-reports/' },
  ]);
  const onlyTurkish = buildLanguageRoutes([], ['brew-day']);
  assert.deepEqual(getLanguageAlternates('/tr/features/brew-day/', { site, routes: onlyTurkish }), [
    { hreflang: 'tr', href: 'https://gristora.com/tr/features/brew-day/' },
  ]);
});

test('an unknown path gets no links', () => {
  assert.deepEqual(getLanguageAlternates('/404/', { site, routes }), []);
  assert.deepEqual(getLanguageAlternates('/other/pricing/', { site, base: '/brewery/', routes }), []);
});

test('an override pairs routes that break the path rule, in both directions', () => {
  const custom = { en: new Set(['pricing/']), tr: new Set(['tr/fiyatlar/']) };
  const overrides = { 'pricing/': 'tr/fiyatlar/' };
  const expected = ['https://gristora.com/pricing/', 'https://gristora.com/tr/fiyatlar/', 'https://gristora.com/pricing/'];
  assert.deepEqual(getLanguageAlternates('/pricing/', { site, routes: custom, overrides }).map((a) => a.href), expected);
  assert.deepEqual(getLanguageAlternates('/tr/fiyatlar/', { site, routes: custom, overrides }).map((a) => a.href), expected);
});

test('the base path is kept in every link', () => {
  const links = getLanguageAlternates('/brewery/tr/faq/', { site: 'https://oguzbay-del.github.io', base: '/brewery', routes });
  assert.deepEqual(links.map((a) => a.href), [
    'https://oguzbay-del.github.io/brewery/faq/',
    'https://oguzbay-del.github.io/brewery/tr/faq/',
    'https://oguzbay-del.github.io/brewery/faq/',
  ]);
  assert.equal(routeFromPathname('/brewery', '/brewery/'), '');
});

test('the links go right after the canonical link, once', () => {
  const html = '<html><head><link rel="canonical" href="https://gristora.com/faq/"><title>x</title></head><body></body></html>';
  const links = getLanguageAlternates('/faq/', { site, routes });
  const once = insertLanguageAlternates(html, links);
  assert.match(once, /<link rel="canonical" href="https:\/\/gristora.com\/faq\/"><link rel="alternate" hreflang="en" href="https:\/\/gristora.com\/faq\/"><link rel="alternate" hreflang="tr" href="https:\/\/gristora.com\/tr\/faq\/"><link rel="alternate" hreflang="x-default" href="https:\/\/gristora.com\/faq\/"><title>/);
  assert.equal(insertLanguageAlternates(once, links), once);
  assert.equal(insertLanguageAlternates('<head></head>', links), '<head></head>');
});

function pageRoutes(dir, prefix = '') {
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      found.push(...pageRoutes(path.join(dir, entry.name), `${prefix}${entry.name}/`));
    } else if (entry.name.endsWith('.astro') && !entry.name.startsWith('[') && entry.name !== '404.astro') {
      found.push(entry.name === 'index.astro' ? prefix : `${prefix}${entry.name.slice(0, -'.astro'.length)}/`);
    }
  }
  return found;
}

test('every static page in src/pages is in the route table', () => {
  for (const route of pageRoutes(pagesDir)) {
    const table = route.startsWith('tr/') ? routes.tr : routes.en;
    assert.ok(table.has(route), `route table is missing ${route || '(home)'}; add it in src/data/languageAlternates.ts`);
  }
});

test('every page in the route table has its pair today', () => {
  for (const route of routes.en) assert.ok(routes.tr.has(`tr/${route}`), `no Turkish pair for ${route || '(home)'}`);
  for (const route of routes.tr) assert.ok(routes.en.has(route.replace(/^tr\//, '')), `no English pair for ${route}`);
});
