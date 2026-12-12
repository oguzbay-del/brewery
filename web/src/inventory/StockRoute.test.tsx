import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WorkspaceProvider } from '../workspace/WorkspaceProvider';
import { listShoppingItems } from './shoppingListApi';
import { StockRoute } from './StockRoute';

vi.mock('./shoppingListApi', () => ({
  listShoppingItems: vi.fn(),
  updateShoppingItem: vi.fn(),
}));

function renderRoute() {
  return render(
    <WorkspaceProvider>
      <StockRoute />
    </WorkspaceProvider>,
  );
}

function sessionResponse(workspaceId: string) {
  return new Response(JSON.stringify({ workspaces: [{ id: workspaceId }] }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

beforeEach(() => {
  window.localStorage.setItem('demleme.locale', 'en');
  window.sessionStorage.clear();
  vi.resetAllMocks();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('StockRoute', () => {
  it('StockRoute renders the shopping list for a ready workspace', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(sessionResponse('ws-42'))),
    );
    vi.mocked(listShoppingItems).mockResolvedValue({
      items: [],
      next_cursor: null,
    });

    renderRoute();

    expect(
      await screen.findByRole('region', { name: 'Shopping list' }),
    ).toBeInTheDocument();
    expect(
      await screen.findByText('The shopping list is empty.'),
    ).toBeInTheDocument();
    expect(listShoppingItems).toHaveBeenCalledWith(
      'ws-42',
      undefined,
      expect.any(AbortSignal),
    );
  });

  it('StockRoute makes no call before the workspace is ready', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    );

    renderRoute();

    expect(screen.getByRole('status')).toHaveTextContent(
      'Loading shopping list…',
    );
    expect(listShoppingItems).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('region', { name: 'Shopping list' }),
    ).not.toBeInTheDocument();
  });
});
