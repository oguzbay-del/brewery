import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listBatches: vi.fn(),
  getBatchSummary: vi.fn(),
  updateTastingNote: vi.fn(),
  TASTING_NOTE_MAX: 4000,
}));
vi.mock('./api', () => api);
vi.mock('./brew-day/api', () => ({
  listBrewDaySteps: vi.fn(),
  getBrewDayPackage: vi.fn(),
  updateBrewDayStep: vi.fn(),
}));
vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

import { NavigationProfileStub, type NavigationProfile } from '../shell/NavigationProfile';
import { matchScreenRoute } from '../shell/screenRoutes';
import BatchListScreen from './BatchListScreen';

beforeEach(() => {
  api.listBatches.mockResolvedValue({
    items: [{ id: 'batch-1', name: 'House IPA', code: 'B-0001', stage: 'brewing' }],
    next_cursor: null,
  });
  api.getBatchSummary.mockResolvedValue({
    plan: { volume_l: 20 },
    actual: { volume_l: 19.5 },
    steps: { done: 3, total: 7, items: [] },
  });
});

afterEach(() => {
  cleanup();
  api.listBatches.mockReset();
  api.getBatchSummary.mockReset();
});

async function openSummary(profile: NavigationProfile) {
  render(
    <NavigationProfileStub profile={profile}>
      <BatchListScreen workspaceId="ws-1" />
    </NavigationProfileStub>,
  );
  fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
  await screen.findByText('3 / 7');
}

describe('batch summary links', () => {
  it('links the batch to its quality and release screen in Business mode', async () => {
    await openSummary({ mode: 'business', permissions: [] });
    const link = screen.getByRole('link', { name: 'Quality and release' });
    expect(link).toHaveAttribute('href', '#/batches/batch-1/quality');
    expect(matchScreenRoute(link.getAttribute('href') ?? '')?.route.key).toBe('E21');
  });

  it('shows no quality link in Home mode', async () => {
    await openSummary({ mode: 'home', permissions: [] });
    expect(screen.queryByRole('link', { name: 'Quality and release' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Fermentation readings' })).toBeInTheDocument();
  });
});
