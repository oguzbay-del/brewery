import { expect, test } from '@playwright/test';
import { prove, stubApi, ws } from './uiq-proof';

// E34: the state without a connection.

const answers = {
  [`GET ${ws}/batches`]: { items: [], next_cursor: null },
  [`GET ${ws}/recipes`]: { items: [], next_cursor: null },
  [`GET ${ws}/folders`]: { items: [], next_cursor: null },
  [`GET ${ws}/tags`]: { items: [], next_cursor: null },
};

const texts = {
  tr: { title: 'Bağlantı yok', retry: 'Yeniden dene', recipes: 'Tarifler' },
  en: { title: 'No connection', retry: 'Retry', recipes: 'Recipes' },
} as const;

for (const locale of ['tr', 'en'] as const) {
  for (const width of [400, 1280]) {
    test(`E34 offline state (${locale}, ${width}px)`, async ({ page, context }, info) => {
      const text = texts[locale];
      await page.setViewportSize({ width, height: 900 });
      await stubApi(page, locale, answers);
      await page.goto('/#/recipes');
      const screen = page.getByRole('heading', { level: 1, name: text.recipes });
      await expect(screen).toBeVisible();
      // The route chunk and its styles must be loaded before the connection drops.
      await page.waitForLoadState('networkidle');

      await context.setOffline(true);
      await expect(page.getByRole('heading', { name: text.title })).toBeVisible();
      await expect(screen).toBeHidden();
      const retry = page.getByRole('button', { name: text.retry });
      expect((await retry.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
      await prove(page, info, `e34-${locale}-${width}`);

      await context.setOffline(false);
      await expect(screen).toBeVisible();
      await expect(page.getByRole('heading', { name: text.title })).toHaveCount(0);
    });
  }
}
