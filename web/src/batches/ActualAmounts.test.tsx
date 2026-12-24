import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModuleAccess } from '../modules/ModulesProvider';

const state = vi.hoisted(() => ({ access: 'on', locale: 'en' }));
vi.mock('../modules/ModulesProvider', () => ({
  useModuleAccess: () => state.access as ModuleAccess,
}));
vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => state.locale,
}));

import ActualAmounts from './ActualAmounts';
import { parseAmount } from './amounts';

const base = '/v1/workspaces/ws-1';
const actual = {
  id: 'actual-1',
  line_kind: 'fermentable',
  line_id: 'malt-line',
  planned_amount_kg: 4.5,
  actual_amount_kg: 4.6,
  deviation_kg: 0.1,
  deviation_pct: 2.2,
  notes: 'second bag',
  updated_at: '2026-12-01T00:00:00Z',
  version: 1,
};

interface Call {
  method: string;
  url: string;
  body: unknown;
  headers: Headers;
}

let calls: Call[];
let stage: string;
let writeStatus: number;

function answer(method: string, url: string, body: unknown): [number, unknown] {
  if (url === `${base}/batches/b-1`) {
    return [200, { id: 'b-1', recipe_version_id: 'v-1', stage }];
  }
  if (url === `${base}/recipe-versions/v-1`) {
    return [
      200,
      {
        fermentables: [
          { id: 'malt-line', ingredient_id: 'malt', name: 'Pale malt', amount_kg: 4.5 },
        ],
        hops: [{ id: 'hop-line', ingredient_id: 'hop', name: 'Citra', amount_kg: 0.05 }],
        yeasts: [{ id: 'yeast-line', name: 'US-05', amount_kg: 0, use_packages: true }],
        miscs: [{ id: 'misc-line', name: 'Lactic acid', amount: 0.01, is_liquid: true }],
        water_additions: [],
      },
    ];
  }
  if (url === `${base}/batches/b-1/actuals`) return [200, { items: [actual] }];
  if (method === 'PUT') {
    if (writeStatus !== 200) return [writeStatus, {}];
    const amount = (body as { actual_amount_kg: number }).actual_amount_kg;
    return [
      200,
      {
        ...actual,
        id: 'actual-2',
        line_kind: 'hop',
        line_id: 'hop-line',
        planned_amount_kg: 0.05,
        actual_amount_kg: amount,
        deviation_kg: 0.005,
        deviation_pct: 10,
      },
    ];
  }
  if (url === `${base}/batches/b-1/stock-deduction`) {
    if (writeStatus !== 200) return [writeStatus, {}];
    return [
      200,
      {
        batch_id: 'b-1',
        movements: [{ id: 'm-1', lot_id: 'lot-1', quantity: -4.6 }],
        skipped: [
          { ingredient_id: 'hop', amount: 0.05, reason: 'no_lot' },
          { amount: 1, reason: 'no_ingredient' },
          { ingredient_id: 'malt', amount: 2, reason: 'unit_mismatch' },
          { ingredient_id: 'malt', amount: 3, reason: 'already_deducted' },
        ],
        warnings: [
          {
            kind: 'negative_stock',
            ingredient_id: 'malt',
            ingredient_name: 'Pale malt',
            quantity: -0.6,
          },
        ],
      },
    ];
  }
  if (url.startsWith(`${base}/stock/lots`)) {
    return [
      200,
      {
        items: [{ id: 'lot-1', ingredient_name: 'Pale malt', lot_code: 'L-7', unit: 'kg' }],
        next_cursor: null,
      },
    ];
  }
  return [404, {}];
}

