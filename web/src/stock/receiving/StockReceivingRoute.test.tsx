import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import StockReceivingRoute from './StockReceivingRoute';

const api = vi.hoisted(() => ({
  listIngredients: vi.fn(),
  listStockLots: vi.fn(),
  receiveStock: vi.fn(),
  countStock: vi.fn(),
}));

const translate = vi.hoisted(() => (key: string, params: Record<string, unknown> = {}): string => {
  const entries = Object.entries(params);
  return entries.length === 0
    ? key
    : `${key}(${entries.map(([name, value]) => `${name}=${String(value)}`).join(' ')})`;
});

vi.mock('../../inventory/api', () => ({ listIngredients: api.listIngredients }));
vi.mock('./api', () => ({
  listStockLots: api.listStockLots,
  receiveStock: api.receiveStock,
  countStock: api.countStock,
}));
vi.mock('../../i18n/useText', () => ({
  useText: (key: string) => key,
  useTranslate: () => translate,
  useLocale: () => 'en',
}));

// The key of the first write of a test. Each later `randomUUID` call gives a new key.
const IDEMPOTENCY_KEY = 'idem-1';
let uuidCount = 0;
let uuidSpy: { mockRestore: () => void };

const ingredient = { id: 'ing-1', name: 'Pilsner' };
const lot = {
  id: 'lot-1',
  ingredient_id: 'ing-1',
  ingredient_name: 'Pilsner',
  lot_code: 'L-1',
  quantity: 12.5,
  unit: 'kg',
};
const receiptResult = {
  lot: { id: 'lot-1', lot_code: 'L-1' },
  movement: { id: 'movement-1', quantity: 2.5 },
  warnings: [
    {
      kind: 'negative_stock',
      ingredient_id: 'ing-1',
      ingredient_name: 'Pilsner',
      lot_id: 'lot-1',
      quantity: -1,
    },
  ],
};

async function fillReceipt(): Promise<void> {
  fireEvent.change(await screen.findByRole('combobox', { name: 'ui.stock_receiving.ingredient' }), {
    target: { value: 'ing-1' },
  });
  fireEvent.change(screen.getAllByLabelText('ui.stock_receiving.quantity')[0]!, {
    target: { value: '2.5' },
  });
  fireEvent.change(screen.getByLabelText('ui.stock_receiving.lot_code'), {
    target: { value: ' L-1 ' },
  });
}

beforeEach(() => {
  uuidCount = 0;
  uuidSpy = vi
    .spyOn(globalThis.crypto, 'randomUUID')
    .mockImplementation(() => `idem-${++uuidCount}` as ReturnType<Crypto['randomUUID']>);
  api.listIngredients.mockReset();
  api.listStockLots.mockReset();
  api.receiveStock.mockReset();
  api.countStock.mockReset();
  api.listIngredients.mockResolvedValue({ items: [ingredient], next_cursor: null });
  api.listStockLots.mockResolvedValue([lot]);
});

afterEach(() => {
  cleanup();
  uuidSpy.mockRestore();
});

it('shows the loading state, then the receipt and count forms', async () => {
  let resolveIngredients!: (page: unknown) => void;
  api.listIngredients.mockReturnValueOnce(
    new Promise((resolve) => {
      resolveIngredients = resolve;
    }),
  );
  render(<StockReceivingRoute workspaceId="ws-1" canWrite onSaved={vi.fn()} />);

  expect(screen.getByText('ui.stock_receiving.loading')).toBeInTheDocument();
  expect(api.listStockLots).not.toHaveBeenCalled();

  resolveIngredients({ items: [ingredient], next_cursor: null });

  expect(
    await screen.findByRole('heading', { name: 'ui.stock_receiving.receipt_title' }),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('heading', { name: 'ui.stock_receiving.count_title' }),
  ).toBeInTheDocument();
  expect(
    await screen.findByRole('combobox', { name: 'ui.stock_receiving.ingredient' }),
  ).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'ui.stock_receiving.unit' })).toBeInTheDocument();
  expect(
    await screen.findByRole('combobox', { name: 'ui.stock_receiving.stock_lot' }),
  ).toBeInTheDocument();
  expect(api.listIngredients).toHaveBeenCalledWith(
    'ws-1',
    { limit: 200, cursor: undefined },
    expect.any(AbortSignal),
  );
  expect(api.listStockLots).toHaveBeenCalledWith('ws-1', expect.any(AbortSignal));
  expect(await screen.findByRole('option', { name: 'Pilsner' })).toBeInTheDocument();
  expect(
    screen.getByRole('option', {
      name: 'ui.stock_receiving.lot_option(ingredient=Pilsner lot=L-1)',
    }),
  ).toBeInTheDocument();
  expect(
    screen.getByText('ui.stock_receiving.current_stock(quantity=12.5 unit=kg)'),
  ).toBeInTheDocument();
  expect(document.querySelectorAll('[data-variant="primary"]')).toHaveLength(1);
});

