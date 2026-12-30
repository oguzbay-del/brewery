import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listFinishedProducts } from './tradeSettingsApi';
import { FinishedProductsScreen } from './FinishedProductsScreen';

vi.mock('./tradeSettingsApi', () => ({
  listPurchaseItems: vi.fn(),
  listWarehouses: vi.fn(),
  listFinishedProducts: vi.fn(),
}));

const PRODUCT = {
  id: 'fp-1',
  sku: 'MML-033',
  name: 'Session ale 33 cl',
  unit: 'bottle',
  package_type: 'bottle-33',
  is_active: true,
};

function renderScreen(canView = true) {
  return render(<FinishedProductsScreen workspaceId="ws-1" canView={canView} />);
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

describe('FinishedProductsScreen', () => {
  it('FinishedProductsScreen shows the loading view first', () => {
    vi.mocked(listFinishedProducts).mockReturnValue(new Promise(() => {}));

    renderScreen();

    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(listFinishedProducts).toHaveBeenCalledWith('ws-1', expect.any(AbortSignal));
  });

  it('FinishedProductsScreen shows the finished product records', async () => {
    vi.mocked(listFinishedProducts).mockResolvedValue({ items: [PRODUCT], next_cursor: null });

    renderScreen();

    expect(await screen.findByText('MML-033')).toBeInTheDocument();
    expect(screen.getByText('Session ale 33 cl')).toBeInTheDocument();
    expect(screen.getByText('bottle-33')).toBeInTheDocument();
  });

  it('FinishedProductsScreen fills a missing package type with the empty value', async () => {
    vi.mocked(listFinishedProducts).mockResolvedValue({
      items: [{ ...PRODUCT, package_type: null }],
      next_cursor: null,
    });

    renderScreen();

    expect(await screen.findByText('MML-033')).toBeInTheDocument();
    expect(screen.getByText('—')).toBeInTheDocument();
  });

  it('FinishedProductsScreen shows the empty view when the list has no record', async () => {
    vi.mocked(listFinishedProducts).mockResolvedValue({ items: [], next_cursor: null });

    renderScreen();

    expect(await screen.findByText('No records')).toBeInTheDocument();
  });

  it('FinishedProductsScreen shows the error view and reads again after the retry', async () => {
    vi.mocked(listFinishedProducts)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ items: [PRODUCT], next_cursor: null });

    renderScreen();

    expect(await screen.findByText('The data did not load')).toBeInTheDocument();
    screen.getByRole('button', { name: 'Try again' }).click();

    expect(await screen.findByText('MML-033')).toBeInTheDocument();
    expect(listFinishedProducts).toHaveBeenCalledTimes(2);
  });

  it('FinishedProductsScreen keeps the records that the search text matches', async () => {
    vi.mocked(listFinishedProducts).mockResolvedValue({
      items: [
        PRODUCT,
        {
          id: 'fp-2',
          sku: 'MML-050',
          name: 'Porter 50 cl',
          unit: 'bottle',
          package_type: 'bottle-50',
          is_active: false,
        },
      ],
      next_cursor: null,
    });

    renderScreen();

    expect(await screen.findByText('Session ale 33 cl')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: '050' } });

    expect(screen.queryByText('Session ale 33 cl')).not.toBeInTheDocument();
    expect(screen.getByText('Porter 50 cl')).toBeInTheDocument();
    expect(screen.getByText('Inactive')).toBeInTheDocument();
  });

  it('FinishedProductsScreen sends no request without the read permission', () => {
    renderScreen(false);

    expect(screen.getByText('This section is closed')).toBeInTheDocument();
    expect(listFinishedProducts).not.toHaveBeenCalled();
  });
});
