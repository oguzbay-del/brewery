import { expect, test } from '@playwright/test';
import { api, expectNoAxeViolations, screens, setup } from './stage3';

// T3.22: the backward plan gives the brew date from the target date.
for (const screen of screens) {
  test(`T3.22 backward plan gives the brew date (${screen.width}px, ${screen.theme})`, async ({
    page,
  }) => {
    const bodies: unknown[] = [];
    await setup(page, screen, (path, method, request) => {
      if (path === `${api}/recipes`) {
        return {
          json: {
            items: [{ id: 'r1', name: 'Pale ale', approved_version_id: 'v1', version: 1 }],
            next_cursor: null,
          },
        };
      }
      if (path === `${api}/calendar/backward-plan` && method === 'POST') {
        bodies.push(request.postDataJSON());
        return {
          json: {
            brew_date: '2027-03-01',
            ready_date: '2027-04-05',
            fermentation_days: 14,
            conditioning_days: 21,
            stages: [],
          },
        };
      }
      return undefined;
    });
    await page.goto('/#/calendar');
    const main = page.getByRole('main');
    await main.getByRole('combobox', { name: 'Recipe' }).selectOption('v1');
    await main.getByLabel('Ready date').fill('2027-04-05');
    await main.getByRole('button', { name: 'Plan', exact: true }).click();
    await expect(main.getByText('Brew date')).toBeVisible();
    await expect(main.getByText(/Mar.*2027|2027-03-01|1 Mar/)).toBeVisible();
    expect(bodies).toEqual([{ recipe_version_id: 'v1', ready_date: '2027-04-05' }]);
    await expectNoAxeViolations(page);
  });
}
