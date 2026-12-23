/* global console, process, localStorage, URL */
// E36 (#1527): global search against the real API. No route mocking.
// Run in web/ after seed.mjs. Usage: node verify.mjs <data.json> <out-dir>
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';

const { chromium } = createRequire(`${process.cwd()}/`)('@playwright/test');
const BASE = 'http://localhost:4317';
const [dataFile, out] = process.argv.slice(2);
const data = JSON.parse(readFileSync(dataFile));
const ws = data.main.ws;
const recipeId = data.main.recipes['Zeytin Pale Ale'];
const text = {
  tr: {
    nav: 'Arama',
    open: 'Gezinmeyi aç',
    empty: 'Sonuç bulunamadı.',
    error: 'Arama tamamlanamadı.',
  },
  en: {
    nav: 'Search',
    open: 'Open navigation',
    empty: 'No results found.',
    error: 'Search could not be completed.',
  },
};
const results = [];
const requests = [];
const check = (name, ok, note = '') =>
  results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${note && ` | ${note}`}`);

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium',
  args: ['--no-proxy-server'],
});
const signIn = await browser.newContext();
const start = await signIn.request.get(`${BASE}/v1/auth/google/start`, { maxRedirects: 0 });
const first = await signIn.newPage();
await first.goto(`${start.headers().location}&fake_sub=e36-user-a`);
await first.waitForURL(`${BASE}/**`);
const storageState = await signIn.storageState();
await signIn.close();

async function open(locale, width) {
  const context = await browser.newContext({ storageState, viewport: { width, height: 900 } });
  await context.addInitScript((l) => localStorage.setItem('demleme.locale', l), locale);
  const page = await context.newPage();
  page.on('response', (r) => {
    const url = new URL(r.url());
    if (!url.pathname.startsWith('/v1/') || url.pathname.startsWith('/v1/auth')) return;
    requests.push(
      `${locale}-${width} ${r.request().method()} ${r.status()} ${url.pathname.replace(ws, '{ws}')}${url.search.replace(ws, '{ws}')}`,
    );
  });
  return page;
}

// Returns { kind: 'hits' | 'empty' | 'error', hits, status }.
async function search(page, locale, query, category = 'all') {
  const t = text[locale];
  await page.goto(`${BASE}/#/`);
  await page.goto(`${BASE}/#/search`);
  const root = page.locator('.workspace-search');
  await root.locator('select').selectOption(category);
  const response = page.waitForResponse((r) => new URL(r.url()).searchParams.get('q') === query);
  await root.locator('input').pressSequentially(query);
  const status = (await response).status();
  const buttons = root.locator('li button');
  await buttons.first().or(root.getByText(t.empty)).or(root.getByText(t.error)).waitFor();
  const hits = (await buttons.allInnerTexts()).map((h) => h.replace(/\n+/g, ' / '));
  const kind = hits.length ? 'hits' : (await root.getByText(t.error).count()) ? 'error' : 'empty';
  return { kind, hits, status };
}

async function shot(page, name) {
  await page.screenshot({ path: `${out}/${name}.png` });
}

for (const locale of ['tr', 'en']) {
  for (const width of [400, 1280]) {
    const id = `${locale}-${width}`;
    const t = text[locale];
    const page = await open(locale, width);
    await page.goto(`${BASE}/#/recipes`);
    // Narrow layout: the navigation is in a drawer that the user opens first.
    const drawer = page.getByRole('button', { name: t.open });
    if (width < 740) await drawer.click();
    await page
      .locator('.app-shell__navigation')
      .getByRole('link', { name: t.nav, exact: true })
      .click();
    await page.locator('.workspace-search').waitFor();
    check(`${id} open search from shell`, page.url().endsWith('#/search'), page.url());

    const all = await search(page, locale, 'zeytin');
    check(
      `${id} real results`,
      all.kind === 'hits' && all.hits.length === 4,
      JSON.stringify(all.hits),
    );
    check(
      `${id} no other-workspace record`,
      all.hits.every((h) => !/İKİNCİ|YABANCI|IKINCI/.test(h)),
    );
    await shot(page, `${id}-1-results`);

    const targets = [
      [
        'recipe',
        /^Zeytin Pale Ale$/,
        `#/recipes/${recipeId}`,
        'Pale Malt',
        `/recipes/${recipeId}`,
        '2-recipe',
      ],
      ['batch', /B-0001/, '#/batches', 'Zeytin Parti Bir', '/batches', '3-batch'],
      ['stock', /ZEYTIN-L2411/, '#/stock/inventory', 'ZEYTIN-L2411', '/stock/lots', '4-stock'],
      [
        'ingredient',
        /(Hops|Şerbetçiotu)$/,
        '#/stock/inventory',
        'Zeytin Pelet E36',
        '/ingredients',
        '',
      ],
    ];
    for (const [type, label, hash, record, api, png] of targets) {
      await search(page, locale, 'zeytin');
      const load = page.waitForResponse((r) => new URL(r.url()).pathname.endsWith(api));
      await page.locator('.workspace-search li button').filter({ hasText: label }).click();
      const status = (await load).status();
      const loaded = await page
        .getByText(record)
        .first()
        .waitFor({ timeout: 8000 })
        .then(
          () => true,
          () => false,
        );
      check(
        `${id} select ${type}`,
        page.url() === `${BASE}/${hash}` && status === 200 && loaded,
        `${hash.replace(recipeId, '{recipeId}')} GET ${api.replace(recipeId, '{recipeId}')} ${status} record=${loaded}`,
      );
      if (png) await shot(page, `${id}-${png}`);
    }

    const none = await search(page, locale, 'zzzqqq');
    check(`${id} no-result query`, none.kind === 'empty' && none.status === 200);
    if (id === 'tr-400' || id === 'en-1280') await shot(page, `${id}-5-empty`);

    const library = await search(page, locale, 'citra');
    check(
      `${id} query that matches a library ingredient`,
      library.kind === 'hits',
      `HTTP ${library.status}, UI ${library.kind}`,
    );
    if (id === 'tr-400' || id === 'en-1280') await shot(page, `${id}-6-library`);
    await page.context().close();
  }
}

// Turkish letters. Category "recipe" keeps library ingredients out of the answer.
for (const width of [400, 1280]) {
  const page = await open('tr', width);
  const cases = [
    ['Kış', true],
    ['kış', true],
    ['KIŞ', true],
    ['ılık', true],
    ['ILIK', true],
    ['Şağ', true],
    ['ŞAĞ', true],
    ['İzmir', true],
    ['izmir', true],
    ['IZMIR', true],
    ['İzm', true],
    ['İzmir Buğ', true],
    ['BUĞDAYI', true],
  ];
  for (const [query, expected] of cases) {
    const r = await search(page, 'tr', query, 'recipe');
    check(
      `tr-${width} Turkish "${query}"`,
      (r.kind === 'hits') === expected,
      `HTTP ${r.status}, UI ${r.kind} ${JSON.stringify(r.hits)}`,
    );
    if (
      (width === 400 && ['Kış', 'İzm'].includes(query)) ||
      (width === 1280 && ['Şağ', 'KIŞ'].includes(query))
    ) {
      await shot(
        page,
        `tr-${width}-7-turkish-${{ Kış: 'kis', İzm: 'izm-prefix', Şağ: 'sag', KIŞ: 'kis-upper' }[query]}`,
      );
    }
  }
  await page.context().close();
}

writeFileSync(`${out}/results.txt`, `${results.join('\n')}\n`);
writeFileSync(`${out}/requests.txt`, `${[...new Set(requests)].join('\n')}\n`);
console.log(results.join('\n'));
await browser.close();
