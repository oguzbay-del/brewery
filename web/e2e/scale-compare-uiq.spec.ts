import { expect, test } from '@playwright/test';
import { api, expectNoAxeViolations, screens, setup } from './stage3';

// T3.14: the scale preview does not save; the comparison shows the differences of the API.
const versionId = '0192f1c0-7a3b-7000-8000-000000000002';
const otherId = '0192f1c0-7a3b-7000-8000-000000000003';
const malt = { name: 'Pale malt', amount_kg: 4.5 };

for (const screen of screens) {
  test(`T3.14 scale preview does not save (${screen.width}px, ${screen.theme})`, async ({
    page,
  }) => {
    const writes: string[] = [];
    await setup(page, screen, (path, method) => {
      if (method !== 'GET') writes.push(`${method} ${path}`);
      if (path === `${api}/recipe-versions/${versionId}/scale`) {
        return {
          json: { factor: 2, batch_volume_l: 40, fermentables: [{ ...malt, amount_kg: 9 }] },
        };
      }
      if (path === `${api}/recipe-versions/${versionId}`) {
        return {
          json: {
            id: versionId,
            status: 'draft',
            version: 1,
            batch_volume_l: 20,
            fermentables: [malt],
          },
          headers: { etag: '"1"' },
        };
      }
      return undefined;
    });
    await page.goto(`/#/recipes/${versionId}/scale`);
    await page
      .getByRole('main')
      .getByRole('textbox', { name: /factor/i })
      .fill('2');
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await expect(page.getByRole('main')).toContainText('9 kg');
    expect(writes).toEqual([`POST ${api}/recipe-versions/${versionId}/scale`]);
    await expectNoAxeViolations(page);
  });

  test(`T3.14 compare shows the API differences (${screen.width}px, ${screen.theme})`, async ({
    page,
  }) => {
    await setup(page, screen, (path) => {
      if (path === `${api}/recipe-versions/${versionId}/compare/${otherId}`) {
        return {
          json: {
            a: { id: versionId, recipe_id: 'r1', number: 1 },
            b: { id: otherId, recipe_id: 'r1', number: 2 },
            fields: [{ field: 'batch_volume_l', a: 20, b: 40 }],
            lines: {},
            summary: [{ field: 'ibu', a: 31, b: 47 }],
          },
        };
      }
      return undefined;
    });
    await page.goto(`/#/recipes/compare?versionId=${versionId}&otherVersionId=${otherId}`);
    const main = page.getByRole('main');
    await expect(main).toContainText('Version 2');
    await expect(main).toContainText('40');
    await expect(main).toContainText('47');
    await expectNoAxeViolations(page);
  });
}
