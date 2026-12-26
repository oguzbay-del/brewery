// Product screenshots of the built web app with sample data.
// Run from `web/` after `npm run build`, with mock_api.py serving `dist` on BASE_URL:
//   node ../tools/ekran/web.mjs ../belgeler/ekran-goruntuleri/web
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(path.join(process.cwd(), 'package.json'));
const { chromium } = require('@playwright/test');

const out = path.resolve(process.argv[2] ?? 'screenshots');
const base = process.env.BASE_URL ?? 'http://127.0.0.1:8080';
const uid = (n) => `0192f1c0-7a3b-7000-8000-${String(n).padStart(12, '0')}`;

const SCREENS = [
  ['01-ana-sayfa', '/'],
  ['02-bugun', '/today'],
  ['03-uretim-panosu', '/production'],
  ['04-tarif-listesi', '/recipes'],
  ['05-tarif-editoru', `/recipes/${uid(100)}`],
  ['06-su-ve-mash-ph', `/recipes/${uid(150)}/water`],
  ['07-demleme-gunu', `/batches/${uid(201)}/brew-day`],
  ['08-fermantasyon', `/batches/${uid(200)}/fermentation`],
  ['09-stok', '/stock/inventory'],
  ['10-takvim', '/calendar'],
];

let failed = 0;
for (const locale of ['tr', 'en']) {
  mkdirSync(path.join(out, locale), { recursive: true });
  const tag = locale === 'tr' ? 'tr-TR' : 'en-US';
  // `--lang` also sets the format of the date fields.
  const browser = await chromium.launch({
    executablePath: process.env.PW_CHROMIUM_PATH ?? '/opt/pw-browsers/chromium',
    args: [`--lang=${tag}`],
    env: { ...process.env, LANG: `${tag.replace('-', '_')}.UTF-8`, LANGUAGE: tag },
  });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1.5,
    locale: tag,
    reducedMotion: 'reduce',
  });
  await context.addInitScript((value) => window.localStorage.setItem('demleme.locale', value), locale);
  const page = await context.newPage();
  page.on('pageerror', (error) => console.log(`page error: ${error.message}`));
  for (const [name, hash] of SCREENS) {
    try {
      await page.goto(`${base}/#${hash}`);
      await page.reload();
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(400);
      // The focus ring of the opened screen is not part of the picture.
      await page.evaluate(() => document.activeElement?.blur());
      await page.screenshot({ path: path.join(out, locale, `${name}.png`) });
    } catch (error) {
      failed += 1;
      console.log(`${locale} ${name}: ${error.message}`);
    }
  }
  await browser.close();
}
process.exit(failed ? 1 : 0);
