import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AgentInbox } from './AgentInbox';
import { listAgentRecords, type AgentRecord } from './api';

const workspace = vi.hoisted(() => ({ status: 'ready', workspaceId: 'ws-1' as string | null }));
vi.mock('../workspace/useWorkspace', () => ({ useWorkspace: () => workspace }));
vi.mock('./api', () => ({ listAgentRecords: vi.fn() }));
const list = vi.mocked(listAgentRecords);

const draft: AgentRecord = {
  kind: 'draft_recipe',
  record_id: 'r-1',
  title: 'House IPA',
  client_name: 'Example Agent',
  write_count: 2,
  last_write_at: '2026-12-22T10:00:00Z',
};

beforeEach(() => {
  localStorage.setItem('demleme.locale', 'en');
  workspace.status = 'ready';
  workspace.workspaceId = 'ws-1';
});
afterEach(() => {
  cleanup();
  list.mockReset();
  localStorage.clear();
});

describe('AgentInbox', () => {
  it('links each draft and batch, and names the client', async () => {
    list.mockResolvedValue({
      items: [
        draft,
        { ...draft, kind: 'measurements', record_id: 'b-1', title: 'Batch 7', client_name: null },
        { ...draft, kind: 'measurements', record_id: 'b-2', title: 'Batch 8', write_count: 1 },
      ],
    });
    render(<AgentInbox />);

    expect((await screen.findByRole('link', { name: 'House IPA' })).getAttribute('href')).toBe(
      '#/recipes/r-1',
    );
    expect(screen.getByRole('link', { name: 'Batch 7' }).getAttribute('href')).toBe(
      '#/batches/b-1/fermentation',
    );
    expect(screen.getByText('2 readings')).toBeTruthy();
    expect(screen.getByText('1 reading')).toBeTruthy();
    expect(screen.getAllByText('Added by Example Agent')).toHaveLength(2);
    expect(screen.getByText('Added by Connected app')).toBeTruthy();
    expect(list).toHaveBeenCalledWith('ws-1', expect.any(AbortSignal));
  });

  it('links the trade drafts that have a screen', async () => {
    list.mockResolvedValue({
      items: [
        { ...draft, kind: 'draft_sales_order', record_id: 's-1', title: 'SS-1' },
        { ...draft, kind: 'draft_purchase_order', record_id: 'p-1', title: 'SA-1' },
        { ...draft, kind: 'visit_note', record_id: 'c-1', title: 'Corner Bar' },
        { ...draft, kind: 'production_proposal', record_id: 'b-1', title: 'Pale' },
        { ...draft, kind: 'draft_purchase_request', record_id: 'q-1', title: 'Caps' },
      ],
    });
    render(<AgentInbox />);

    const href = async (name: string) =>
      (await screen.findByRole('link', { name })).getAttribute('href');
    expect(await href('SS-1')).toBe('#/sales/orders/s-1');
    expect(await href('SA-1')).toBe('#/purchasing/orders/p-1');
    expect(await href('Corner Bar')).toBe('#/sales/customers/c-1');
    expect(await href('Pale')).toBe('#/batches');
    expect(screen.queryByRole('link', { name: 'Caps' })).toBeNull();
    expect(screen.getByText('Draft purchase request')).toBeTruthy();
    expect(screen.getByText('Visit note')).toBeTruthy();
  });

  it('shows nothing when the agent added nothing', async () => {
    list.mockResolvedValue({ items: [] });
    const { container } = render(<AgentInbox />);
    await waitFor(() => expect(list).toHaveBeenCalled());
    expect(container.innerHTML).toBe('');
  });

  it('does not ask the server without a workspace', () => {
    workspace.status = 'loading';
    workspace.workspaceId = null;
    render(<AgentInbox />);
    expect(list).not.toHaveBeenCalled();
  });

  it('loads again after an error', async () => {
    list.mockRejectedValueOnce(new TypeError('offline')).mockResolvedValue({ items: [draft] });
    render(<AgentInbox />);
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await screen.findByRole('link', { name: 'House IPA' })).toBeTruthy();
  });
});
