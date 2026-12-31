// T3.27: the Home flow of T2.33 (`sunucu/crates/e2e/tests/s1_home_flow.rs`) in the browser,
// on compose with the real API and no stubs: sign in with the e-mail link, set up the
// workspace, make and publish a recipe, start a batch, brew, record a reading, finish the
// batch, open the notifications and send a support request.
import { expect, test, type Page } from '@playwright/test';
import { addFromLibrary, makeDraft, setUpWorkspace, signIn } from './steps';

/** Page errors, server errors and refused writes. The flow must cause none. */
function watchFailures(page: Page): string[] {
  const failures: string[] = [];
  page.on('pageerror', (error) => failures.push(`page error: ${error.message}`));
  page.on('response', (response) => {
    const { pathname } = new URL(response.url());
    if (!pathname.startsWith('/v1/')) return;
    const method = response.request().method();
    const status = response.status();
    if (status >= 500 || status === 429 || (status >= 400 && method !== 'GET')) {
      failures.push(`${method} ${pathname}: ${status}`);
    }
  });
  return failures;
}

test('a Home user completes the main flow in the browser', async ({ page, request }) => {
  const failures = watchFailures(page);

  await test.step('sign in with the e-mailed link', () => signIn(page, request));
  await test.step('set up the Home workspace and the equipment', () => setUpWorkspace(page));
  await test.step('make a recipe draft with the wizard', () => makeDraft(page, 'E2E House IPA'));

  await test.step('add the ingredients, calculate and publish', async () => {
    // The lines come from the ingredient library. A line typed by hand has a defect: see
    // `known-defects.spec.ts`.
    const malt = await addFromLibrary(page, 'Fermentables', 'Pale Ale Malt');
    await malt.getByLabel('Amount (kg)').fill('5');

    const hop = await addFromLibrary(page, 'Hops', 'Cascade');
    await hop.getByLabel('Amount (kg)').fill('0.05');
    await hop.getByLabel('Time (min)').fill('60');
    await hop.getByLabel('Use').selectOption('boil');

    const yeast = await addFromLibrary(page, 'Yeast', 'US-05');
    await yeast.getByLabel('Amount (kg)').fill('0.011');

    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByText('Saved', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Calculate', exact: true }).click();
    const calculated = page.getByRole('region', { name: 'Calculated values' });
    // The server calculates the values; the test checks only that they are there.
    await expect(calculated.getByRole('definition').first()).toHaveText(/\d/);

    await page.getByRole('tab', { name: 'Export and approval' }).click();
    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await expect(
      page.getByText('The version is published. You can start a batch from it.'),
    ).toBeVisible();
  });

  await test.step('start a batch from the published version', async () => {
    await page.getByRole('link', { name: 'Start batch' }).first().click();
    await expect(page).toHaveURL(/\/start-batch$/);
    await page.getByLabel('Name', { exact: true }).fill('E2E Batch');
    await page.getByLabel('Volume').fill('20');
    await page.getByRole('button', { name: 'Create', exact: true }).click();
    await expect(page).toHaveURL(/#\/batches$/);
  });

  const openBatch = async (): Promise<void> => {
    await page.getByRole('button', { name: /E2E Batch/ }).click();
    await expect(page.getByRole('button', { name: 'Open brew day' })).toBeVisible();
  };
  const stage = page.getByRole('region', { name: /stage/i });
  const advance = async (to: string): Promise<void> => {
    // The stage section has the move button and the cancel button, in this order.
    await stage.getByRole('button').first().click();
    await expect(stage.getByText(new RegExp(to))).toBeVisible();
  };

  await test.step('brew: move to brewing and record a brew day step', async () => {
    await openBatch();
    await advance('Brewing');
    await page.getByRole('button', { name: 'Open brew day' }).click();
    const active = page.getByRole('region', { name: 'Active step' });
    const firstStep = await active.getByRole('heading', { level: 3 }).innerText();
    await active.getByRole('button', { name: 'Start step' }).click();
    await active.getByRole('button', { name: 'Finish step' }).click();
    const done = page
      .getByRole('region', { name: 'Brew day steps' })
      .getByRole('listitem')
      .filter({ hasText: firstStep })
      .first();
    await expect(done).toContainText('Done');
    await page.getByRole('button', { name: 'Back to summary' }).click();
  });

  await test.step('record a gravity reading', async () => {
    await page.getByRole('link', { name: 'Fermentation readings' }).click();
    await expect(page.getByText('No readings.')).toBeVisible();
    await page.getByLabel('Measurement type').selectOption('sg');
    await page.getByLabel('Reading', { exact: true }).fill('1.052');
    await page.getByRole('button', { name: 'Add reading' }).click();
    const readings = page.getByRole('table', { name: 'Fermentation readings' }).last();
    await expect(readings.getByRole('cell', { name: /1[.,]052/ })).toBeVisible();
  });

  await test.step('package and complete the batch', async () => {
    await page.goto('/#/batches');
    await openBatch();
    await advance('Fermenting');
    await advance('Conditioning');
    await advance('Packaging');
    await advance('Completed');
    // The server keeps the stage and the session: read both again after a full load.
    await page.reload();
    await expect(page.getByRole('button', { name: /E2E Batch.*Completed/ })).toBeVisible();
  });

  await test.step('open the notifications', async () => {
    await page.goto('/#/notifications');
    await expect(page.getByRole('heading', { name: 'Notifications', level: 1 })).toBeVisible();
    await expect(page.getByText('Loading notifications.')).toHaveCount(0);
    await expect(page.getByText('Notifications could not be loaded.')).toHaveCount(0);
  });

  await test.step('send a support request', async () => {
    const message = 'The end-to-end test is checking the customer support flow.';
    await page.goto('/#/help');
    await page.getByRole('button', { name: 'New request' }).click();
    await page.getByRole('textbox', { name: 'Message' }).fill(message);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await expect(page.getByText('No support requests yet')).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('button', { name: message })).toBeVisible();
  });

  expect(failures).toEqual([]);
});
