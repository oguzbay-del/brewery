import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { collectGeometryFindings } from './screen-geometry';
import type { GeometryFinding } from './visual/geometry';

const recipe = '/v1/workspaces/workspace-1/recipes/recipe-1';
const versionPath = '/v1/workspaces/workspace-1/recipe-versions/version-1';
const initial = {
  id: 'version-1',
  recipe_id: 'recipe-1',
  number: 1,
  status: 'draft',
  kind: 'all_grain',
  batch_volume_l: 20,
  version: 3,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  approved_at: null,
  fermentables: [{ id: 'malt-1', name: 'Pale malt', amount_kg: 4 }],
  hops: [{ id: 'hop-1', name: 'Cascade', amount_kg: 0.02 }],
  yeasts: [],
  miscs: [],
  water_additions: [],
  calc_summary: null,
};
const proposed = {
  target: 'og',
  value: 1.06,
  status: 'adjusted',
  reached: true,
  color_min_srm: null,
  color_max_srm: null,
  fermentables: [{ name: 'Pale malt', amount_kg: 5 }],
  hops: [{ name: 'Cascade', amount_kg: 0.025 }],
  summary: { og_sg: 1.06, ibu: 35 },
};
async function fixture(page: Page, permissions: string[], mode: 'home' | 'business') {
  let version = structuredClone(initial);
  let etag = '"3"';
  const events: { method: string; path: string; body: unknown; ifMatch?: string }[] = [];
  await page.route('**/v1/**', async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    events.push({
      method,
      path,
      body: request.postDataJSON(),
      ifMatch: request.headers()['if-match'],
    });
    if (path === '/v1/me/session')
      return route.fulfill({
        json: { workspaces: [{ id: 'workspace-1', mode, permissions }] },
      });
    if (path === '/v1/meta')
      return route.fulfill({
        json: { modules: [{ id: 'core', enabled: true, read_only: false }] },
      });
    if (path === recipe)
      return route.fulfill({
        json: {
          id: 'recipe-1',
          name: 'Citra Pale Ale',
          draft_version_id: 'version-1',
          approved_version_id: null,
          is_favorite: false,
          is_locked: false,
          tag_ids: [],
          version: 1,
        },
      });
    if (path === `${recipe}/versions`)
      return route.fulfill({ json: { items: [version], next_cursor: null } });
    if (path === `${versionPath}/adjust` && method === 'POST')
      return route.fulfill({ json: proposed });
    if (path === versionPath && method === 'PATCH') {
      version = {
        ...version,
        ...(request.postDataJSON() as Pick<typeof initial, 'fermentables' | 'hops'>),
        version: 4,
      };
      etag = '"4"';
      return route.fulfill({ json: version, headers: { ETag: etag } });
    }
    if (path === versionPath && method === 'GET')
      return route.fulfill({ json: version, headers: { ETag: etag } });
    return route.fulfill({
      status: 403,
      json: { code: 'forbidden', status: 403, title: 'Forbidden', type: '/errors/forbidden' },
    });
  });
  return events;
}
// The kit DataTable (React Aria) exposes the role `grid`, not `table`.
const labels = {
  en: {
    panel: 'Adjust to target',
    value: 'Target OG',
    preview: 'Preview adjustment',
    save: 'Save to draft',
    table: 'Proposed amounts',
    entry: '1.06',
    shownSg: '1.060',
  },
  tr: {
    panel: 'Hedefle ayarla',
    value: 'Hedef OG',
    preview: 'Ayarı önizle',
    save: 'Taslağa kaydet',
    table: 'Önerilen miktarlar',
    entry: '1,06',
    shownSg: '1,060',
  },
} as const;

