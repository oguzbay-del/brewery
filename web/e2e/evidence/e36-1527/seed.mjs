/* global console, process, fetch, crypto */
// Seed two users and three workspaces through the real API. Run in web/ on an empty database.
// Usage: node seed.mjs <data.json>
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const { chromium } = createRequire(`${process.cwd()}/`)('@playwright/test');
const BASE = 'http://localhost:4317';
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM ?? '/opt/pw-browsers/chromium',
  args: ['--no-proxy-server'],
});

async function signIn(sub) {
  const context = await browser.newContext();
  const page = await context.newPage();
  const start = await context.request.get(`${BASE}/v1/auth/google/start`, { maxRedirects: 0 });
  await page.goto(`${start.headers().location}&fake_sub=${sub}`);
  await page.waitForURL(`${BASE}/**`);
  return { context, page };
}
async function api(page, method, path, body, ifMatch) {
  const [status, json, etag] = await page.evaluate(
    async ([method, path, body, ifMatch]) => {
      const session = await (await fetch('/v1/me/session')).json();
      const r = await fetch(path, {
        method,
        body: body && JSON.stringify(body),
        headers: body
          ? {
              'content-type': 'application/json',
              'X-CSRF-Token': session.session.csrf_token,
              'Idempotency-Key': crypto.randomUUID(),
              ...(ifMatch ? { 'If-Match': ifMatch } : {}),
            }
          : {},
      });
      return [r.status, await r.json().catch(() => null), r.headers.get('etag')];
    },
    [method, path, body, ifMatch],
  );
  console.log(method, path, status, status >= 300 ? JSON.stringify(json) : '');
  return { status, json, etag };
}
async function workspace(page, name) {
  const { json } = await api(page, 'POST', '/v1/workspaces', {
    name,
    mode: 'home',
    region: 'us',
    country: 'US',
    time_zone: 'America/New_York',
  });
  return json.id ?? json.workspace?.id;
}
async function fill(page, ws, { recipes, ingredient, lot, batch }) {
  const w = `/v1/workspaces/${ws}`;
  const out = { ws, recipes: {} };
  for (const name of recipes) {
    const { json } = await api(page, 'POST', `${w}/recipes`, {
      name,
      version: {
        batch_volume_l: 20,
        efficiency_pct: 72,
        fermentables: [
          { name: 'Pale Malt', amount_kg: 4.5, yield_pct: 80, color_srm: 3, grain_type: 'grain' },
        ],
      },
    });
    out.recipes[name] = json;
  }
  const ing = await api(page, 'POST', `${w}/ingredients`, {
    kind: 'hop',
    name: ingredient,
    detail: { alpha_pct: 12 },
  });
  out.ingredient = ing.json.id;
  await api(page, 'POST', `${w}/stock/receipts`, {
    ingredient_id: ing.json.id,
    quantity: 2.4,
    unit: 'kg',
    lot_code: lot,
  });
  const first = out.recipes[recipes[0]];
  const version = first.draft_version_id;
  const draft = await api(page, 'GET', `${w}/recipe-versions/${version}`);
  await api(page, 'POST', `${w}/recipe-versions/${version}/publish`, {}, draft.etag);
  const b = await api(page, 'POST', `${w}/batches`, { recipe_version_id: version, name: batch });
  out.batch = b.json?.id;
  return out;
}

const a = await signIn('e36-user-a');
const main = await workspace(a.page, 'E36 Ana');
const other = await workspace(a.page, 'E36 İkinci');
const b = await signIn('e36-user-b');
const foreign = await workspace(b.page, 'E36 Yabancı');
const data = {
  main: await fill(a.page, main, {
    recipes: ['Zeytin Pale Ale', 'Kış Ilık Şağ Birası', 'İzmir Buğdayı'],
    ingredient: 'Zeytin Pelet E36',
    lot: 'ZEYTIN-L2411',
    batch: 'Zeytin Parti Bir',
  }),
  other:
    other &&
    (await fill(a.page, other, {
      recipes: ['Zeytin Pale Ale İKİNCİ'],
      ingredient: 'Zeytin Pelet İKİNCİ',
      lot: 'ZEYTIN-IKINCI',
      batch: 'Zeytin Parti İKİNCİ',
    })),
  foreign: await fill(b.page, foreign, {
    recipes: ['Zeytin Pale Ale YABANCI'],
    ingredient: 'Zeytin Pelet YABANCI',
    lot: 'ZEYTIN-YABANCI',
    batch: 'Zeytin Parti YABANCI',
  }),
};
console.log('A searches the workspace of B:');
await api(a.page, 'GET', `/v1/workspaces/${foreign}/search?q=zeytin`);
console.log('B searches the workspace of A:');
await api(b.page, 'GET', `/v1/workspaces/${main}/search?q=zeytin`);
for (const [n, d] of Object.entries(data))
  data[n] = d && {
    ws: d.ws,
    batch: d.batch,
    ingredient: d.ingredient,
    recipes: Object.fromEntries(Object.entries(d.recipes).map(([k, v]) => [k, v.id])),
  };
writeFileSync(process.argv[2], JSON.stringify(data, null, 1));
console.log(JSON.stringify(data));
await browser.close();
