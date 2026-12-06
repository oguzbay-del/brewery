import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const locales = {
  en: {
    title: 'Sign in with email',
    email: 'Email address',
    send: 'Send link',
    sending: 'Sending link…',
    sent: 'Link sent',
    error: 'The sign-in request could not be completed.',
  },
  tr: {
    title: 'E-postayla giriş',
    email: 'E-posta adresi',
    send: 'Bağlantı gönder',
    sending: 'Bağlantı gönderiliyor…',
    sent: 'Bağlantı gönderildi',
    error: 'Giriş isteği tamamlanamadı.',
  },
} as const;

for (const locale of ['en', 'tr'] as const) {
  for (const width of [320, 820, 1366]) {
    test(`${locale} sign-in request states at ${width}px`, async ({ page }) => {
      const text = locales[locale];
      await page.setViewportSize({ width, height: 900 });
      await page.addInitScript((value) => localStorage.setItem('demleme.locale', value), locale);
      await page.route('**/v1/**', async (route) => {
        if (new URL(route.request().url()).pathname !== '/v1/auth/email/start') {
          await route.fulfill({ status: 401, json: { title: 'Unauthorized', status: 401 } });
          return;
        }
        await route.fallback();
      });
      let release!: () => void;
      const pending = new Promise<void>((resolve) => {
        release = resolve;
      });
      let requests = 0;
      await page.route('**/v1/auth/email/start', async (route) => {
        requests += 1;
        expect(route.request().method()).toBe('POST');
        expect(route.request().postDataJSON()).toEqual({
          email: 'person@example.com',
          client: 'web',
        });
        if (requests === 1) {
          await pending;
          await route.fulfill({ json: { expires_in: 900 } });
        } else {
          await route.fulfill({ status: 500, json: { title: 'Error', status: 500 } });
        }
      });
      await page.goto('/#/signin');
      const heading = page.getByRole('heading', { name: text.title });
      const email = page.getByLabel(text.email);
      const checkAccessibility = async () => {
        const axe = await new AxeBuilder({ page })
          .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
          .analyze();
        expect(axe.violations).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
      };
      await expect(heading).toBeVisible();
      await checkAccessibility();
      await email.fill('person@example.com');
      await email.press('Tab');
      const send = page.getByRole('button', { name: text.send });
      await expect(send).toBeFocused();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('button', { name: text.sending })).toBeDisabled();
      await expect(email).toBeDisabled();
      await checkAccessibility();
      release();
      await expect(page.getByText(text.sent)).toBeVisible();
      await checkAccessibility();
      await expect(page.getByRole('button', { name: text.send })).toBeEnabled();
      await page.getByRole('button', { name: text.send }).click();
      await expect(page.getByText(text.error)).toBeVisible();
      await checkAccessibility();
    });
  }
}
