import { expect, test } from '@playwright/test';
import { api, expectNoAxeViolations, screens, setup } from './stage3';

// T3.10: the "how calculated" panel and the style guide comparison of the editor.
const recipeId = '0192f1c0-7a3b-7000-8000-000000000001';
const versionId = '0192f1c0-7a3b-7000-8000-000000000002';

const draft = {
  id: versionId,
  recipe_id: recipeId,
  version: 3,
  version_number: 1,
  number: 1,
  status: 'draft',
  style_id: 's1',
  kind: 'all_grain',
  batch_volume_l: 20,
  fermentables: [],
  hops: [],
  yeasts: [],
  miscs: [],
  water_additions: [],
};

for (const screen of screens) {
  test(`T3.10 explanation shows the API values (${screen.width}px, ${screen.theme})`, async ({
    page,
  }) => {
    await setup(page, screen, (path) => {
      if (path === `${api}/recipe-versions/${versionId}/calculation-explanation`) {
        return {
          json: {
            engine_version: 'engine-9.9',
            schema_version: 1,
            source: 'engine',
            metrics: [
              {
                metric: 'ibu',
                value: 41.7,
                unit: 'IBU',
                precision: 1,
                formula_name: 'Tinseth',
                formula_id: 'B-IBU',
                inputs: [],
              },
            ],
          },
        };
      }
      return undefined;
    });
    await page.goto(`/#/recipes/${versionId}/explanation`);
    await expect(page.getByRole('main')).toContainText('41.7');
    await expect(page.getByRole('main')).toContainText('engine-9.9');
    await expectNoAxeViolations(page);
  });

  test(`T3.10 style range marks values out of range (${screen.width}px, ${screen.theme})`, async ({
    page,
  }) => {
    await setup(page, screen, (path) => {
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
      if (path === `${api}/recipes/${recipeId}/style-fit`) {
        return {
          json: {
            style_id: 's1',
            recipe_version_id: versionId,
            overall_within_count: 1,
            metrics: [
              { key: 'ibu', value: 61, min: 30, max: 50, status: 'above' },
              { key: 'og', value: 1.05, min: 1.045, max: 1.06, status: 'within' },
            ],
          },
        };
      }
      if (path.endsWith('/cost')) return { status: 404, json: { code: 'not_found' } };
      return undefined;
    });
    await page.goto(`/#/recipes/${recipeId}`);
    const trigger = page.getByRole('button', { name: 'Style ranges' });
    if (screen.width === 400) await trigger.click();
    const above = page.locator('.e02__style-row[data-status="above"]');
    await expect(above).toContainText('61');
    await expect(above).toContainText(/above/i);
    await expect(page.locator('.e02__style-row[data-status="within"]')).toContainText('1.050');
    await expectNoAxeViolations(page, screen.width === 400 ? '[role="dialog"]' : 'main');
  });
}
