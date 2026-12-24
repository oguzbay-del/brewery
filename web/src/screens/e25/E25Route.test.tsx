import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

vi.mock('../../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));
const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  apiFetch,
}));

import { E25Route } from './E25Route';

const harvest = (id: string, generation: number, parent: string | null) => ({
  id,
  batch_id: 'b1',
  generation,
  parent_harvest_id: parent,
  strain_id: 'y1',
  amount_ml: 250,
  viability_pct: null,
  harvested_at: '2026-12-01T08:00:00Z',
  notes: null,
});

function answers(post: () => Promise<unknown>) {
  apiFetch.mockImplementation((path: string, options?: { method?: string }) => {
    if (options?.method === 'POST') return post();
    if (path.includes('/yeast-harvests')) {
      return Promise.resolve({
        items: [harvest('h2', 2, 'h1'), harvest('h1', 1, null)],
        next_cursor: null,
      });
    }
    if (path.includes('/ingredients')) {
      return Promise.resolve({ items: [{ id: 'y1', name: 'US-05' }], next_cursor: null });
    }
    return Promise.resolve({
      items: [{ id: 'b1', code: 'B-0001', name: 'House IPA', stage: 'fermenting' }],
      next_cursor: null,
    });
  });
}

const posts = () =>
  apiFetch.mock.calls.filter((call) => (call[1] as { method?: string } | undefined)?.method);
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Record harvest' }));

async function fillAmount() {
  const amount = await screen.findByRole('textbox', { name: /Harvested amount/ });
  fireEvent.change(amount, { target: { value: '300' } });
  fireEvent.blur(amount);
}

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
});

describe('E25Route', () => {
  it('shows the harvests with their lineage', async () => {
    answers(() => Promise.resolve(harvest('h3', 1, null)));
    render(<E25Route workspaceId="w1" mode="business" canWrite />);
    expect(await screen.findByText('B-0001 · gen. 1')).toBeTruthy();
    expect(screen.getByText('B-0001 · gen. 2')).toBeTruthy();
    expect(screen.getAllByText('US-05').length).toBeGreaterThan(0);
  });

  it('records a harvest of the batch of the link', async () => {
    answers(() => Promise.resolve(harvest('h3', 1, null)));
    render(<E25Route workspaceId="w1" mode="business" batchId="b1" canWrite />);
    await fillAmount();
    submit();
    expect(await screen.findByText('The harvest was recorded.')).toBeTruthy();
    expect(posts()[0]?.[0]).toBe('/v1/workspaces/w1/batches/b1/yeast-harvests');
    expect(posts()[0]?.[1]).toMatchObject({
      body: {
        amount_ml: 300,
        source_generation: 0,
        viability_pct: null,
        strain_id: null,
        parent_harvest_id: null,
      },
    });
  });

  it('asks for the yeast and keeps the request key on a retry', async () => {
    const problem = {
      code: 'validation_failed',
      errors: [{ field: '/batch_id', code: 'yeast_ambiguous' }],
    };
    answers(() => Promise.reject(new ApiError(422, problem as never)));
    render(<E25Route workspaceId="w1" mode="business" batchId="b1" canWrite />);
    await fillAmount();
    submit();
    expect(await screen.findByText(/does not name one yeast/)).toBeTruthy();
    submit();
    await vi.waitFor(() => expect(posts()).toHaveLength(2));
    const keys = posts().map((call) => (call[1] as { idempotencyKey: string }).idempotencyKey);
    expect(keys[0]).toBe(keys[1]);
  });

  it('shows no form without the permission to write', async () => {
    answers(() => Promise.resolve(null));
    render(<E25Route workspaceId="w1" mode="business" canWrite={false} />);
    expect(await screen.findByText(/cannot record one/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Record harvest' })).toBeNull();
  });

  it('asks nothing from the server in Home mode', () => {
    render(<E25Route workspaceId="w1" mode="home" canWrite />);
    expect(screen.getByText('Business workspaces only')).toBeTruthy();
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
