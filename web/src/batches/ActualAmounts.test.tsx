import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import ActualAmounts from './ActualAmounts';

const hoisted = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  moduleAccess: true,
}));

vi.mock('../api/client', () => ({
  apiFetch: (...args: unknown[]) => hoisted.apiFetch(...args),
}));

vi.mock('../modules/useModuleAccess', () => ({
  useModuleAccess: () => hoisted.moduleAccess,
}));

const listResponse = {
  batch_id: 'b1',
  lines: [
    {
      line_kind: 'malt',
      line_id: 'l1',
      label: 'Pilsner malt',
      planned_amount: 5,
      actual_amount: 5,
      unit: 'kg',
      deviation: 0,
      deviation_record_id: null,
    },
    {
      line_kind: 'hop',
      line_id: 'l2',
      label: 'Saaz',
      planned_amount: 100,
      actual_amount: null,
      unit: 'g',
      deviation: null,
      deviation_record_id: null,
    },
  ],
};

const putResponse = {
  line: {
    line_kind: 'hop',
    line_id: 'l2',
    label: 'Saaz',
    planned_amount: 100,
    actual_amount: 90,
    unit: 'g',
    deviation: -10,
    deviation_record_id: 'dev-1',
  },
  deviation_record: {
    id: 'dev-1',
    line_kind: 'hop',
    line_id: 'l2',
    percent: 10,
  },
};

const deductionResponse = {
  deduction_id: 'd1',
  movements: [{ stock_item_id: 's1', name: 'Pilsner malt', quantity: 5, unit: 'kg' }],
  skipped: [{ line_kind: 'hop', line_id: 'l2', label: 'Saaz', reason: 'no_stock_item' }],
  warnings: [
    { code: 'negative_stock', stock_item_id: 's1', message: 'Pilsner malt is below zero.' },
  ],
};

function mockList() {
  hoisted.apiFetch.mockImplementation(async (_path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (method === 'GET') return listResponse;
    throw new Error(`unexpected method ${method}`);
  });
}

async function renderLoaded() {
  mockList();
  render(<ActualAmounts workspaceId="w1" batchId="b1" />);
  await screen.findByTestId('actual-row-hop:l2');
}

describe('ActualAmounts', () => {
  beforeEach(() => {
    document.documentElement.lang = 'en';
    hoisted.moduleAccess = true;
    hoisted.apiFetch.mockReset();
  });

  it('renders one row for each recipe line', async () => {
    await renderLoaded();
    expect(screen.getByTestId('actual-row-malt:l1')).toBeTruthy();
    expect(screen.getByTestId('actual-row-hop:l2')).toBeTruthy();
  });

  it('saves one row with putActual and shows the deviation notice', async () => {
    mockList();
    hoisted.apiFetch.mockImplementation(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET') return listResponse;
      if (method === 'PUT') return putResponse;
      throw new Error(`unexpected ${method} ${path}`);
    });
    render(<ActualAmounts workspaceId="w1" batchId="b1" />);
    const input = await screen.findByTestId('actual-input-hop:l2');
    fireEvent.change(input, { target: { value: '90' } });
    fireEvent.click(screen.getByTestId('actual-save-hop:l2'));

    await waitFor(() => {
      const putCall = hoisted.apiFetch.mock.calls.find(
        ([, init]) => (init as RequestInit | undefined)?.method === 'PUT',
      );
      expect(putCall).toBeTruthy();
      expect(putCall?.[0]).toBe('/v1/workspaces/w1/batches/b1/actuals/hop/l2');
      expect(JSON.parse(String((putCall?.[1] as RequestInit).body))).toEqual({
        actual_amount: 90,
      });
    });

    expect(await screen.findByText('A deviation record was opened for this line.')).toBeTruthy();
  });

  it('sends an Idempotency-Key and shows movements, skipped lines and warnings', async () => {
    hoisted.apiFetch.mockImplementation(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET') return listResponse;
      if (method === 'POST' && path.endsWith('/stock-deduction')) return deductionResponse;
      throw new Error(`unexpected ${method} ${path}`);
    });
    render(<ActualAmounts workspaceId="w1" batchId="b1" />);
    const button = await screen.findByTestId('stock-deduct');
    fireEvent.click(button);

    expect(await screen.findByText('Pilsner malt is below zero.')).toBeTruthy();
    expect(screen.getByText('Pilsner malt: 5 kg')).toBeTruthy();
    expect(screen.getByText('Skipped lines')).toBeTruthy();

    const postCall = hoisted.apiFetch.mock.calls.find(
      ([, init]) => (init as RequestInit | undefined)?.method === 'POST',
    );
    expect(postCall?.[0]).toBe('/v1/workspaces/w1/batches/b1/stock-deduction');
    const headers = (postCall?.[1] as RequestInit).headers as Record<string, string>;
    expect(typeof headers['Idempotency-Key']).toBe('string');
    expect(headers['Idempotency-Key'].length).toBeGreaterThan(0);
  });

  it('reuses the Idempotency-Key when the deduction is retried', async () => {
    let attempts = 0;
    hoisted.apiFetch.mockImplementation(async (path: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET') return listResponse;
      attempts += 1;
      if (attempts === 1) {
        throw Object.assign(new Error('conflict'), { status: 409 });
      }
      if (method === 'POST' && path.endsWith('/stock-deduction')) return deductionResponse;
      throw new Error(`unexpected ${method} ${path}`);
    });
    render(<ActualAmounts workspaceId="w1" batchId="b1" />);
    const button = await screen.findByTestId('stock-deduct');
    fireEvent.click(button);

    expect(await screen.findByText('The stock changed. Reload and try again.')).toBeTruthy();
    fireEvent.click(button);

    expect(await screen.findByText('Pilsner malt is below zero.')).toBeTruthy();
    const postCalls = hoisted.apiFetch.mock.calls.filter(
      ([, init]) => (init as RequestInit | undefined)?.method === 'POST',
    );
    expect(postCalls.length).toBe(2);
    const firstKey = ((postCalls[0][1] as RequestInit).headers as Record<string, string>)[
      'Idempotency-Key'
    ];
    const secondKey = ((postCalls[1][1] as RequestInit).headers as Record<string, string>)[
      'Idempotency-Key'
    ];
    expect(firstKey).toBe(secondKey);
  });

  it('hides the deduction button when the stock module is off', async () => {
    hoisted.moduleAccess = false;
    await renderLoaded();
    expect(screen.queryByTestId('stock-deduct')).toBeNull();
  });
});
