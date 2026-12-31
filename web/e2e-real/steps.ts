// Steps that the specs of this suite share. Each one drives the real user interface.
import { randomUUID } from 'node:crypto';
import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { signInLink } from './mailpit';

/** A new user signs in with the e-mailed link. */
export async function signIn(page: Page, request: APIRequestContext): Promise<void> {
  const email = `e2e-web-${randomUUID()}@example.test`;
  await page.goto('/#/signin');
  await page.getByLabel('Email address').fill(email);
  await page.getByRole('button', { name: 'Send link' }).click();
  await expect(page.getByText('Link sent')).toBeVisible();

  await page.goto(await signInLink(request, email));
  await expect(page.getByText('You are signed in.')).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
}

/** First open: a Home workspace and one equipment profile. */
export async function setUpWorkspace(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Set up your workspace' })).toBeVisible();
  await page.getByLabel('Workspace name').fill('E2E Home Flow');
  await expect(page.getByRole('radio', { name: /At home/ })).toBeChecked();
  await page.getByRole('button', { name: 'Create workspace' }).click();

  const wizard = page.getByRole('group', { name: 'New equipment' });
  await wizard.getByLabel('Name').fill('E2E Kettle');
  await wizard.getByRole('button', { name: 'Create equipment' }).click();
  await expect(page).toHaveURL(/#\/recipes$/);
}

/** The recipe wizard, from the recipe list to the draft of the new recipe. */
export async function makeDraft(page: Page, name: string): Promise<void> {
  await page.getByRole('link', { name: 'New recipe' }).click();
  const wizard = page.getByRole('form', { name: 'Recipe wizard' });
  const next = wizard.getByRole('button', { name: 'Next' });

  await wizard.getByRole('combobox', { name: 'Type and method' }).selectOption('all_grain');
  await next.click();
  await wizard.getByLabel('Equipment profile').selectOption({ label: 'E2E Kettle' });
  await next.click();
  await expect(wizard.getByRole('heading', { name: 'Style' })).toBeVisible();
  // A new database has no style guide. With one, the wizard requires a style.
  const guide = wizard.getByLabel('Style guide');
  if (await guide.isVisible()) {
    await guide.selectOption({ index: 1 });
    await wizard.getByLabel('Style', { exact: true }).selectOption({ index: 1 });
  }
  await next.click();
  await wizard.getByLabel('Batch volume').fill('20');
  await next.click();
  await wizard.getByLabel('Recipe name').fill(name);
  await wizard.getByRole('button', { name: 'Create draft' }).click();
  await expect(page).toHaveURL(/#\/recipes\/[0-9a-f-]{36}$/);
}

/** Adds the first library match to a section of the draft editor and returns the new line. */
export async function addFromLibrary(page: Page, section: string, query: string): Promise<Locator> {
  const lines = page.getByRole('region', { name: 'Ingredients' });
  await lines.getByRole('searchbox', { name: `Search the library: ${section}` }).fill(query);
  await lines
    .getByRole('button', { name: new RegExp(query) })
    .first()
    .click();
  return lines.getByRole('group', { name: `${section}, line 1` });
}
