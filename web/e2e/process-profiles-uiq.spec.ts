import { expect, test } from '@playwright/test';
import { api, expectNoAxeViolations, screens, setup } from './stage3';

// T3.12: a changed profile shows in the recipe calculation; the history restore works.
const recipeId = '0192f1c0-7a3b-7000-8000-000000000001';
const versionId = '0192f1c0-7a3b-7000-8000-000000000002';
const profile = {
  id: 'm1',
  name: 'High step mash',
  version: 4,
  steps: [{ kind: 'infusion', temp_c: 69, time_min: 45, ramp_min: 0 }],
};

for (const screen of screens) {
  test(`T3.12 a mash profile changes the calculation (${screen.width}px, ${screen.theme})`, async ({
    page,
  }) => {
    let draft: Record<string, unknown> = {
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
    await setup(page, screen, (path, method, request) => {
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
      if (path === `${api}/mash-profiles`) {
        return { json: { items: [profile], next_cursor: null } };
      }
      if (path === `${api}/recipe-versions/${versionId}/calculate`) {
        return { json: { fg_sg: draft.mash_snapshot ? 1.016 : 1.011 } };
      }
      if (path === `${api}/recipe-versions/${versionId}`) {
        if (method === 'PATCH') {
          draft = { ...draft, ...(request.postDataJSON() as object), version: 4 };
        }
        return { json: draft, headers: { etag: `"${String(draft.version)}"` } };
      }
      if (path.endsWith('/style-fit') || path.endsWith('/cost')) {
        return { status: 404, json: { code: 'not_found' } };
      }
      return undefined;
    });
    await page.goto(`/#/recipes/${recipeId}`);
    const profiles = page.getByRole('region', { name: 'Process profiles' });
    await profiles.getByRole('combobox', { name: 'Mash profile' }).selectOption('m1');
    await profiles.getByRole('button', { name: 'Apply: Mash profile' }).click();
    await expect(profiles).toContainText('In the recipe: High step mash');
    await expectNoAxeViolations(page, '.profile-snapshots');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    const calculate = page.getByRole('button', { name: 'Calculate', exact: true });
    await expect(calculate).toBeEnabled();
    await calculate.click();
    await expect(page.getByRole('main')).toContainText('1.016');
  });

  test(`T3.12 mash profile history restore (${screen.width}px, ${screen.theme})`, async ({
    page,
  }) => {
    const restores: string[] = [];
    await setup(page, screen, (path, method) => {
      if (path === `${api}/mash-profiles`) {
        return { json: { items: [profile], next_cursor: null } };
      }
      if (path === `${api}/mash-profiles/m1/history`) {
        return {
          json: {
            items: [
              {
                id: 'h1',
                created_at: '2026-12-01T10:00:00Z',
                created_by: null,
                record_version: 3,
                previous_value: { name: 'Single infusion' },
              },
            ],
            next_cursor: null,
          },
        };
      }
      if (path === `${api}/mash-profiles/m1/history/h1/restore` && method === 'POST') {
        restores.push(path);
        return { json: { ...profile, name: 'Single infusion', version: 5 } };
      }
      return undefined;
    });
    await page.goto('/#/recipes/mash');
    await page.getByRole('button', { name: 'High step mash' }).click();
    await page.getByRole('button', { name: 'Change history' }).click();
    await page.getByRole('button', { name: /^Restore: Version 3/ }).click();
    await expect(page.getByRole('heading', { name: 'Single infusion' })).toBeVisible();
    expect(restores).toHaveLength(1);
    await expectNoAxeViolations(page, '.mash-screen');
  });
}
