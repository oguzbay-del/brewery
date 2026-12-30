import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceProvider } from '../../workspace/WorkspaceProvider';
import { listPurchaseItems, listWarehouses } from './tradeSettingsApi';
import { TradeSettingsRoute } from './TradeSettingsRoute';

vi.mock('./tradeSettingsApi', () => ({
  listPurchaseItems: vi.fn(),
  listWarehouses: vi.fn(),
  listFinishedProducts: vi.fn(),
}));

function sessionResponse(workspaceId: string) {
  return new Response(JSON.stringify({ workspaces: [{ id: workspaceId }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderRoute() {
  return render(
    <WorkspaceProvider>
      <TradeSettingsRoute canViewPurchase canSeeCost canViewSales />
    </WorkspaceProvider>,
  );
}

beforeEach(() => {
  window.localStorage.setItem('demleme.locale', 'en');
  window.sessionStorage.clear();
  vi.resetAllMocks();
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(sessionResponse('ws-7'))),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('TradeSettingsRoute', () => {
  it('TradeSettingsRoute reads the purchase items of the ready workspace', async () => {
    vi.mocked(listPurchaseItems).mockResolvedValue({
      items: [
        {
          id: 'item-1',
          code: 'HAM-1',
          name: 'Base malt',
          unit: 'kg',
          unit_cost: '12.5',
          currency: 'TRY',
          is_active: true,
        },
      ],
      next_cursor: null,
    });

    renderRoute();

    expect(await screen.findByText('HAM-1')).toBeInTheDocument();
    expect(listPurchaseItems).toHaveBeenCalledWith('ws-7', expect.any(AbortSignal));
  });

  it('TradeSettingsRoute opens the warehouse list on the list button', async () => {
    vi.mocked(listPurchaseItems).mockResolvedValue({ items: [], next_cursor: null });
    vi.mocked(listWarehouses).mockResolvedValue({
      items: [
        {
          id: 'wh-1',
          code: 'DEPO-1',
          name: 'Main store',
          kind: 'finished',
          is_default: false,
          is_active: true,
        },
      ],
      next_cursor: null,
    });

    renderRoute();

    await screen.findByRole('button', { name: 'Warehouses' });
    screen.getByRole('button', { name: 'Warehouses' }).click();

    expect(await screen.findByText('Main store')).toBeInTheDocument();
    expect(listWarehouses).toHaveBeenCalledWith('ws-7', expect.any(AbortSignal));
  });

  it('TradeSettingsRoute shows the loading view while the workspace loads', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    );

    renderRoute();

    expect(screen.getByText('Loading…')).toBeInTheDocument();
    expect(listPurchaseItems).not.toHaveBeenCalled();
  });

  it('TradeSettingsRoute shows the permission view without trade permissions', async () => {
    render(
      <WorkspaceProvider>
        <TradeSettingsRoute />
      </WorkspaceProvider>,
    );

    expect(await screen.findByText('This section is closed')).toBeInTheDocument();
    expect(listPurchaseItems).not.toHaveBeenCalled();
  });
});
