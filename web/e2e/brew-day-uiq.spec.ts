import { expect, test } from '@playwright/test';
import { api, expectNoAxeViolations, screens, setup } from './stage3';

// T3.18: a step state change saves. `brew-sheet-uiq.spec.ts` tests the print view.
const batchId = 'b1';

for (const screen of screens) {
  test(`T3.18 a step state change saves (${screen.width}px, ${screen.theme})`, async ({ page }) => {
    let step: Record<string, unknown> = {
      id: 's1',
      batch_id: batchId,
      position: 1,
      kind: 'mash',
      name: 'Mash in',
      status: 'pending',
      version: 1,
    };
    const patches: unknown[] = [];
    const answer: Parameters<typeof setup>[2] = (path, method, request) => {
      if (path === `${api}/batches/${batchId}`) {
        return { json: { id: batchId, name: 'Pale batch', stage: 'brewing', version: 1 } };
      }
      if (path === `${api}/batches/${batchId}/steps`) {
        return { json: { items: [step], next_cursor: null } };
      }
      if (path === `${api}/batches/${batchId}/steps/s1` && method === 'PATCH') {
        patches.push(request.postDataJSON());
        step = { ...step, status: 'running', version: 2 };
        return { json: step };
      }
      if (path.endsWith('/brew-day-package')) return { status: 404, json: { code: 'not_found' } };
      return undefined;
    };
    await setup(page, screen, answer, ['batch.record']);
    await page.goto(`/#/batches/${batchId}/brew-day`);
    await page.getByRole('button', { name: 'Start step', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Finish step', exact: true })).toBeVisible();
    await expect(page.locator('.brew-day__step-list')).toContainText('In progress');
    expect(patches).toEqual([{ status: 'running', input_source: 'manual' }]);
    await expectNoAxeViolations(page);
  });
}
