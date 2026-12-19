import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

import { RouteContent } from './routes';
import type { ShellLabels } from './AppShell';

afterEach(() => {
  cleanup();
  window.location.hash = '';
});

describe('RouteContent /signin', () => {
  it('renders the sign-in screen at #/signin without a workspace', async () => {
    window.location.hash = '#/signin';
    render(<RouteContent labels={{} as ShellLabels} />);
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Sign in with email' }),
    ).toBeTruthy();
    expect(screen.getByLabelText('Email address')).toBeTruthy();
  });
});