it('sends the receipt body and shows the result with the negative stock warning', async () => {
  api.receiveStock.mockResolvedValue(receiptResult);
  const onSaved = vi.fn();
  render(<StockReceivingRoute workspaceId="ws-1" canWrite onSaved={onSaved} />);
  await fillReceipt();

  fireEvent.click(screen.getByRole('button', { name: 'ui.stock_receiving.receive' }));

  await waitFor(() =>
    expect(api.receiveStock).toHaveBeenCalledWith(
      'ws-1',
      { ingredient_id: 'ing-1', quantity: 2.5, unit: 'kg', lot_code: 'L-1' },
      IDEMPOTENCY_KEY,
    ),
  );
  expect(await screen.findByText('ui.stock_receiving.completed')).toBeInTheDocument();
  expect(screen.getByText('ui.stock_receiving.receipt_result(lot=L-1)')).toBeInTheDocument();
  expect(
    screen.getByText('ui.stock_receiving.negative_stock(ingredient=Pilsner quantity=-1)'),
  ).toBeInTheDocument();
  expect(onSaved).toHaveBeenCalledWith(receiptResult);
});

it('shows the denied notice when the receipt is refused', async () => {
  api.receiveStock.mockRejectedValue(
    new ApiError(403, { code: 'forbidden', status: 403, errors: [] } as never),
  );
  render(<StockReceivingRoute workspaceId="ws-1" canWrite onSaved={vi.fn()} />);
  await fillReceipt();

  fireEvent.click(screen.getByRole('button', { name: 'ui.stock_receiving.receive' }));

  expect(await screen.findByText('ui.stock_receiving.denied')).toBeInTheDocument();
  expect(api.receiveStock).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('button', { name: 'ui.stock_receiving.receive' })).toBeDisabled();
});

it('keeps the same idempotency key when the receipt is retried', async () => {
  api.receiveStock.mockRejectedValueOnce(new Error('HTTP 500'));
  api.receiveStock.mockResolvedValue(receiptResult);
  render(<StockReceivingRoute workspaceId="ws-1" canWrite onSaved={vi.fn()} />);
  await fillReceipt();

  fireEvent.click(screen.getByRole('button', { name: 'ui.stock_receiving.receive' }));

  expect(await screen.findByText('ui.stock_receiving.error')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'ui.stock_receiving.retry' }));

  expect(await screen.findByText('ui.stock_receiving.completed')).toBeInTheDocument();
  expect(api.receiveStock).toHaveBeenNthCalledWith(
    1,
    'ws-1',
    { ingredient_id: 'ing-1', quantity: 2.5, unit: 'kg', lot_code: 'L-1' },
    IDEMPOTENCY_KEY,
  );
  expect(api.receiveStock).toHaveBeenCalledTimes(2);
  expect(api.receiveStock.mock.calls[1]?.[2]).toBe(api.receiveStock.mock.calls[0]?.[2]);
});

it('shows the read-only notice and disables the forms without write permission', async () => {
  render(<StockReceivingRoute workspaceId="ws-1" canWrite={false} onSaved={vi.fn()} />);

  expect(await screen.findByText('ui.stock_receiving.read_only')).toBeInTheDocument();
  expect(screen.getByRole('combobox', { name: 'ui.stock_receiving.ingredient' })).toBeDisabled();
  expect(screen.getByRole('button', { name: 'ui.stock_receiving.receive' })).toBeDisabled();
  expect(api.receiveStock).not.toHaveBeenCalled();
});

it('shows the ingredient load error and loads again on retry', async () => {
  api.listIngredients.mockRejectedValueOnce(new Error('HTTP 500'));
  render(<StockReceivingRoute workspaceId="ws-1" canWrite onSaved={vi.fn()} />);

  expect(await screen.findByText('ui.stock_receiving.load_error')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'ui.stock_receiving.retry' }));

  expect(
    await screen.findByRole('combobox', { name: 'ui.stock_receiving.ingredient' }),
  ).toBeInTheDocument();
  expect(api.listIngredients).toHaveBeenCalledTimes(2);
});

it('shows the lot load error and loads again on retry', async () => {
  api.listStockLots.mockRejectedValueOnce(new Error('HTTP 500'));
  render(<StockReceivingRoute workspaceId="ws-1" canWrite onSaved={vi.fn()} />);

  expect(await screen.findByText('ui.stock_receiving.load_error')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'ui.stock_receiving.retry' }));

  expect(
    await screen.findByRole('combobox', { name: 'ui.stock_receiving.stock_lot' }),
  ).toBeInTheDocument();
  expect(api.listStockLots).toHaveBeenCalledTimes(2);
});

it('shows the empty notices when there are no ingredients and no lots', async () => {
  api.listIngredients.mockResolvedValue({ items: [], next_cursor: null });
  api.listStockLots.mockResolvedValue([]);
  render(<StockReceivingRoute workspaceId="ws-1" canWrite onSaved={vi.fn()} />);

  expect(await screen.findByText('ui.stock_receiving.no_ingredients')).toBeInTheDocument();
  expect(await screen.findByText('ui.stock_receiving.no_lots')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'ui.stock_receiving.count' }),
  ).not.toBeInTheDocument();
});
