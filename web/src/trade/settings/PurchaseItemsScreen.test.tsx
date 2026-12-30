import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listPurchaseItems } from './tradeSettingsApi';
import { PurchaseItemsScreen } from './PurchaseItemsScreen';

vi.mock('./tradeSettingsApi', () => ({
  listPurchaseItems: vi.fn(),
  listWarehouses: vi.fn(),
  listFinishedProducts: vi.fn(),
}));

const ITEM = {
  id: 'item-1',
  code: 'HAM-1',
  name: 'Base malt',
  unit: 'kg',
  unit_cost: '12.5',
  currency: 'TRY',
  is_active: true,
};

function renderScreen(canView = true, canSeeCost = true) {
  return render(
    <PurchaseItemsScreen workspaceId="ws-1" canView={canView} canSeeCost={canSeeCost} />,
  );
}

beforeEach(() => {
  window.localStorage.setItem('demleme.locale', 'en');
  window.sessionStorage.clear();
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('PurchaseItemsScreen', () => {
  it('PurchaseItemsScreen shows the loading view first', () => {
    vi.mocked(listPurchaseItems).mockReturnValue(new Promise(() => {}));

    renderScreen();

    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(listPurchaseItems).toHaveBeenCalledWith('ws-1', expect.any(AbortSignal));
  });

  it('PurchaseItemsScreen shows the purchase cost when the user may see cost', async () => {
    vi.mocked(listPurchaseItems).mockResolvedValue({ items: [ITEM], next_cursor: null });

    renderScreen();

    expect(await screen.findByText('HAM-1')).toBeInTheDocument();
    expect(screen.getByText('Base malt')).toBeInTheDocument();
    expect(screen.getByText('12.5')).toBeInTheDocument();
  });

  it('PurchaseItemsScreen keeps the cost value out without cost.view', async () => {
    vi.mocked(listPurchaseItems).mockResolvedValue({ items: [ITEM], next_cursor: null });

    renderScreen(true, false);

    expect(await screen.findByText('HAM-1')).toBeInTheDocument();
    expect(screen.queryByText('Unit cost')).not.toBeInTheDocument();
    expect(screen.queryByText('12.5')).not.toBeInTheDocument();
    expect(screen.getByText('A cost permission is needed to see the price.')).toBeInTheDocument();
  });

  it('PurchaseItemsScreen fills a missing cost with the empty value', async () => {
    vi.mocked(listPurchaseItems).mockResolvedValue({
      items: [{ ...ITEM, unit_cost: null }],
      next_cursor: null,
    });

    renderScreen();

    expect(await screen.findByText('HAM-1')).toBeInTheDocument();
    expect(screen.getAllByText('—')).toHaveLength(1);
  });

  it('PurchaseItemsScreen shows the empty view when the list has no record', async () => {
    vi.mocked(listPurchaseItems).mockResolvedValue({ items: [], next_cursor: null });

    renderScreen();

    expect(await screen.findByText('No records')).toBeInTheDocument();
    expect(screen.getByText('This list has no record to show.')).toBeInTheDocument();
  });

  it('PurchaseItemsScreen reads the list again after a failed read', async () => {
    vi.mocked(listPurchaseItems)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ items: [ITEM], next_cursor: null });

    renderScreen();

    expect(await screen.findByText('The data did not load')).toBeInTheDocument();
    screen.getByRole('button', { name: 'Try again' }).click();

    expect(await screen.findByText('HAM-1')).toBeInTheDocument();
    expect(listPurchaseItems).toHaveBeenCalledTimes(2);
  });

  it('PurchaseItemsScreen sends no request without the read permission', () => {
    renderScreen(false);

    expect(screen.getByText('This section is closed')).toBeInTheDocument();
    expect(screen.getByText('A trade permission is needed to read this list.')).toBeInTheDocument();
    expect(listPurchaseItems).not.toHaveBeenCalled();
  });

  it('PurchaseItemsScreen writes Turkish text in the Turkish locale', async () => {
    window.localStorage.setItem('demleme.locale', 'tr');
    vi.mocked(listPurchaseItems).mockResolvedValue({
      items: [{ ...ITEM, is_active: false }],
      next_cursor: null,
    });

    renderScreen();

    expect(await screen.findByText('Pasif')).toBeInTheDocument();
    expect(screen.getByText('Birim maliyet')).toBeInTheDocument();
  });

  it('PurchaseItemsScreen keeps the records that the search text matches', async () => {
    vi.mocked(listPurchaseItems).mockResolvedValue({
      items: [
        { ...ITEM, id: 'item-1', code: 'HAM-1', name: 'Base malt' },
        { ...ITEM, id: 'item-2', code: 'HOP-2', name: 'Aroma hop', is_active: false },
      ],
      next_cursor: null,
    });

    renderScreen();

    expect(await screen.findByText('Base malt')).toBeInTheDocument();
    expect(screen.getByText('Aroma hop')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'hop' } });

    expect(screen.queryByText('Base malt')).not.toBeInTheDocument();
    expect(screen.getByText('Aroma hop')).toBeInTheDocument();
  });

  it('PurchaseItemsScreen shows the empty view when the search text matches no record', async () => {
    vi.mocked(listPurchaseItems).mockResolvedValue({ items: [ITEM], next_cursor: null });

    renderScreen();

    fireEvent.change(await screen.findByRole('searchbox'), {
      target: { value: 'no such code' },
    });

    expect(screen.getByText('No records')).toBeInTheDocument();
    expect(listPurchaseItems).toHaveBeenCalledTimes(1);
  });
});
