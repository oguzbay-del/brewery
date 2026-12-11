import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StockRoute } from './StockRoute';

interface ShoppingListProps {
  workspaceId: string;
  canRead: boolean;
  labels: Record<string, string>;
}

const mocks = vi.hoisted(() => {
  const workspace: { status: 'loading' | 'ready'; workspaceId: string } = {
    status: 'loading',
    workspaceId: 'ws-1',
  };

  return {
    workspace,
    shoppingList: vi.fn(),
    translate: vi.fn((key: string) => key),
  };
});

vi.mock('../workspace/useWorkspace', () => ({
  useWorkspace: () => mocks.workspace,
}));

vi.mock('../i18n/useText', () => ({
  useTranslate: () => mocks.translate,
}));

vi.mock('./ShoppingList', async () => {
  const React = await import('react');

  return {
    ShoppingList: (props: ShoppingListProps) => {
      mocks.shoppingList(props);

      return React.createElement('div', {
        role: 'list',
        'aria-label': props.labels.title,
      });
    },
  };
});

beforeEach(() => {
  mocks.workspace.status = 'loading';
  mocks.workspace.workspaceId = 'ws-1';
  mocks.shoppingList.mockClear();
  mocks.translate.mockClear();
});

describe('StockRoute', () => {
  it('StockRoute renders the shopping list for a ready workspace', () => {
    mocks.workspace.status = 'ready';
    mocks.workspace.workspaceId = 'ws-42';

    render(<StockRoute />);

    expect(screen.getByRole('list', { name: 'ui.shopping.title' })).toBeTruthy();
    expect(mocks.shoppingList).toHaveBeenCalledWith({
      workspaceId: 'ws-42',
      canRead: true,
      labels: expect.objectContaining({ title: 'ui.shopping.title' }),
    });
  });

  it('StockRoute makes no call before the workspace is ready', () => {
    render(<StockRoute />);

    expect(screen.getByRole('status').textContent).toBe('ui.shopping.loading');
    expect(mocks.shoppingList).not.toHaveBeenCalled();
    expect(screen.queryByRole('list')).toBeNull();
  });
});
