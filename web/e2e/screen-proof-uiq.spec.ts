import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

// Browser proof: mash with yeast starter (#1164), keg code lookup (#1174), sign-in security
// (#1202), invitation (#1204), account deletion (#1534) and recipe water (#1518).

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const ws = `/v1/workspaces/${workspaceId}`;
const kegId = '22222222-2222-4222-8222-222222222222';
const versionId = '0192f1c0-7a3b-7000-8000-000000000002';
const at = '2026-12-01T08:00:00Z';
const stamps = { version: 1, created_at: at, updated_at: at };

const keg = {
  id: kegId,
  serial_number: 'KEG-0001',
  package_type_id: '33333333-3333-4333-8333-333333333333',
  package_type_name: 'Keg 30 L',
  package_kind: 'keg',
  volume_l: 30,
  status: 'filled',
  ...stamps,
};

const waterProfile = {
  id: 'w1',
  name: 'Burton upon Trent',
  kind: 'source',
  calcium_mg_l: 80,
  magnesium_mg_l: 10,
  sodium_mg_l: 20,
  sulfate_mg_l: 90,
  chloride_mg_l: 50,
  bicarbonate_mg_l: 120,
  ph: 7.4,
  ...stamps,
};

const waterVersion = {
  id: versionId,
  recipe_id: 'r1',
  number: 3,
  status: 'draft',
  water_snapshot: { source: { water_profile_id: 'w1', name: waterProfile.name } },
  water_additions: [
    { agent: 'gypsum', stage: 'mash', amount_kg: 0.004 },
    { agent: 'lactic_acid', stage: 'mash', amount_kg: 0.003, concentration_pct: 88 },
  ],
  ...stamps,
};

const answers: Record<string, unknown> = {
  'GET /v1/me/session': {
    session: { csrf_token: 'token' },
    user: { id: 'u1' },
    workspaces: [{ id: workspaceId, mode: 'business', permissions: [] }],
  },
  'GET /v1/meta': {
    modules: [
      { id: 'core', enabled: true, read_only: false },
      { id: 'production', enabled: true, read_only: false },
    ],
  },
  [`GET ${ws}/mash-profiles`]: {
    items: [
      {
        id: 'p1',
        name: 'Single infusion',
        notes: 'House ale profile',
        steps: [
          { kind: 'infusion', name: 'Saccharification', temp_c: 66, time_min: 60, ramp_min: 0 },
          { kind: 'temperature', name: 'Mash out', temp_c: 76, time_min: 10, ramp_min: 5 },
        ],
        ...stamps,
      },
    ],
    next_cursor: null,
  },
  [`GET ${ws}/ingredients`]: {
    items: [
      {
        id: 'y1',
        name: 'SafAle US-05',
        manufacturer: 'Fermentis',
        kind: 'yeast',
        detail: { total_cells_billion: 200 },
      },
    ],
    next_cursor: null,
  },
  [`POST ${ws}/yeast-starters/calculate`]: {
    viability_pct: 82.5,
    required_cells_billion: 210,
    total_dme_g: 200,
    steps: [{ volume_l: 2, dme_g: 200, expected_cells_billion: 225 }],
    warnings: ['target_not_reached'],
  },
  [`GET ${ws}/package-types`]: { items: [] },
  [`GET ${ws}/containers`]: {
    items: [keg],
    next_cursor: null,
    status_counts: [{ status: 'filled', count: 1 }],
  },
  [`POST ${ws}/scan/resolve`]: {
    kind: 'container',
    id: kegId,
    scan_code_id: 'sc1',
    label: 'KEG-0001',
    actions: [],
    container: keg,
  },
  'GET /v1/me/sessions': {
    items: [
      {
        id: 's1',
        client: 'Safari 19, macOS',
        device_name: 'Brewhouse laptop',
        current: true,
        created_at: at,
        last_activity_at: at,
        expires_at: at,
      },
    ],
    next_cursor: null,
  },
  'GET /v1/me/identities': {
    items: [{ id: 'i1', provider: 'google', label: 'brewer@example.com', linked_at: at }],
    next_cursor: null,
  },
  'GET /v1/me/passkeys': [{ id: 'k1', name: 'Workshop tablet', created_at: at }],
  'POST /v1/invitations/preview': {
    workspace_name: 'Riverside Brewing',
    role_name: 'Brewer',
    expires_at: '2027-01-01T09:00:00Z',
    status: 'pending',
  },
  'POST /v1/invitations/accept': {
    workspace_id: workspaceId,
    member_id: 'm1',
    role_id: 'role1',
  },
  'GET /v1/me/deletion': {
    id: 'del1',
    status: 'pending',
    requested_at: at,
    purge_at: '2026-12-31T08:00:00Z',
  },
  [`GET ${ws}/recipe-versions/${versionId}`]: waterVersion,
  [`GET ${ws}/water-profiles`]: { items: [waterProfile], next_cursor: null },
  [`POST ${ws}/recipe-versions/${versionId}/calculate`]: {
    water_profile: {
      water_ph: 7.4,
      mash_ph: { estimated_ph: 5.52, adjusted_ph: 5.41, grist_ph: 5.63 },
      mash_stats: {
        alkalinity_ppm: 98,
        hardness_ppm: 241,
        residual_alkalinity_ppm: 41,
        sulfate_chloride_ratio: 2.1,
      },
      mash: { calcium_ppm: 134, sulfate_ppm: 220, chloride_ppm: 50 },
      inputs: { mash_thickness_l_per_kg: 3, target_ph: 5.4, ignored: [] },
      warnings: [],
    },
  },
};

