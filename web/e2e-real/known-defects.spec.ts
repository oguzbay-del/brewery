// Regression tests for product defects that the Home flow found (T3.27). Each test states the
// correct behaviour. A new defect gets a test with `test.fail` at the step that is broken; the
// fix removes the mark.
import { expect, test } from '@playwright/test';
import { makeDraft, setUpWorkspace, signIn } from './steps';

test.beforeEach(async ({ page, request }) => {
  await signIn(page, request);
  await setUpWorkspace(page);
  await makeDraft(page, 'E2E Defect Recipe');
});

test('a fermentable line typed by hand can be saved', async ({ page }) => {
  const lines = page.getByRole('region', { name: 'Ingredients' });
  await lines.getByRole('button', { name: 'Add line: Fermentables' }).click();
  const malt = lines.getByRole('group', { name: 'Fermentables, line 1' });
  await malt.getByLabel('Name').fill('Pale Malt');
  await malt.getByLabel('Amount (kg)').fill('5');
  await malt.getByLabel('Yield (%)').fill('80');
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout: 5_000 });
});

test('the recipe screen loads the style ranges', async ({ page }) => {
  const styleFitStatuses: number[] = [];
  page.on('response', (response) => {
    if (response.url().includes('/style-fit')) styleFitStatuses.push(response.status());
  });
  await page.reload();

  // A new database has no style guide. Then the recipe has no style, the panel says so and the
  // web app sends no style-fit request.
  const panel = page.getByRole('complementary', { name: 'Style ranges' });
  await expect(panel.getByText('Loading the style ranges…')).toHaveCount(0);
  await expect(
    panel
      .getByText('This recipe has no style or no stored calculation.')
      .or(panel.getByRole('list')),
  ).toBeVisible();
  expect(styleFitStatuses).not.toContain(400);
});
