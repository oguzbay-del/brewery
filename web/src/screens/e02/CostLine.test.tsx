import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { getLocale } from '../../i18n/locale';
import { translate } from '../../i18n/catalog';
import { CostLine } from './CostLine';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('../../api/client', () => ({ apiFetch }));

const cost = {
  cost_per_l: '1.841',
  currency: 'USD',
  estimated: false,
  lines: [],
  unpriced: [],
  volume_l: 23,
};
const t = (key: string, params = {}) => translate(key, getLocale(), params);
const money = () =>
  t('ui.recipe_cost.per_litre', {
    amount: new Intl.NumberFormat(getLocale(), { style: 'currency', currency: 'USD' }).format(
      1.841,
    ),
  });

function renderLine(permissions: string[] = ['cost.view']) {
  return render(<CostLine workspaceId="ws 1" versionId="v1" permissions={permissions} />);
}

beforeEach(() => {
  apiFetch.mockReset();
});
afterEach(() => cleanup());

describe('CostLine', () => {
  it('shows the server cost per litre', async () => {
    apiFetch.mockResolvedValue(cost);
    renderLine();
    expect(await screen.findByText(money())).toBeInTheDocument();
    expect(screen.queryByText(t('ui.recipe_cost.estimated'))).not.toBeInTheDocument();
    expect(apiFetch).toHaveBeenCalledWith('/v1/workspaces/ws%201/recipe-versions/v1/cost', {
      method: 'POST',
      signal: expect.any(AbortSignal),
    });
  });

  it('marks an estimate and counts the unpriced lines', async () => {
    const skipped = { kind: 'misc', line_id: 'a', name: 'Irish moss', reason: 'no_price' };
    apiFetch.mockResolvedValue({
      ...cost,
      estimated: true,
      unpriced: [skipped, { ...skipped, line_id: 'b' }],
    });
    renderLine();
    expect(await screen.findByText(t('ui.recipe_cost.estimated'))).toBeInTheDocument();
    expect(screen.getByText(t('ui.recipe_cost.unpriced', { count: 2 }))).toBeInTheDocument();
  });

  it('shows "no prices" when no line has a price', async () => {
    apiFetch.mockResolvedValue({
      ...cost,
      cost_per_l: null,
      currency: null,
      unpriced: [{ kind: 'misc', line_id: 'a', name: 'x', reason: 'no_price' }],
    });
    renderLine();
    expect(await screen.findByText(t('ui.recipe_cost.no_prices'))).toBeInTheDocument();
    expect(screen.getByText(t('ui.recipe_cost.unpriced_one'))).toBeInTheDocument();
  });

  it('shows an error and retries', async () => {
    apiFetch.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(cost);
    renderLine();
    expect(await screen.findByRole('alert')).toHaveTextContent(t('ui.recipe_cost.error'));
    fireEvent.click(screen.getByRole('button', { name: t('ui.recipe_cost.retry') }));
    expect(await screen.findByText(money())).toBeInTheDocument();
  });

  it('makes no request without cost.view', () => {
    const view = renderLine(['recipe.edit']);
    expect(view.container).toBeEmptyDOMElement();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('hides the line on a 403 answer', async () => {
    apiFetch.mockRejectedValue(new ApiError(403, null));
    const view = renderLine();
    await waitFor(() => expect(view.container).toBeEmptyDOMElement());
    expect(apiFetch).toHaveBeenCalledTimes(1);
  });
});