/** Stubs the whole API. The returned list holds each write call, so a test can assert it. */
async function stubApi(page: Page, locale: string, extra: Record<string, unknown> = {}) {
  const writes: string[] = [];
  await page.addInitScript((value) => localStorage.setItem('demleme.locale', value), locale);
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const key = `${request.method()} ${new URL(request.url()).pathname}`;
    if (request.method() !== 'GET') writes.push(key);
    const answer = extra[key] ?? answers[key];
    return answer === undefined
      ? route.fulfill({ status: 404, json: { code: 'not_found' } })
      : route.fulfill({ json: answer, headers: { etag: '"1"' } });
  });
  return writes;
}

/** Soft checks, so one run reports every defect of a screen. */
async function prove(page: Page, testInfo: TestInfo, name: string) {
  // React Aria keeps visually hidden controls (a native select for form autofill, a dismiss
  // button in a modal). The geometry collector reads them as visible controls, so take them
  // out of the layout first.
  await page.addStyleTag({
    content:
      '[data-testid="hidden-select-container"], button[aria-label="Dismiss"] { display: none !important; }',
  });
  const geometry = await collectGeometryFindings(page);
  const axe = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  const lowTargets = await page
    .locator('main')
    .first()
    .locator('button, select, textarea, input:not([type="checkbox"], [type="radio"])')
    .evaluateAll((elements) =>
      elements.flatMap((element) => {
        const box = element.getBoundingClientRect();
        if (box.width <= 1 || box.height === 0 || box.height >= 43.5) return [];
        return [`${element.tagName} ${element.textContent?.trim() ?? ''} ${box.height}px`];
      }),
    );
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: true, animations: 'disabled' });
  await testInfo.attach(`${name}.png`, { path, contentType: 'image/png' });
  expect.soft(geometry.findings, `${name} geometry`).toEqual([]);
  expect.soft(axe.violations, `${name} axe`).toEqual([]);
  expect.soft(lowTargets, `${name} tap targets`).toEqual([]);
  await expect.soft(page.getByRole('main'), `${name} main landmark`).toHaveCount(1);
}

const copy = {
  en: {
    yeast: 'Yeast',
    volume: 'Wort volume (L)',
    og: 'Original gravity (SG)',
    calculate: 'Calculate starter',
    viability: '82.5 %',
    edit: 'Edit',
    code: 'Serial number or QR code',
    lookup: 'Look up',
    scanned: 'Scanned item',
    security: 'Sign-in security',
    accept: 'Accept invitation',
    accepted: 'Invitation accepted.',
    expired: 'This invitation is expired or already used. Request a new invitation.',
    start: 'Start deletion',
    cancel: 'Cancel deletion',
    keep: 'Keep account',
    save: 'Save and calculate',
    estimated: '5.52',
  },
  tr: {
    yeast: 'Maya',
    volume: 'Şıra hacmi (L)',
    og: 'Başlangıç yoğunluğu (SG)',
    calculate: 'Starter hesapla',
    viability: '82,5 %',
    edit: 'Düzenle',
    code: 'Seri numarası veya QR kod',
    lookup: 'Bul',
    scanned: 'Okutulan kayıt',
    security: 'Giriş güvenliği',
    accept: 'Daveti kabul et',
    accepted: 'Davet kabul edildi.',
    expired: 'Bu davetin süresi dolmuş veya daha önce kullanılmış. Yeni davet iste.',
    start: 'Silmeyi başlat',
    cancel: 'Silmeyi iptal et',
    keep: 'Hesabı koru',
    save: 'Kaydet ve hesapla',
    estimated: '5,52',
  },
} as const;

