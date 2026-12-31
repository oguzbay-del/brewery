// Product defects that the Home flow found (T3.27). Each test states the correct behaviour and
// is marked `test.fail` at the step that is broken, so a failure in the steps before it still
// fails the run. When a defect is fixed, its test "passes unexpectedly" and fails the run:
// then remove the mark.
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

  test.fail(
    true,
    'The editor has no grain type field; the server answers 422 /fermentables/0/grain_type',
  );
  await expect(page.getByText('Saved', { exact: true })).toBeVisible({ timeout: 5_000 });
});

test('the recipe screen loads the style ranges', async ({ page }) => {
  const answer = page.waitForResponse((response) => response.url().includes('/style-fit'));
  await page.reload();
  const status = (await answer).status();

  test.fail(true, 'getStyleFit sends no style_id query; the server answers 400');
  expect(status).not.toBe(400);
});
