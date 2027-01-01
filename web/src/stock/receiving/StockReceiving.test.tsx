import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, type ApiProblem } from '../../api/errors';
import type { StockReceivingLabels, StockReceivingProps } from './StockReceiving';
import StockReceiving from './StockReceiving';
import type { StockLot, StockMovementResult, StockWarning } from './api';

const api = vi.hoisted(() => ({
  listStockLots: vi.fn(),
  receiveStock: vi.fn(),
  countStock: vi.fn(),
  correctStock: vi.fn(),
}));
vi.mock('./api', () => api);

const lot: StockLot = {
  id: 'lot-1',
  ingredient_id: 'ingredient-1',
  ingredient_name: 'Malt',
  ingredient_kind: 'fermentable',
  lot_code: 'M-1',
  unit: 'kg',
  quantity: 2,
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  version: 1,
  cost_currency: null,
  expires_on: null,
  notes: null,
  received_on: null,
  supplier: null,
  unit_cost: null,
};

const warning: StockWarning = {
  ingredient_id: lot.ingredient_id,
  ingredient_name: lot.ingredient_name,
  kind: 'negative_stock',
  lot_id: lot.id,
  quantity: -0.5,
};

const labels: StockReceivingLabels = {
  title: 'Stock receiving',
  receiptTitle: 'Receive stock',
  countTitle: 'Count stock',
  ingredient: 'Ingredient',
  selectIngredient: 'Select ingredient',
  quantity: 'Quantity',
  unit: 'Unit',
  units: { kg: 'Kilograms', l: 'Litres', count: 'Items' },
  lotCode: 'Lot code',
  stockLot: 'Stock lot',
  selectLot: 'Select lot',
  lotOption: (value) => `${value.ingredient_name} / ${value.lot_code}`,
  currentStock: (value) => `Server quantity: ${value.quantity} ${value.unit}`,
  receive: 'Receive stock',
  count: 'Record count',
  retry: 'Retry',
  loading: 'Loading stock',
  loadError: 'Stock load failed',
  noLots: 'No stock lots',
  noIngredients: 'No ingredients available',
  denied: 'Access denied',
  readOnly: 'Read only',
  staleWorkspace: 'Workspace is stale',
  changeWorkspace: 'Change workspace',
  conflict: 'Stock changed; retry',
  alreadyCommitted: 'The operation may already be recorded',
  refresh: 'Refresh stock',
  newOperation: 'Start a new operation',
  validation: 'The server rejected the input',
  validationErrors: (issues) => issues.map(() => 'Server quantity error'),
  invalidQuantity: 'Enter a valid quantity',
  error: 'Request failed',
  submitting: 'Saving stock',
  completed: 'Stock saved',
  receiptResult: (value) => `Received into ${value.lot.lot_code}`,
  countResult: (value) => `Server movement: ${value.movement.quantity}`,
  negativeStock: (value) => `Server warning: ${value.kind} ${value.quantity}`,
};

const ingredients = [{ id: 'ingredient-1', name: 'Malt' }];
const onSaved = vi.fn();
const onWorkspaceStale = vi.fn();

function movementResult(warnings: StockWarning[] = []): StockMovementResult {
  return {
    lot,
    movement: {
      id: 'movement-1',
      lot_id: lot.id,
      kind: 'count',
      quantity: -0.25,
      occurred_at: '2026-12-01T00:00:00Z',
      created_at: '2026-12-01T00:00:00Z',
      batch_id: null,
      counted_quantity: 1.75,
      reason: null,
    },
    warnings,
  };
}

function apiError(status: number, code: string, errors: ApiProblem['errors'] = []): ApiError {
  return new ApiError(status, { code, errors } as unknown as ApiProblem);
}

function props(overrides: Partial<StockReceivingProps> = {}): StockReceivingProps {
  return {
    workspaceId: 'workspace',
    canWrite: true,
    ingredients,
    labels,
    onSaved,
    onWorkspaceStale,
    ...overrides,
  };
}

function show(overrides: Partial<StockReceivingProps> = {}) {
  return render(<StockReceiving {...props(overrides)} />);
}

