import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listFinishedProducts, listPurchaseItems, listWarehouses } from './tradeSettingsApi';
import { TradeSettingsScreen } from './TradeSettingsScreen';

vi.mock('./tradeSettingsApi', () => ({
  listPurchaseItems: vi.fn(),
  listWarehouses: vi.fn(),
  listFinishedProducts: vi.fn(),
}));

function renderScreen(canViewSales = true) {
  return render(
    <TradeSettingsScreen
      workspaceId="ws-1"
      canViewPurchase
      canSeeCost
      canViewSales={canViewSales}
    />,
  );
}

function openList(label: string) {
  act(() => {
    screen.getByRole('button', { name: label }).click();
  });
}

beforeEach(() => {
  window.localStorage.setItem('demleme.locale', 'en');
  window.sessionStorage.clear();
  vi.resetAllMocks();
  vi.mocked(listPurchaseItems).mockResolvedValue({ items: [], next_cursor: null });
  vi.mocked(listWarehouses).mockResolvedValue({ items: [], next_cursor: null });
  vi.mocked(listFinishedProducts).mockResolvedValue({ items: [], next_cursor: null });
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('TradeSettingsScreen', () => {
  it('TradeSettingsScreen opens the purchase item list first', async () => {
    renderScreen();

    expect(
      await screen.findByText(
        'Read the purchase items, the warehouses and the finished product cards here.',
      ),
    ).toBeInTheDocument();
    expect(listPurchaseItems).toHaveBeenCalledWith('ws-1', expect.any(AbortSignal));
    expect(listWarehouses).not.toHaveBeenCalled();
    expect(listFinishedProducts).not.toHaveBeenCalled();
  });

  it('TradeSettingsScreen reads the finished products after the list button', async () => {
    renderScreen();

    openList('Finished products');

    expect(await screen.findByRole('region', { name: 'Finished products' })).toBeInTheDocument();
    expect(listFinishedProducts).toHaveBeenCalledWith('ws-1', expect.any(AbortSignal));
  });

  it('TradeSettingsScreen reads the warehouses after the list button', async () => {
    renderScreen();

    openList('Warehouses');

    expect(await screen.findByRole('region', { name: 'Warehouses' })).toBeInTheDocument();
    expect(listWarehouses).toHaveBeenCalledWith('ws-1', expect.any(AbortSignal));
  });

  it('TradeSettingsScreen writes the list labels in the Turkish locale', () => {
    window.localStorage.setItem('demleme.locale', 'tr');

    renderScreen();

    expect(screen.getByRole('button', { name: 'Satın alma kalemleri' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Depolar' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Mamul kartları' })).toBeInTheDocument();
  });

  it('TradeSettingsScreen shows the permission view of one closed list', async () => {
    renderScreen(false);

    openList('Finished products');

    expect(await screen.findByRole('region', { name: 'Finished products' })).toBeInTheDocument();
    expect(screen.getByText('This section is closed')).toBeInTheDocument();
    expect(listFinishedProducts).not.toHaveBeenCalled();
  });
});
