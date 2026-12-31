import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ActiveBatchCard } from './ActiveBatchCard';

const api = vi.hoisted(() => ({ listBatches: vi.fn() }));
vi.mock('../../batches/api', () => api);
vi.mock('../../i18n/locale', () => ({ useLocale: () => 'en' }));

const batch = (id: string, stage: string) => ({ id, stage, name: `Name ${id}`, code: `B-${id}` });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ActiveBatchCard', () => {
  it('shows the newest batch that is in work, with a link to its screen', async () => {
    api.listBatches.mockResolvedValue({
      items: [batch('3', 'planned'), batch('2', 'fermenting'), batch('1', 'brewing')],
      next_cursor: null,
    });
    render(<ActiveBatchCard workspaceId="ws" />);
    expect(await screen.findByText('Name 2')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open the batch' })).toHaveAttribute(
      'href',
      '#/batches/2/fermentation',
    );
    expect(api.listBatches).toHaveBeenCalledWith('ws', { sort: '-id' }, expect.any(AbortSignal));
  });

  it('shows nothing without an active batch', async () => {
    api.listBatches.mockResolvedValue({ items: [batch('1', 'completed')], next_cursor: null });
    const { container } = render(<ActiveBatchCard workspaceId="ws" />);
    await waitFor(() => expect(api.listBatches).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});