beforeEach(() => {
  let nextKey = 0;
  vi.stubGlobal('crypto', { randomUUID: () => `intent-${++nextKey}` });
  api.listStockLots.mockReset().mockResolvedValue([lot]);
  api.receiveStock.mockReset();
  api.countStock.mockReset();
  api.correctStock.mockReset();
  onSaved.mockReset();
  onWorkspaceStale.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('StockReceiving', () => {
  it('submits the receipt inputs and reports server results, warnings, and refresh', async () => {
    const result = movementResult([warning]);
    api.receiveStock.mockResolvedValueOnce(result);
    show();

    fireEvent.change(await screen.findByLabelText('Ingredient'), {
      target: { value: 'ingredient-1' },
    });
    fireEvent.change(screen.getAllByLabelText('Quantity')[0]!, { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Lot code'), { target: { value: 'M-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Receive stock' }));

    await screen.findByText('Received into M-1');
    expect(api.receiveStock).toHaveBeenCalledWith(
      'workspace',
      {
        ingredient_id: 'ingredient-1',
        quantity: 4,
        unit: 'kg',
        lot_code: 'M-2',
      },
      'intent-1',
    );
    expect(screen.getByText('Server warning: negative_stock -0.5')).toBeInTheDocument();
    expect(onSaved).toHaveBeenCalledWith(result);
    await waitFor(() => expect(api.listStockLots).toHaveBeenCalledTimes(2));
  });

  it('submits a server-side count for the selected lot without client arithmetic', async () => {
    const result = movementResult();
    api.countStock.mockResolvedValueOnce(result);
    show();

    fireEvent.change(await screen.findByLabelText('Stock lot'), {
      target: { value: lot.id },
    });
    fireEvent.change(screen.getAllByLabelText('Quantity')[1]!, {
      target: { value: '1.75' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Record count' }));

    await screen.findByText('Server movement: -0.25');
    expect(api.countStock).toHaveBeenCalledWith('workspace', lot.id, 1.75, 'intent-1');
    expect(onSaved).toHaveBeenCalledWith(result);
  });

  it('shows the refreshed server quantity after a saved count', async () => {
    const counted: StockLot = { ...lot, quantity: 1.75, version: 2 };
    api.listStockLots.mockResolvedValueOnce([lot]).mockResolvedValueOnce([counted]);
    api.countStock.mockResolvedValueOnce(movementResult());
    show();

    expect(await screen.findByText('Server quantity: 2 kg')).toBeInTheDocument();
    fireEvent.change(screen.getAllByLabelText('Quantity')[1]!, {
      target: { value: '1.75' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Record count' }));

    await screen.findByText('Server movement: -0.25');
    expect(await screen.findByText('Server quantity: 1.75 kg')).toBeInTheDocument();
    expect(api.listStockLots).toHaveBeenCalledTimes(2);
  });

  it('shows an empty state when the workspace has no stock lots', async () => {
    api.listStockLots.mockResolvedValueOnce([]);
    show();

    expect(await screen.findByText('No stock lots')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Record count' })).not.toBeInTheDocument();
  });

  it('shows an empty state when no ingredients are available', async () => {
    show({ ingredients: [] });

    expect(await screen.findByText('No ingredients available')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Receive stock' })).toBeDisabled();
  });

  it('shows the load error state and recovers through retry', async () => {
    api.listStockLots.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce([lot]);
    show();

    expect(await screen.findByText('Stock load failed')).toBeInTheDocument();
    expect(screen.queryByLabelText('Ingredient')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    expect(await screen.findByText('Server quantity: 2 kg')).toBeInTheDocument();
    expect(screen.getByLabelText('Ingredient')).toBeInTheDocument();
    expect(api.listStockLots).toHaveBeenCalledTimes(2);
  });

  it('shows the denied load state', async () => {
    api.listStockLots.mockRejectedValueOnce(apiError(403, 'forbidden'));
    show();

    expect(await screen.findByText('Access denied')).toBeInTheDocument();
    expect(screen.queryByLabelText('Ingredient')).not.toBeInTheDocument();
  });

  it('shows the read-only load state when the module is read only', async () => {
    api.listStockLots.mockRejectedValueOnce(apiError(403, 'entitlement_required'));
    show();

    expect(await screen.findByText('Read only')).toBeInTheDocument();
    expect(screen.queryByLabelText('Ingredient')).not.toBeInTheDocument();
  });

  it('shows the server quantity for the selected lot without deriving it', async () => {
    show();

    expect(await screen.findByText('Server quantity: 2 kg')).toBeInTheDocument();
  });

  it('blocks duplicate submits and reuses the same receipt intent on retry', async () => {
    let reject!: (error: Error) => void;
    api.receiveStock
      .mockReturnValueOnce(new Promise((_, fail) => (reject = fail)))
      .mockResolvedValueOnce(movementResult());
    show();

    fireEvent.change(await screen.findByLabelText('Ingredient'), {
      target: { value: 'ingredient-1' },
    });
    fireEvent.change(screen.getAllByLabelText('Quantity')[0]!, { target: { value: '2' } });
    const form = screen.getByRole('button', { name: 'Receive stock' }).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(api.receiveStock).toHaveBeenCalledTimes(1);

    reject(new Error('network'));
    fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(api.receiveStock).toHaveBeenCalledTimes(2));
    expect(api.receiveStock.mock.calls[1]).toEqual(api.receiveStock.mock.calls[0]);
  });

  it('locks an ambiguous receipt until same-key retry succeeds, then starts a new intent explicitly', async () => {
    const result = movementResult();
    api.receiveStock
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(result)
      .mockResolvedValueOnce(result);
    show();

    fireEvent.change(await screen.findByLabelText('Ingredient'), {
      target: { value: 'ingredient-1' },
    });
    const quantity = screen.getAllByLabelText('Quantity')[0]!;
    fireEvent.change(quantity, { target: { value: '2' } });
    fireEvent.change(screen.getByLabelText('Lot code'), { target: { value: 'M-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Receive stock' }));
    expect(await screen.findByText('Request failed')).toBeInTheDocument();

    expect(screen.getByLabelText('Ingredient')).toBeDisabled();
    fireEvent.change(quantity, { target: { value: '9' } });
    expect(quantity).toHaveValue(2);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('Received into M-1');
    expect(api.receiveStock.mock.calls[1]).toEqual(api.receiveStock.mock.calls[0]);

    fireEvent.click(screen.getByRole('button', { name: 'Start a new operation' }));
    expect(quantity).toHaveValue(null);
    fireEvent.change(screen.getByLabelText('Ingredient'), {
      target: { value: 'ingredient-1' },
    });
    fireEvent.change(quantity, { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Receive stock' }));
    await waitFor(() => expect(api.receiveStock).toHaveBeenCalledTimes(3));
    expect(api.receiveStock.mock.calls[2]?.[2]).not.toBe(api.receiveStock.mock.calls[1]?.[2]);
  });

  it('keeps the intent when the server reports a conflict', async () => {
    api.receiveStock
      .mockRejectedValueOnce(apiError(409, 'conflict'))
      .mockResolvedValueOnce(movementResult());
    show();

    fireEvent.change(await screen.findByLabelText('Ingredient'), {
      target: { value: 'ingredient-1' },
    });
    fireEvent.change(screen.getAllByLabelText('Quantity')[0]!, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Receive stock' }));
    expect(await screen.findByText('Stock changed; retry')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('Received into M-1');
    expect(api.receiveStock.mock.calls[1]).toEqual(api.receiveStock.mock.calls[0]);
  });

  it('shows server validation and creates a new intent after input changes', async () => {
    api.receiveStock
      .mockRejectedValueOnce(
        apiError(422, 'validation_failed', [{ field: '/quantity', code: 'must_be_positive' }]),
      )
      .mockResolvedValueOnce(movementResult());
    show();

    fireEvent.change(await screen.findByLabelText('Ingredient'), {
      target: { value: 'ingredient-1' },
    });
    fireEvent.change(screen.getAllByLabelText('Quantity')[0]!, { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Receive stock' }));
    expect(await screen.findByText('Server quantity error')).toBeInTheDocument();

    fireEvent.change(screen.getAllByLabelText('Quantity')[0]!, { target: { value: '3' } });
    fireEvent.click(screen.getByRole('button', { name: 'Receive stock' }));
    await screen.findByText('Received into M-1');
    expect(api.receiveStock.mock.calls[1]?.[2]).not.toBe(api.receiveStock.mock.calls[0]?.[2]);
  });

  it('does not clear a mismatched intent after refreshing stock', async () => {
    api.receiveStock.mockRejectedValueOnce(apiError(422, 'idempotency_mismatch'));
    show();

    fireEvent.change(await screen.findByLabelText('Ingredient'), {
      target: { value: 'ingredient-1' },
    });
    fireEvent.change(screen.getAllByLabelText('Quantity')[0]!, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Receive stock' }));
    expect(await screen.findByText('The operation may already be recorded')).toBeInTheDocument();
    expect(screen.getAllByLabelText('Quantity')[0]).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Refresh stock' }));
    await waitFor(() => expect(api.listStockLots).toHaveBeenCalledTimes(2));
    expect(screen.getAllByLabelText('Quantity')[0]).toBeDisabled();
    expect(api.receiveStock).toHaveBeenCalledTimes(1);
  });

  it('keeps a committed count locked after stock refresh without creating a new intent', async () => {
    api.countStock
      .mockRejectedValueOnce(
        apiError(409, 'conflict', [{ field: 'Idempotency-Key', code: 'work_already_committed' }]),
      )
      .mockResolvedValueOnce(movementResult());
    show();

    const quantity = (await screen.findAllByLabelText('Quantity'))[1]!;
    fireEvent.change(quantity, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record count' }));

    expect(await screen.findByText('The operation may already be recorded')).toBeInTheDocument();
    expect(quantity).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh stock' }));

    await waitFor(() => expect(api.listStockLots).toHaveBeenCalledTimes(2));
    expect(quantity).toBeDisabled();
    expect(api.countStock).toHaveBeenCalledTimes(1);
  });

  it('locks an ambiguous count conflict until same-key retry succeeds, then starts a new intent explicitly', async () => {
    const result = movementResult();
    api.countStock
      .mockRejectedValueOnce(apiError(409, 'conflict'))
      .mockResolvedValueOnce(result)
      .mockResolvedValueOnce(result);
    show();

    const quantity = (await screen.findAllByLabelText('Quantity'))[1]!;
    fireEvent.change(quantity, { target: { value: '1.75' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record count' }));
    expect(await screen.findByText('Stock changed; retry')).toBeInTheDocument();

    expect(quantity).toBeDisabled();
    fireEvent.change(quantity, { target: { value: '0' } });
    expect(quantity).toHaveValue(1.75);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('Server movement: -0.25');
    expect(api.countStock.mock.calls[1]).toEqual(api.countStock.mock.calls[0]);

    fireEvent.click(screen.getByRole('button', { name: 'Start a new operation' }));
    expect(quantity).toHaveValue(null);
    fireEvent.change(quantity, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record count' }));
    await waitFor(() => expect(api.countStock).toHaveBeenCalledTimes(3));
    expect(api.countStock.mock.calls[2]?.[3]).not.toBe(api.countStock.mock.calls[1]?.[3]);
  });

  it('blocks duplicate count submits and reuses the same key after a network error', async () => {
    let reject!: (error: Error) => void;
    api.countStock
      .mockReturnValueOnce(new Promise((_, fail) => (reject = fail)))
      .mockResolvedValueOnce(movementResult());
    show();

    const quantity = (await screen.findAllByLabelText('Quantity'))[1]!;
    fireEvent.change(quantity, { target: { value: '1.75' } });
    const form = screen.getByRole('button', { name: 'Record count' }).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    expect(api.countStock).toHaveBeenCalledTimes(1);

    reject(new Error('network'));
    expect(await screen.findByText('Request failed')).toBeInTheDocument();
    expect(quantity).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await screen.findByText('Server movement: -0.25');
    expect(api.countStock.mock.calls).toEqual([
      ['workspace', lot.id, 1.75, 'intent-1'],
      ['workspace', lot.id, 1.75, 'intent-1'],
    ]);
  });

  it('creates a new count key after the server rejects the input', async () => {
    api.countStock
      .mockRejectedValueOnce(
        apiError(422, 'validation_failed', [{ field: '/counted_quantity', code: 'invalid' }]),
      )
      .mockResolvedValueOnce(movementResult());
    show();

    const quantity = (await screen.findAllByLabelText('Quantity'))[1]!;
    fireEvent.change(quantity, { target: { value: '9' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record count' }));
    expect(await screen.findByText('Server quantity error')).toBeInTheDocument();

    fireEvent.change(quantity, { target: { value: '1.75' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record count' }));
    await screen.findByText('Server movement: -0.25');
    expect(api.countStock.mock.calls).toEqual([
      ['workspace', lot.id, 9, 'intent-1'],
      ['workspace', lot.id, 1.75, 'intent-2'],
    ]);
  });

  it('accepts zero for a count and rejects zero for a receipt', async () => {
    api.countStock.mockResolvedValueOnce(movementResult());
    show();

    fireEvent.change(await screen.findByLabelText('Ingredient'), {
      target: { value: 'ingredient-1' },
    });
    const [receiptQuantity, countQuantity] = screen.getAllByLabelText('Quantity');
    fireEvent.change(receiptQuantity!, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Receive stock' }));
    expect(screen.getByText('Enter a valid quantity')).toBeInTheDocument();
    expect(receiptQuantity).toHaveAttribute('aria-invalid', 'true');
    expect(api.receiveStock).not.toHaveBeenCalled();

    fireEvent.change(countQuantity!, { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: 'Record count' }));
    await screen.findByText('Server movement: -0.25');
    expect(api.countStock).toHaveBeenCalledWith('workspace', lot.id, 0, 'intent-1');
  });

  it('shows read-only, denied, and stale-workspace states', async () => {
    const { rerender } = show({ canWrite: false });
    expect(await screen.findByText('Read only')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Receive stock' })).toBeDisabled();
    expect(api.receiveStock).not.toHaveBeenCalled();

    api.receiveStock.mockRejectedValueOnce(apiError(403, 'forbidden'));
    rerender(<StockReceiving {...props()} />);
    fireEvent.change(await screen.findByLabelText('Ingredient'), {
      target: { value: 'ingredient-1' },
    });
    fireEvent.change(screen.getAllByLabelText('Quantity')[0]!, { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Receive stock' }));
    expect(await screen.findByText('Access denied')).toBeInTheDocument();

    api.listStockLots.mockRejectedValueOnce(apiError(404, 'not_found'));
    rerender(<StockReceiving {...props({ workspaceId: 'stale-workspace' })} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Change workspace' }));
    expect(onWorkspaceStale).toHaveBeenCalledTimes(1);
  });

  it('ignores a lot response from a previous workspace', async () => {
    let resolvePrevious!: (lots: StockLot[]) => void;
    api.listStockLots
      .mockReturnValueOnce(new Promise((resolve) => (resolvePrevious = resolve)))
      .mockResolvedValueOnce([
        {
          ...lot,
          id: 'lot-2',
          ingredient_name: 'Yeast',
          lot_code: 'Y-2',
        },
      ]);
    const view = show();
    view.rerender(<StockReceiving {...props({ workspaceId: 'workspace-2' })} />);

    expect(await screen.findByRole('option', { name: 'Yeast / Y-2' })).toBeInTheDocument();
    resolvePrevious([lot]);
    await waitFor(() => {
      expect(screen.queryByRole('option', { name: 'Malt / M-1' })).not.toBeInTheDocument();
    });
  });

  describe('stock correction', () => {
    const other = { ...lot, id: 'lot-2', lot_code: 'M-2' };

    beforeEach(() => {
      localStorage.setItem('demleme.locale', 'en');
      api.listStockLots.mockResolvedValue([lot, other]);
    });
    afterEach(() => localStorage.clear());

    it('has no form without the permission', async () => {
      show();
      await screen.findByRole('heading', { name: 'Count stock' });
      expect(screen.queryByRole('heading', { name: 'Correct stock' })).not.toBeInTheDocument();
    });

    it('sends a signed difference for the linked lot and shows the server warning', async () => {
      const { movement, warnings } = movementResult([warning]);
      api.correctStock.mockResolvedValue({ movement, warnings });
      show({ canCorrect: true, correctionLotId: 'lot-2' });
      expect(await screen.findByLabelText('Lot')).toHaveValue('lot-2');
      expect(screen.getByLabelText('Lot')).toHaveFocus();
      const button = screen.getByRole('button', { name: 'Save correction' });
      expect(button).toBeDisabled();
      fireEvent.change(screen.getByLabelText('Reason'), { target: { value: ' Torn bag ' } });
      fireEvent.change(screen.getByLabelText('Amount (kg)'), { target: { value: '-0.25' } });
      fireEvent.click(button);
      expect(await screen.findByText('Stock changed by -0.25 kg.')).toBeInTheDocument();
      expect(screen.getByText('Server warning: negative_stock -0.5')).toBeInTheDocument();
      expect(api.correctStock).toHaveBeenCalledWith(
        'workspace',
        {
          lot_id: 'lot-2',
          movement: { kind: 'adjust', quantity: -0.25, unit: 'kg' },
          reason: 'Torn bag',
        },
        'intent-1',
      );
      expect(onSaved).toHaveBeenCalledTimes(1);
    });

    it('refuses a zero difference, accepts a zero amount and keeps the key on a retry', async () => {
      const { movement, warnings } = movementResult();
      api.correctStock
        .mockRejectedValueOnce(new Error('network'))
        .mockResolvedValue({ movement, warnings });
      show({ canCorrect: true });
      fireEvent.change(await screen.findByLabelText('Amount (kg)'), { target: { value: '0' } });
      fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Empty' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save correction' }));
      expect(screen.getByText(/Enter an amount other than zero/)).toBeInTheDocument();
      expect(api.correctStock).not.toHaveBeenCalled();
      fireEvent.change(screen.getByLabelText('Correction type'), { target: { value: 'count' } });
      fireEvent.click(screen.getByRole('button', { name: 'Save correction' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Retry' }));
      await waitFor(() => expect(onSaved).toHaveBeenCalled());
      const calls = api.correctStock.mock.calls;
      expect(calls).toHaveLength(2);
      expect(calls[1]).toEqual(calls[0]);
      expect(calls[0]![1].movement).toEqual({ kind: 'count', quantity: 0, unit: 'kg' });
    });
  });
});
