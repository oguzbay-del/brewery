import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listWarehouses } from './tradeSettingsApi';
import { WarehousesScreen } from './WarehousesScreen';

vi.mock('./tradeSettingsApi', () => ({
  listPurchaseItems: vi.fn(),
  listWarehouses: vi.fn(),
  listFinishedProducts: vi.fn(),
}));

const WAREHOUSE = {
  id: 'wh-1',
  code: 'DEPO-1',
  name: 'Main store',
  kind: 'raw',
  is_default: true,
  is_active: true,
};

function renderScreen(canView = true) {
  return render(<WarehousesScreen workspaceId="ws-1" canView={canView} />);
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

describe('WarehousesScreen', () => {
  it('WarehousesScreen shows the loading view first', () => {
    vi.mocked(listWarehouses).mockReturnValue(new Promise(() => {}));

    renderScreen();

    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(listWarehouses).toHaveBeenCalledWith('ws-1', expect.any(AbortSignal));
  });

  it('WarehousesScreen writes the warehouse kind in the locale of the user', async () => {
    vi.mocked(listWarehouses).mockResolvedValue({ items: [WAREHOUSE], next_cursor: null });

    renderScreen();

    expect(await screen.findByText('DEPO-1')).toBeInTheDocument();
    expect(screen.getByText('Raw material')).toBeInTheDocument();
    expect(screen.getByText('Yes')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
  });

  it('WarehousesScreen shows a kind code that the text module does not know', async () => {
    vi.mocked(listWarehouses).mockResolvedValue({
      items: [{ ...WAREHOUSE, kind: 'quarantine', is_default: false }],
      next_cursor: null,
    });

    renderScreen();

    expect(await screen.findByText('quarantine')).toBeInTheDocument();
    expect(screen.getByText('No')).toBeInTheDocument();
  });

  it('WarehousesScreen shows the empty view when the list has no record', async () => {
    vi.mocked(listWarehouses).mockResolvedValue({ items: [], next_cursor: null });

    renderScreen();

    expect(await screen.findByText('No records')).toBeInTheDocument();
  });

  it('WarehousesScreen shows the error view and reads again after the retry', async () => {
    vi.mocked(listWarehouses)
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce({ items: [WAREHOUSE], next_cursor: null });

    renderScreen();

    expect(await screen.findByText('The data did not load')).toBeInTheDocument();
    screen.getByRole('button', { name: 'Try again' }).click();

    expect(await screen.findByText('Main store')).toBeInTheDocument();
  });

  it('WarehousesScreen keeps the records that the search text matches', async () => {
    vi.mocked(listWarehouses).mockResolvedValue({
      items: [
        WAREHOUSE,
        {
          id: 'wh-2',
          code: 'DEPO-2',
          name: 'Cold room',
          kind: 'finished',
          is_default: false,
          is_active: false,
        },
      ],
      next_cursor: null,
    });

    renderScreen();

    expect(await screen.findByText('Main store')).toBeInTheDocument();

    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'cold' } });

    expect(screen.queryByText('Main store')).not.toBeInTheDocument();
    expect(screen.getByText('Cold room')).toBeInTheDocument();
    expect(screen.getByText('Inactive')).toBeInTheDocument();
  });

  it('WarehousesScreen sends no request without the read permission', () => {
    renderScreen(false);

    expect(screen.getByText('This section is closed')).toBeInTheDocument();
    expect(listWarehouses).not.toHaveBeenCalled();
  });

  it('WarehousesScreen writes Turkish text in the Turkish locale', async () => {
    window.localStorage.setItem('demleme.locale', 'tr');
    vi.mocked(listWarehouses).mockResolvedValue({
      items: [{ ...WAREHOUSE, kind: 'finished', is_default: false }],
      next_cursor: null,
    });

    renderScreen();

    expect(await screen.findByText('Mamul')).toBeInTheDocument();
    expect(screen.getByText('Hayır')).toBeInTheDocument();
  });
});