beforeEach(() => {
  calls = [];
  stage = 'brewing';
  writeStatus = 200;
  state.access = 'on';
  state.locale = 'en';
  vi.stubGlobal(
    'fetch',
    vi.fn((url: string, init: RequestInit) => {
      const method = init.method ?? 'GET';
      const body: unknown = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
      if (url === '/v1/me/session') return Promise.resolve(new Response('{}'));
      calls.push({ method, url, body, headers: new Headers(init.headers) });
      const [status, json] = answer(method, url, body);
      return Promise.resolve(new Response(JSON.stringify(json), { status }));
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

async function show() {
  render(<ActualAmounts workspaceId="ws-1" batchId="b-1" canRecord canMoveStock />);
  await screen.findByRole('table', { name: 'Actual amounts' });
}

const row = (name: string) => screen.getByRole('rowheader', { name }).closest('tr')!;
const writes = () => calls.filter((call) => call.method !== 'GET');

describe('ActualAmounts', () => {
  it('shows one row for each recipe line with the server deviation and the unit', async () => {
    await show();
    expect(screen.getAllByRole('rowheader')).toHaveLength(4);
    expect(within(row('Pale malt')).getByText('4.5 kg')).toBeInTheDocument();
    expect(within(row('Pale malt')).getByText('+0.1 kg · +2.2%')).toBeInTheDocument();
    expect(within(row('Pale malt')).getByRole('textbox')).toHaveValue('4.6');
    expect(within(row('Citra')).getByText('Not recorded')).toBeInTheDocument();
    expect(within(row('US-05')).getByText('–')).toBeInTheDocument();
    expect(
      screen.getByRole('textbox', { name: 'Actual amount of Lactic acid (L)' }),
    ).toBeInTheDocument();
    expect(screen.queryByText('A deviation record was opened for this line.')).toBeNull();
  });

  it('saves one row to the line path and shows the deviation notice of the answer', async () => {
    await show();
    fireEvent.change(within(row('Citra')).getByRole('textbox'), { target: { value: '0.055' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Citra' }));
    expect(await within(row('Citra')).findByText('+0.005 kg · +10%')).toBeInTheDocument();
    expect(writes()).toHaveLength(1);
    expect(writes()[0]).toMatchObject({
      method: 'PUT',
      url: `${base}/batches/b-1/actuals/hop/hop-line`,
      body: { actual_amount_kg: 0.055 },
    });
    expect(
      within(row('Citra')).getByText('A deviation record was opened for this line.'),
    ).toBeInTheDocument();
  });

  it('accepts a decimal comma in Turkish and keeps the stored note', async () => {
    state.locale = 'tr';
    render(<ActualAmounts workspaceId="ws-1" batchId="b-1" canRecord canMoveStock />);
    await screen.findByRole('table', { name: 'Gerçek miktarlar' });
    const input = within(row('Pale malt')).getByRole('textbox');
    expect(input).toHaveValue('4,6');
    fireEvent.change(input, { target: { value: '4,75' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pale malt miktarını kaydet' }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.body).toEqual({ actual_amount_kg: 4.75, notes: 'second bag' });
  });

  it('is read only without the permissions', async () => {
    render(
      <ActualAmounts workspaceId="ws-1" batchId="b-1" canRecord={false} canMoveStock={false} />,
    );
    await screen.findByRole('table', { name: 'Actual amounts' });
    expect(within(row('Citra')).getByRole('textbox')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save Citra' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Deduct from stock' })).toBeNull();
  });

  it('does not send a text that is not a number', async () => {
    await show();
    fireEvent.change(within(row('Citra')).getByRole('textbox'), { target: { value: '1,250' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Citra' }));
    expect(
      await screen.findByText('Enter a number with a decimal point and no thousands separator.'),
    ).toBeInTheDocument();
    expect(writes()).toHaveLength(0);
  });

  it.each([
    [403, 'You do not have permission to record actual amounts.'],
    [409, 'The batch is closed or changed. Reload and try again.'],
    [422, 'The server did not accept the amount for this line.'],
  ])('maps a %s save error', async (status, message) => {
    writeStatus = status;
    await show();
    fireEvent.click(screen.getByRole('button', { name: 'Save Pale malt' }));
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('deducts with an Idempotency-Key and shows movements, skipped lines and warnings', async () => {
    await show();
    fireEvent.click(screen.getByRole('button', { name: 'Deduct from stock' }));
    const movements = await screen.findByRole('list', { name: 'Stock movements' });
    expect(movements).toHaveTextContent('Pale malt (L-7): -4.6 kg');
    expect(writes()[0]?.url).toBe(`${base}/batches/b-1/stock-deduction`);
    expect(writes()[0]?.headers.get('Idempotency-Key')).toMatch(/^[0-9a-f-]{36}$/);
    expect(screen.getByText('Stock is below zero')).toBeInTheDocument();
    expect(screen.getByText(/Pale malt: -0.6 kg/)).toBeInTheDocument();
    const skipped = screen.getByRole('list', { name: 'Skipped lines' });
    expect(skipped).toHaveTextContent('Citra: 0.05 kg – There is no stock lot.');
    expect(skipped).toHaveTextContent('Unknown ingredient: 1 – The recipe line has no library');
    expect(skipped).toHaveTextContent('The unit of the stock lot is different.');
    expect(skipped).toHaveTextContent('Already deducted.');
  });

  it('maps a deduction error', async () => {
    writeStatus = 403;
    await show();
    fireEvent.click(screen.getByRole('button', { name: 'Deduct from stock' }));
    expect(
      await screen.findByText('You do not have permission to deduct stock.'),
    ).toBeInTheDocument();
  });

  it.each(['off', 'read_only', 'loading', 'unknown'])(
    'hides the deduction button when the stock module is %s',
    async (access) => {
      state.access = access;
      await show();
      expect(screen.queryByRole('button', { name: 'Deduct from stock' })).toBeNull();
    },
  );

  it('locks the amounts of a completed batch and keeps the deduction', async () => {
    stage = 'completed';
    await show();
    expect(screen.getByRole('button', { name: 'Save Pale malt' })).toBeDisabled();
    expect(within(row('Citra')).getByRole('textbox')).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Deduct from stock' })).toBeEnabled();
  });

  it('hides the deduction for a cancelled batch', async () => {
    stage = 'cancelled';
    await show();
    expect(screen.queryByRole('button', { name: 'Deduct from stock' })).toBeNull();
  });
});

describe('parseAmount', () => {
  it.each([
    ['4,6', 'tr', 4.6],
    ['4.6', 'tr', 4.6],
    ['4.6', 'en', 4.6],
    ['4,6', 'en', 4.6],
    ['1,250', 'tr', 1.25],
    ['1.250', 'en', 1.25],
    ['0.050', 'tr', 0.05],
    [',5', 'tr', 0.5],
    ['12', 'en', 12],
  ] as const)('reads %s (%s) as %s', (text, locale, value) => {
    expect(parseAmount(text, locale)).toBe(value);
  });

  it.each([
    ['', 'en'],
    ['.', 'en'],
    ['-1', 'en'],
    ['1e3', 'en'],
    ['1.250', 'tr'],
    ['1,250', 'en'],
    ['1.234,5', 'tr'],
  ] as const)('does not read "%s" (%s)', (text, locale) => {
    expect(parseAmount(text, locale)).toBeNull();
  });
});
