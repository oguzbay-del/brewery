import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NavigationProfileStub } from '../../shell/NavigationProfile';
import { WorkspaceProvider } from '../../workspace/WorkspaceProvider';
import { listFinishedProducts, listPurchaseItems } from './tradeSettingsApi';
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

function renderRoute(permissions: string[]) {
  return render(
    <WorkspaceProvider>
      <NavigationProfileStub profile={{ mode: 'business', permissions }}>
        <TradeSettingsRoute />
      </NavigationProfileStub>
    </WorkspaceProvider>,
  );
}

beforeEach(() => {
  window.localStorage.setItem('demleme.locale', 'en');
  window.sessionStorage.clear();
  vi.resetAllMocks();
  vi.mocked(listPurchaseItems).mockResolvedValue({ items: [], next_cursor: null });
  vi.mocked(listFinishedProducts).mockResolvedValue({ items: [], next_cursor: null });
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
  it('reads the purchase items of the ready workspace', async () => {
    renderRoute(['purchasing.view', 'sales.view']);

    expect(await screen.findByText('No records')).toBeInTheDocument();
    expect(listPurchaseItems).toHaveBeenCalledWith('ws-7', expect.any(AbortSignal));
  });

  it('opens the finished products for a member with sales.view only', async () => {
    renderRoute(['sales.view']);

    expect(await screen.findByRole('region', { name: 'Finished products' })).toBeInTheDocument();
    expect(listPurchaseItems).not.toHaveBeenCalled();
  });

  it('shows the permission view without trade permissions', async () => {
    renderRoute([]);

    expect(await screen.findByText('This section is closed')).toBeInTheDocument();
    expect(listPurchaseItems).not.toHaveBeenCalled();
    expect(listFinishedProducts).not.toHaveBeenCalled();
  });
});
