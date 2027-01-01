import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ workspace: {} as Record<string, unknown> }));

vi.mock('../workspace/useWorkspace', () => ({ useWorkspace: () => mocks.workspace }));
vi.mock('../sharing/ShareAction', () => ({ ShareAction: () => null }));
vi.mock('../i18n/catalog', async (original) => ({
  ...(await original<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  getBatchSummary: vi.fn(),
}));

import { getBatchSummary } from './api';
import BatchSummaryRoute from './BatchSummaryRoute';
import { batchSummaryLabels, batchText } from './text';

const labels = batchSummaryLabels(batchText());

function open(permissions: string[], shares?: unknown[]) {
  mocks.workspace = { status: 'ready', workspaceId: 'ws-1', mode: 'home', permissions, shares };
  const onClose = vi.fn();
  render(<BatchSummaryRoute workspaceId="ws-1" batchId="b-1" onClose={onClose} />);
  return onClose;
}

beforeEach(() => {
  vi.mocked(getBatchSummary).mockReset();
  vi.mocked(getBatchSummary).mockResolvedValue({
    batch: { id: 'b-1', code: 'B-1', version: 2, recipe_id: 'r-1', recipe_version_id: 'v-1' },
  });
});
afterEach(cleanup);

describe('BatchSummaryRoute', () => {
  it('shows a shared batch to a viewer without any write or link to another record', async () => {
    open([], [{ kind: 'batch', id: 'b-1', permissions: ['recipe.view'] }]);
    expect(await screen.findByRole('heading', { name: labels.summary })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: labels.tastingNoteField })).toBeDisabled();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: labels.close })).not.toBeInTheDocument();
  });

  it('lets an editor write the tasting note and open the readings', async () => {
    open([], [{ kind: 'batch', id: 'b-1', permissions: ['batch.record', 'recipe.view'] }]);
    expect(await screen.findByRole('textbox', { name: labels.tastingNoteField })).toBeEnabled();
    expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      '#/batches/b-1/fermentation',
    ]);
  });

  it('keeps the actions and the way back to the list for the owner', async () => {
    const onClose = open(['recipe.view', 'batch.record']);
    fireEvent.click(await screen.findByRole('button', { name: labels.close }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getAllByRole('link').length).toBeGreaterThan(1);
  });

  it('loads again after an error', async () => {
    vi.mocked(getBatchSummary).mockRejectedValueOnce(new Error('offline'));
    open(['recipe.view']);
    fireEvent.click(await screen.findByRole('button', { name: batchText().retry }));
    expect(await screen.findByRole('heading', { name: labels.summary })).toBeInTheDocument();
  });
});
