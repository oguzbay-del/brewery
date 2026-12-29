import { expect, test } from '@playwright/test';
import { prove, stubApi, ws } from './uiq-proof';

// Browser proof of E63, help and support (#857).

const at = '2026-12-01T08:00:00Z';
const request = {
  id: 'req-1',
  public_number: 1042,
  kind: 'question',
  topic: 'subscription',
  title: 'The yearly subscription shows the wrong renewal date in the workspace settings',
  status: 'answered',
  created_at: at,
};

const answers = {
  [`GET ${ws}/support/requests`]: {
    items: [request, { ...request, id: 'req-2', public_number: 1043, status: 'open' }],
    next_cursor: null,
  },
  [`GET ${ws}/support/requests/req-1`]: {
    request,
    messages: [
      { id: 'm1', author: 'customer', body: 'The date is wrong.', created_at: at },
      {
        id: 'm2',
        author: 'support',
        body: 'We corrected the date. See https://example.com/support/articles/renewal-date-of-a-yearly-subscription',
        created_at: at,
      },
    ],
  },
  [`GET ${ws}/support/access-history`]: {
    grants: [{ id: 'g1', request_id: 'req-1', ends_at: '2999-12-04T08:00:00Z', revoked_at: null }],
    actions: [],
  },
};

const copy = {
  en: {
    newRequest: 'New request',
    draft: 'Feedback',
    reply: 'Send reply',
    search: 'Search help',
    article: 'How IBU is calculated',
  },
  tr: {
    newRequest: 'Yeni talep',
    draft: 'Geri bildirim',
    reply: 'Yanıtı gönder',
    search: 'Yardımda ara',
    article: 'IBU nasıl hesaplanıyor',
  },
} as const;

for (const locale of ['en', 'tr'] as const) {
  for (const width of [400, 1280]) {
    const text = copy[locale];
    const tag = `${locale}-${width}`;
    test.describe(`E63 help and support (${locale}, ${width}px)`, () => {
      test.use({ viewport: { width, height: 900 } });

      test('list, request thread and new request', async ({ page }, testInfo) => {
        await stubApi(page, locale, answers);
        await page.goto('/#/help');
        const main = page.getByRole('main');
        const first = main.getByRole('button', { name: request.title }).first();
        await expect(first).toBeVisible();
        await prove(page, testInfo, `e63-list-${tag}`);

        await main.getByRole('searchbox', { name: text.search }).fill('ıbu');
        await main.getByRole('button', { name: text.article }).click();
        await expect(main.getByText(/Tinseth/)).toBeVisible();
        await prove(page, testInfo, `e63-article-${tag}`);

        await first.click();
        await expect(main.getByRole('button', { name: text.reply })).toBeVisible();
        await prove(page, testInfo, `e63-thread-${tag}`);

        await main.getByRole('button', { name: text.newRequest }).click();
        await expect(main.getByRole('heading', { name: text.draft })).toBeVisible();
        await prove(page, testInfo, `e63-draft-${tag}`);
      });

      test('empty list', async ({ page }, testInfo) => {
        await stubApi(page, locale, {
          [`GET ${ws}/support/requests`]: { items: [], next_cursor: null },
        });
        await page.goto('/#/help');
        await expect(
          page.getByRole('main').getByRole('button', { name: text.newRequest }),
        ).toBeVisible();
        await prove(page, testInfo, `e63-empty-${tag}`);
      });
    });
  }
}
