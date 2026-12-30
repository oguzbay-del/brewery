import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceProvider } from '../../workspace/WorkspaceProvider';
import { TRADE_SETTINGS_ROUTE_META } from './tradeSettingsRouteMeta';
import { listFinishedProducts, listPurchaseItems, listWarehouses } from './tradeSettingsApi';
import {
  canOpenTradeSettings,
  tradeSettingsRoutes,
  type PermissionCheck,
} from './tradeSettingsRoutes';
import { tradeSettingsText } from './texts';

vi.mock('./tradeSettingsApi', () => ({
  listPurchaseItems: vi.fn(),
  listWarehouses: vi.fn(),
  listFinishedProducts: vi.fn(),
}));

function withPermissions(granted: string[]): PermissionCheck {
  return (permission: string) => granted.includes(permission);
}

function sessionResponse(workspaceId: string) {
  return new Response(JSON.stringify({ workspaces: [{ id: workspaceId }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderEntry(granted: string[]) {
  const descriptor = tradeSettingsRoutes(withPermissions(granted))[0];
  const node = descriptor === undefined ? null : descriptor.render();
  return render(<WorkspaceProvider>{node}</WorkspaceProvider>);
}

beforeEach(() => {
  window.localStorage.setItem('demleme.locale', 'en');
  window.sessionStorage.clear();
  vi.resetAllMocks();
  // Every list answers with an empty page, so a read always returns a promise.
  vi.mocked(listPurchaseItems).mockResolvedValue({ items: [], next_cursor: null });
  vi.mocked(listWarehouses).mockResolvedValue({ items: [], next_cursor: null });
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

describe('tradeSettingsRoutes', () => {
  it('the route table entry stays out without purchasing.view', () => {
    expect(tradeSettingsRoutes(withPermissions(['cost.view']))).toHaveLength(0);
    expect(canOpenTradeSettings(withPermissions([]))).toBe(false);
  });

  it('the route table entry names the path, the mode and the navigation label', () => {
    const routes = tradeSettingsRoutes(withPermissions(['purchasing.view']));

    expect(routes).toHaveLength(1);
    expect(routes[0]?.path).toBe(TRADE_SETTINGS_ROUTE_META.path);
    expect(routes[0]?.path).toBe('/trade/settings');
    expect(routes[0]?.modes).toEqual(['business']);
    expect(routes[0]?.permission).toBe('purchasing.view');
    expect(routes[0]?.navLabelKey).toBe('ui.trade.settings.title');
  });

  it('canOpenTradeSettings is true for a member with the purchase permission', () => {
    expect(canOpenTradeSettings(withPermissions(['purchasing.view']))).toBe(true);
  });

  it('the entry builds the screen with the three list buttons', async () => {
    const texts = tradeSettingsText('en');

    renderEntry(['purchasing.view', 'cost.view']);

    expect(
      await screen.findByRole('button', { name: texts.tabs.purchaseItems }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: texts.tabs.warehouses })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: texts.tabs.finishedProducts })).toBeInTheDocument();
  });

  it('the entry reads the workspace and then the purchase items', async () => {
    renderEntry(['purchasing.view', 'cost.view']);

    expect(await screen.findByRole('region', { name: 'Purchase items' })).toBeInTheDocument();
    expect(listPurchaseItems).toHaveBeenCalledWith('ws-7', expect.any(AbortSignal));
  });

  it('the entry sends no list request without the read permission', () => {
    const descriptor = tradeSettingsRoutes(withPermissions([]))[0];
    expect(descriptor).toBeUndefined();

    const { container } = render(
      <WorkspaceProvider>
        {descriptor === undefined ? null : descriptor.render()}
      </WorkspaceProvider>,
    );

    expect(container.textContent).toBe('');
    expect(listPurchaseItems).not.toHaveBeenCalled();
    expect(listWarehouses).not.toHaveBeenCalled();
    expect(listFinishedProducts).not.toHaveBeenCalled();
  });
});