for (const locale of ['en', 'tr'] as const) {
  for (const width of [400, 1280]) {
    const text = copy[locale];
    const tag = `${locale}-${width}`;
    test.describe(`browser proof (${locale}, ${width}px)`, () => {
      test.use({ viewport: { width, height: 900 } });

      test('E13 mash profile and yeast starter', async ({ page }, testInfo) => {
        await stubApi(page, locale);
        await page.goto('/#/recipes/mash');
        const main = page.getByRole('main');
        await main.getByRole('button', { name: 'Single infusion' }).click();
        await expect(main.getByText('Saccharification')).toBeVisible();
        await main.getByRole('combobox', { name: text.yeast }).selectOption('y1');
        await main.getByRole('spinbutton', { name: text.volume }).fill('2');
        await main.getByRole('spinbutton', { name: text.og }).fill('1.036');
        await main.getByRole('spinbutton').last().fill('210');
        await main.getByRole('button', { name: text.calculate, exact: true }).click();
        await expect(main.getByText(text.viability)).toBeVisible();
        await prove(page, testInfo, `e13-${tag}`);
        await main.getByRole('button', { name: text.edit, exact: true }).click();
        await prove(page, testInfo, `e13-edit-${tag}`);
      });

      test('E23 keg code lookup', async ({ page }, testInfo) => {
        await stubApi(page, locale);
        await page.goto('/#/containers');
        const main = page.getByRole('main');
        await main.getByRole('textbox', { name: text.code }).fill('KEG-0001');
        await main.getByRole('button', { name: text.lookup, exact: true }).click();
        const card = main.getByRole('region', { name: text.scanned });
        await expect(card.getByText('KEG-0001')).toBeVisible();
        await prove(page, testInfo, `e23-${tag}`);
      });

      test('E62 sign-in security', async ({ page }, testInfo) => {
        await stubApi(page, locale);
        await page.goto('/#/settings/security');
        const main = page.getByRole('main').first();
        await expect(main.getByRole('heading', { name: text.security })).toBeVisible();
        await expect(main.getByText('Workshop tablet')).toBeVisible();
        await expect(main.getByText('Brewhouse laptop')).toBeVisible();
        await prove(page, testInfo, `e62-${tag}`);
      });

      test('E64 invitation accept', async ({ page }, testInfo) => {
        const writes = await stubApi(page, locale);
        await page.goto('/#/invite/invite-token');
        const main = page.getByRole('main');
        await expect(main.getByText('Riverside Brewing')).toBeVisible();
        await prove(page, testInfo, `e64-${tag}`);
        await main.getByRole('button', { name: text.accept, exact: true }).click();
        await expect(main.getByText(text.accepted)).toBeVisible();
        await prove(page, testInfo, `e64-accepted-${tag}`);
        expect(writes).toEqual(['POST /v1/invitations/preview', 'POST /v1/invitations/accept']);
      });

      test('E64 invitation that was used before the accept', async ({ page }, testInfo) => {
        await stubApi(page, locale);
        await page.route('**/v1/invitations/accept', (route) =>
          route.fulfill({ status: 404, json: { code: 'not_found', status: 404 } }),
        );
        await page.goto('/#/invite/invite-token');
        const main = page.getByRole('main');
        const accept = main.getByRole('button', { name: text.accept, exact: true });
        await accept.click();
        await expect(main.getByText(text.expired)).toBeVisible();
        await expect(accept).toHaveCount(0);
        await prove(page, testInfo, `e64-used-${tag}`);
      });

      test('E48 account deletion', async ({ page }, testInfo) => {
        const writes = await stubApi(page, locale);
        await page.goto('/#/settings/account-deletion');
        const main = page.getByRole('main');
        await expect(main.getByRole('button', { name: text.cancel })).toBeVisible();
        await prove(page, testInfo, `e48-pending-${tag}`);

        // No request: open the confirmation and keep the account.
        await page.route('**/v1/me/deletion', (route) =>
          route.request().method() === 'GET'
            ? route.fulfill({ contentType: 'application/json', body: 'null' })
            : route.abort(),
        );
        await page.reload();
        await main.getByRole('button', { name: text.start }).click();
        const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog')).first();
        await expect(dialog).toBeVisible();
        await prove(page, testInfo, `e48-confirm-${tag}`);
        await dialog.getByRole('button', { name: text.keep }).click();
        await expect(dialog).toHaveCount(0);
        expect(writes).toEqual([]);
      });

      test('E12 recipe water', async ({ page }, testInfo) => {
        await stubApi(page, locale);
        await page.goto(`/#/recipes/${versionId}/water`);
        const main = page.getByRole('main');
        await expect(main.getByRole('button', { name: text.save })).toBeVisible();
        await expect(main.getByText(text.estimated)).toBeVisible();
        await prove(page, testInfo, `e12-${tag}`);
      });
    });
  }
}
