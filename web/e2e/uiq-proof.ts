import AxeBuilder from '@axe-core/playwright';
import { expect, type Page, type TestInfo } from '@playwright/test';
import { collectGeometryFindings } from './visual/geometry';
import { extraPrimaryActions } from './visual/primary-actions';

// Shared browser proof of the UIQ specs: the whole API is a stub, and one call checks a screen.

export const workspaceId = '12345678-1234-4234-8234-123456789abc';
export const ws = `/v1/workspaces/${workspaceId}`;

const session = {
  'GET /v1/me/session': {
    session: { csrf_token: 'token' },
    user: { id: 'u1' },
    workspaces: [{ id: workspaceId, mode: 'business', permissions: ['batch.record'] }],
  },
  'GET /v1/meta': {
    modules: ['core', 'production', 'stock'].map((id) => ({
      id,
      enabled: true,
      read_only: false,
    })),
  },
};

/** Stubs the whole API. The keys of `answers` are `METHOD path`; other calls get a 404. */
export async function stubApi(page: Page, locale: string, answers: Record<string, unknown>) {
  const all: Record<string, unknown> = { ...session, ...answers };
  await page.addInitScript((value) => localStorage.setItem('demleme.locale', value), locale);
  await page.route('**/v1/**', (route) => {
    const request = route.request();
    const answer = all[`${request.method()} ${new URL(request.url()).pathname}`];
    return answer === undefined
      ? route.fulfill({ status: 404, json: { code: 'not_found' } })
      : route.fulfill({ json: answer, headers: { etag: '"1"' } });
  });
}

/** Geometry, axe, 44 px tap targets and one primary action. Soft checks, so one run reports every defect. */
export async function prove(page: Page, testInfo: TestInfo, name: string) {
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
    .locator('button, select, textarea, input, summary')
    .evaluateAll((elements) =>
      elements.flatMap((element) => {
        // The label is the tap target of a checkbox or a radio button.
        const toggle = element.matches('[type="checkbox"], [type="radio"]');
        const target = toggle ? (element.closest('label') ?? element) : element;
        const box = target.getBoundingClientRect();
        if (box.width <= 1 || box.height === 0 || box.height >= 43.5) return [];
        return [`${element.tagName} ${target.textContent?.trim() ?? ''} ${box.height}px`];
      }),
    );
  const primaries = await extraPrimaryActions(page);
  const path = testInfo.outputPath(`${name}.png`);
  await page.screenshot({ path, fullPage: true, animations: 'disabled' });
  await testInfo.attach(`${name}.png`, { path, contentType: 'image/png' });
  expect.soft(geometry.findings, `${name} geometry`).toEqual([]);
  expect.soft(axe.violations, `${name} axe`).toEqual([]);
  expect.soft(lowTargets, `${name} tap targets`).toEqual([]);
  expect.soft(primaries, `${name} one primary action`).toEqual([]);
  await expect.soft(page.getByRole('main'), `${name} main landmark`).toHaveCount(1);
}
