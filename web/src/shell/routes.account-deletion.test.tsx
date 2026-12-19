import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

vi.mock('../screens/e48', () => ({
  E48Route: () => <h1>Account deletion screen</h1>,
}));

import { ACCOUNT_DELETION_HASH, RouteContent } from './routes';
import type { ShellLabels } from './AppShell';

afterEach(() => {
  cleanup();
  window.location.hash = '';
});

describe('RouteContent account deletion', () => {
  it('renders the account deletion screen at its hash without a module gate', async () => {
    window.location.hash = ACCOUNT_DELETION_HASH;
    render(<RouteContent labels={{} as ShellLabels} />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Account deletion screen' }),
    ).toBeTruthy();
  });
});
