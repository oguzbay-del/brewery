import { expect, test } from '@playwright/test';
import { api, expectNoAxeViolations, screens, setup } from './stage3';

// T3.16: a new own ingredient shows in the ingredient picker of the recipe editor.
const recipeId = '0192f1c0-7a3b-7000-8000-000000000001';
const versionId = '0192f1c0-7a3b-7000-8000-000000000002';

const draft = {
  id: versionId,
  recipe_id: recipeId,
  version: 3,
  version_number: 1,
  number: 1,
  status: 'draft',
  kind: 'all_grain',
  batch_volume_l: 20,
  fermentables: [],
  hops: [],
  yeasts: [],
  miscs: [],
  water_additions: [],
};

for (const screen of screens) {
  test(`T3.16 new own ingredient shows in the picker (${screen.width}px, ${screen.theme})`, async ({
    page,
  }) => {
    const own: Record<string, unknown>[] = [];
    await setup(page, screen, (path, method, request) => {
      if (path === `${api}/ingredients`) {
        if (method === 'POST') {
          const body = request.postDataJSON() as Record<string, unknown>;
          own.push({ ...body, id: 'i1', source: 'user', version: 1 });
          return { status: 201, json: own[0] };
        }
        return { json: { items: own, next_cursor: null } };
      }
      if (path === `${api}/recipes/${recipeId}`) {
        return {
          json: {
            id: recipeId,
            name: 'House pale ale',
            draft_version_id: versionId,
            tag_ids: [],
            version: 1,
          },
        };
      }
      if (path === `${api}/recipes/${recipeId}/versions`) {
        return { json: { items: [draft], next_cursor: null } };
      }
      if (path === `${api}/recipe-versions/${versionId}`) {
        return { json: draft, headers: { etag: '"3"' } };
      }
      if (path.endsWith('/style-fit') || path.endsWith('/cost')) {
        return { status: 404, json: { code: 'not_found' } };
      }
      return undefined;
    });
    await page.goto('/#/ingredients/new');
    await page.getByRole('textbox', { name: 'Name' }).fill('Garden hop malt');
    await page.getByRole('button', { name: 'Create' }).click();
    await expect(page.getByRole('listitem').filter({ hasText: 'Garden hop malt' })).toBeVisible();
    await expectNoAxeViolations(page);

    await page.goto(`/#/recipes/${recipeId}`);
    await page.getByRole('searchbox', { name: 'Search the library: Fermentables' }).fill('Garden');
    await expect(page.getByRole('button', { name: /Garden hop malt/ })).toBeVisible();
    await expectNoAxeViolations(page, '.recipe-line-editor');
  });
}