/** WCAG contrast of the element text against the colors behind it. */
function textContrast(element: Element): number {
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
  const paint = (color: string) => {
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
  };
  const luminance = () => {
    const [r, g, b] = [...canvas.getImageData(0, 0, 1, 1).data].map((byte) => {
      const c = byte / 255;
      return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const chain: Element[] = [];
  for (let node: Element | null = element; node; node = node.parentElement) chain.unshift(node);
  paint('white');
  for (const node of chain) paint(getComputedStyle(node).backgroundColor);
  const background = luminance();
  paint(getComputedStyle(element).color);
  const foreground = luminance();
  return (Math.max(background, foreground) + 0.05) / (Math.min(background, foreground) + 0.05);
}

for (const mode of ['home', 'business'] as const) {
  for (const locale of ['en', 'tr'] as const) {
    for (const theme of ['light', 'dark', 'contrast', 'contrast-dark'] as const) {
      for (const viewport of [
        { name: 'desktop', width: 1366, height: 1024 },
        { name: 'ipad', width: 820, height: 1180 },
      ] as const) {
        test(`${mode} ${locale} ${theme} ${viewport.name} adjustment preview`, async ({
          page,
        }, testInfo) => {
          await page.setViewportSize({ width: viewport.width, height: viewport.height });
          await page.emulateMedia({
            colorScheme: theme === 'dark' || theme === 'contrast-dark' ? 'dark' : 'light',
          });
          await page.addInitScript(
            ({ locale, theme }) => {
              localStorage.setItem('demleme.locale', locale);
              localStorage.setItem(
                'demleme.theme',
                theme.startsWith('contrast') ? 'high-contrast' : theme,
              );
            },
            { locale, theme },
          );
          const events = await fixture(page, ['recipe.edit'], mode);
          await page.goto('/#/recipes/recipe-1');
          const panel = page.getByRole('region', { name: labels[locale].panel });
          await expect(panel).toBeVisible();
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          await panel
            .getByRole('textbox', { name: labels[locale].value })
            .fill(labels[locale].entry);
          await panel.getByRole('button', { name: labels[locale].preview }).click();
          await expect(panel.getByRole('grid', { name: labels[locale].table })).toContainText(
            'Pale malt',
          );
          expect(
            events
              .filter((event) => event.path === `${versionPath}/adjust`)
              .map((event) => event.body),
          ).toEqual([{ target: 'og', value: 1.06 }]);
          await expect(panel.locator('.target-adjust__summary dd').first()).toHaveText(
            labels[locale].shownSg,
          );
          const formats = page.locator('.export-action .kit-segment');
          await expect(formats).toHaveText(['BeerXML', 'BeerJSON']);
          await expect(formats.nth(0)).toHaveAttribute('data-selected', 'true');
          await expect(formats.nth(1)).not.toHaveAttribute('data-selected');
          for (const format of await formats.all()) {
            expect(await format.evaluate(textContrast)).toBeGreaterThanOrEqual(4.5);
          }
          const publish = page.locator('.e02__publish button.e02__primary');
          await expect(publish).toBeVisible();
          expect(await publish.evaluate(textContrast)).toBeGreaterThanOrEqual(4.5);
          await testInfo.attach(`e02-${mode}-${locale}-${theme}-${viewport.name}.png`, {
            body: await page.screenshot({ fullPage: true, animations: 'disabled' }),
            contentType: 'image/png',
          });
          // React Aria's live announcer is a visually hidden status node for screen readers
          // (1x1 px, clipped on purpose). It is not visible content, so it is left out.
          const findings: GeometryFinding[] = [];
          for (const finding of (await collectGeometryFindings(page)).findings) {
            const selector = finding.element?.selector;
            const announcer =
              selector !== undefined &&
              (await page.evaluate(
                (target) =>
                  Boolean(document.querySelector(target)?.closest('[data-live-announcer="true"]')),
                selector,
              ));
            if (!announcer) findings.push(finding);
          }
          expect(findings).toEqual([]);
          expect(
            (
              await new AxeBuilder({ page })
                .include('#main-content')
                .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
                .analyze()
            ).violations,
          ).toEqual([]);
        });
      }
    }
  }
  test(`${mode} save reloads the version and uses its new ETag`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('demleme.locale', 'en'));
    const events = await fixture(page, ['recipe.edit'], mode);
    await page.goto('/#/recipes/recipe-1');
    const panel = page.getByRole('region', { name: labels.en.panel });
    await panel.getByRole('textbox', { name: labels.en.value }).fill('1.06');
    await panel.getByRole('button', { name: labels.en.preview }).click();
    await expect(panel.getByRole('grid', { name: labels.en.table })).toBeVisible();
    await panel.getByRole('button', { name: labels.en.save }).click();
    await expect.poll(() => events.filter((event) => event.method === 'PATCH').length).toBe(1);
    const patch = events.find((event) => event.method === 'PATCH');
    expect(patch?.ifMatch).toBe('"3"');
    expect(patch?.body).toEqual({
      fermentables: [{ id: 'malt-1', name: 'Pale malt', amount_kg: 5 }],
      hops: [{ id: 'hop-1', name: 'Cascade', amount_kg: 0.025 }],
    });
    const index = events.findIndex((event) => event.method === 'PATCH');
    await expect
      .poll(
        () =>
          events
            .slice(index + 1)
            .filter((event) => event.method === 'GET' && event.path === versionPath).length,
      )
      .toBeGreaterThanOrEqual(2);
    await expect(panel.getByRole('grid', { name: labels.en.table })).toHaveCount(0);
    await panel.getByRole('textbox', { name: labels.en.value }).fill('1.06');
    await panel.getByRole('button', { name: labels.en.preview }).click();
    await panel.getByRole('button', { name: labels.en.save }).click();
    await expect.poll(() => events.filter((event) => event.method === 'PATCH').length).toBe(2);
    expect(events.filter((event) => event.method === 'PATCH')[1]?.ifMatch).toBe('"4"');
  });
  test(`${mode} the panel is absent without recipe.edit`, async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('demleme.locale', 'en'));
    const events = await fixture(page, ['recipe.view'], mode);
    await page.goto('/#/recipes/recipe-1');
    await expect(page.locator('.recipe-draft-editor #recipe-draft-editor-title')).toBeVisible();
    // The draft fieldset holds the line sections; a disabled fieldset disables all of them.
    // Playwright reads `toBeDisabled` from the ARIA state, which a fieldset does not expose.
    await expect(page.locator('.recipe-draft-editor__fieldset')).toHaveJSProperty('disabled', true);
    await expect(
      page.locator('.recipe-draft-editor__fieldset :is(input, select, textarea, button):enabled'),
    ).toHaveCount(0);
    await expect(page.getByRole('region', { name: labels.en.panel })).toHaveCount(0);
    expect(events.filter((event) => event.path === `${versionPath}/adjust`)).toEqual([]);
  });
}
