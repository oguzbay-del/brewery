import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type Request } from '@playwright/test';

/** Shared set-up of the stage 3 specs: API stubs, the screen matrix and the axe check. */

export const workspaceId = '12345678-1234-4234-8234-123456789abc';
export const api = `/v1/workspaces/${workspaceId}`;

/** 1280 px and 400 px, in the light and dark themes (ISLER.md, stage 3 rules). */
export const screens = [1280, 400].flatMap((width) =>
  (['light', 'dark'] as const).map((theme) => ({ width, theme })),
);

export interface Answer {
  json?: unknown;
  status?: number;
  headers?: Record<string, string>;
}

/**
 * Opens the app with English texts. `answer` returns the response of one API request; `undefined`
 * gives an empty list.
 */
export async function setup(
  page: Page,
  screen: (typeof screens)[number],
  answer: (path: string, method: string, request: Request) => Answer | undefined,
  permissions?: readonly string[],
): Promise<void> {
  await page.setViewportSize({ width: screen.width, height: 900 });
  await page.emulateMedia({ colorScheme: screen.theme, reducedMotion: 'reduce' });
  await page.addInitScript(() => localStorage.setItem('demleme.locale', 'en'));
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const { pathname } = new URL(request.url());
    if (pathname === '/v1/me/session') {
      return route.fulfill({
        json: { workspaces: [{ id: workspaceId, mode: 'home', permissions }] },
      });
    }
    if (pathname === '/v1/meta') {
      return route.fulfill({
        json: {
          modules: ['core', 'stock'].map((id) => ({ id, enabled: true, read_only: false })),
        },
      });
    }
    const found = answer(pathname, request.method(), request);
    return route.fulfill(found ?? { json: { items: [], next_cursor: null } });
  });
}

/** WCAG 2.2 AA, on the screen of the route. */
export async function expectNoAxeViolations(page: Page, selector = 'main'): Promise<void> {
  const result = await new AxeBuilder({ page })
    .include(selector)
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  expect(result.violations).toEqual([]);
}
