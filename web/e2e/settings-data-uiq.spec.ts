import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const trash = `/v1/workspaces/${workspaceId}/trash`;

const record = (id: string, kind: string, name: string) => ({
  id,
  kind,
  name,
  deleted_at: '2026-12-01T12:00:00Z',
  restorable_until: '2026-12-31T12:00:00Z',
});

const answers: Record<string, unknown> = {
  '/v1/me/session': {
    session: { csrf_token: 'token' },
    user: { id: 'u1' },
    workspaces: [{ id: workspaceId, mode: 'business', permissions: ['recipe.edit'] }],
  },
  '/v1/meta': { modules: [{ id: 'core', enabled: true, read_only: false }] },
  [trash]: {
    items: [
      record('r1', 'recipe', 'House IPA'),
      record('b1', 'batch', 'Parti 2026-114'),
      record('i1', 'ingredient', 'Yerel çiftlik arpası, uzun adlı deneme maltı 2026 hasadı'),
      record('e1', 'equipment', '30 L AIO'),
    ],
    next_cursor: 'next',
  },
  [`${trash}/recipe/r1/restore`]: record('r1', 'recipe', 'House IPA'),
};

const texts = {
  en: { restore: 'Restore: House IPA (Recipe)', done: 'House IPA was restored.' },
  tr: { restore: 'Geri yükle: House IPA (Tarif)', done: 'House IPA geri yüklendi.' },
} as const;

for (const locale of ['en', 'tr'] as const) {
  for (const width of [400, 1280]) {
    test(`recently deleted lists and restores (${locale}, ${width}px)`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((value) => localStorage.setItem('demleme.locale', value), locale);
      await page.route('**/v1/**', (request) => {
        const answer = answers[new URL(request.request().url()).pathname];
        return answer === undefined
          ? request.fulfill({ status: 404, json: { code: 'not_found' } })
          : request.fulfill({ json: answer });
      });
      await page.goto('/#/settings/data');

      const main = page.getByRole('main');
      const restore = main.getByRole('button', { name: texts[locale].restore });
      await expect(restore).toBeVisible();

      const check = async (name: string) => {
        const geometry = await collectGeometryFindings(page);
        const axe = await new AxeBuilder({ page })
          .include('main')
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        const body = await page.screenshot({
          fullPage: true,
          animations: 'disabled',
          path: testInfo.outputPath(`${name}-${locale}-${width}.png`),
        });
        await testInfo.attach(`${name}-${locale}-${width}.png`, {
          body,
          contentType: 'image/png',
        });
        expect.soft(geometry.findings).toEqual([]);
        expect.soft(axe.violations).toEqual([]);
      };

      await check('data');
      await restore.click();
      await expect(main.getByText(texts[locale].done)).toBeVisible();
      await expect(restore).toHaveCount(0);
      await check('data-restored');
    });
  }
}
