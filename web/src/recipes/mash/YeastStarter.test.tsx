import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({ listYeasts: vi.fn(), calculateYeastStarter: vi.fn() }));
vi.mock('./starterApi', () => api);

import { YeastStarter } from './YeastStarter';
import { starterLabels } from './starterLabels.fixture';

const yeast = {
  id: 'y-1',
  name: 'US-05',
  manufacturer: 'Fermentis',
  kind: 'yeast',
  detail: { total_cells_billion: 200 },
};
const plan = {
  viability_pct: 78,
  required_cells_billion: 200,
  steps: [{ volume_l: 1.5, dme_g: 150, expected_cells_billion: 190 }],
  total_dme_g: 150,
  warnings: ['target_not_reached'],
};

function renderStarter() {
  render(<YeastStarter workspaceId="w" labels={starterLabels} locale="en" today="2026-12-19" />);
}

async function fillForm() {
  fireEvent.change(await screen.findByLabelText('Yeast'), { target: { value: 'y-1' } });
  await fillFormWithoutYeast();
}

async function fillFormWithoutYeast() {
  fireEvent.change(screen.getByLabelText('Wort volume (L)'), { target: { value: '20' } });
  fireEvent.change(screen.getByLabelText('Original gravity (SG)'), { target: { value: '1.05' } });
  fireEvent.click(screen.getByRole('button', { name: 'Calculate starter' }));
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('YeastStarter', () => {
  it('sends the inputs to the server and shows the plan', async () => {
    api.listYeasts.mockResolvedValue({ items: [yeast], next_cursor: null });
    api.calculateYeastStarter.mockResolvedValue(plan);
    renderStarter();
    await fillForm();
    await waitFor(() =>
      expect(api.calculateYeastStarter).toHaveBeenCalledWith('w', {
        yeast_id: 'y-1',
        quantity: 1,
        packaged_on: '2026-12-19',
        method: 'stir_plate',
        volume_l: 20,
        og_sg: 1.05,
        target_cells_billion: null,
      }),
    );
    expect(await screen.findByText('78 %')).toBeInTheDocument();
    expect(screen.getByText('200 billion cells')).toBeInTheDocument();
    expect(screen.getAllByText('150 g')).toHaveLength(2);
    expect(screen.getByText('1.5 L')).toBeInTheDocument();
    expect(screen.getByText('Target not reached')).toBeInTheDocument();
  });

  it.each([null, 0, -5])('asks for the cells per pack for a stored value of %s', async (stored) => {
    api.listYeasts.mockResolvedValue({
      items: [{ ...yeast, detail: { total_cells_billion: stored } }],
      next_cursor: null,
    });
    api.calculateYeastStarter.mockResolvedValue(plan);
    renderStarter();
    fireEvent.change(await screen.findByLabelText('Yeast'), { target: { value: 'y-1' } });
    fireEvent.change(screen.getByLabelText('Cells per pack (billion)'), {
      target: { value: '100' },
    });
    expect(screen.getByText('Read the number from the package.')).toBeInTheDocument();
    await fillFormWithoutYeast();
    await waitFor(() => expect(api.calculateYeastStarter).toHaveBeenCalled());
    expect(api.calculateYeastStarter.mock.calls[0]?.[1]).toMatchObject({
      cells_per_pack_billion: 100,
    });
  });

  it('shows the validation answer of the server', async () => {
    api.listYeasts.mockResolvedValue({ items: [yeast], next_cursor: null });
    api.calculateYeastStarter.mockRejectedValue(new ApiError(422, null));
    renderStarter();
    await fillForm();
    expect(await screen.findByText('Check the values')).toBeInTheDocument();
  });

  it('shows the permission answer for 403', async () => {
    api.listYeasts.mockResolvedValue({ items: [yeast], next_cursor: null });
    api.calculateYeastStarter.mockRejectedValue(new ApiError(403, null));
    renderStarter();
    await fillForm();
    expect(await screen.findByText('No permission')).toBeInTheDocument();
  });

  it('shows the empty state without yeasts', async () => {
    api.listYeasts.mockResolvedValue({ items: [], next_cursor: null });
    renderStarter();
    expect(await screen.findByText('No yeasts')).toBeInTheDocument();
    expect(api.calculateYeastStarter).not.toHaveBeenCalled();
  });

  it('shows an error when the yeasts do not load', async () => {
    api.listYeasts.mockRejectedValue(new ApiError(500, null));
    renderStarter();
    expect(await screen.findByText('Yeasts failed')).toBeInTheDocument();
  });

  it('does not calculate on render', async () => {
    api.listYeasts.mockResolvedValue({ items: [yeast], next_cursor: null });
    renderStarter();
    expect(await screen.findByLabelText('Yeast')).toBeInTheDocument();
    expect(api.calculateYeastStarter).not.toHaveBeenCalled();
  });

  it('clears the plan when an input changes after a successful calculation', async () => {
    api.listYeasts.mockResolvedValue({ items: [yeast], next_cursor: null });
    api.calculateYeastStarter.mockResolvedValue(plan);
    renderStarter();
    await fillForm();
    expect(await screen.findByText('78 %')).toBeInTheDocument();
    expect(screen.getByText('Target not reached')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Wort volume (L)'), { target: { value: '25' } });

    expect(screen.queryByText('78 %')).not.toBeInTheDocument();
    expect(screen.queryByText('200 billion cells')).not.toBeInTheDocument();
    expect(screen.queryByText('150 g')).not.toBeInTheDocument();
    expect(screen.queryByText('Target not reached')).not.toBeInTheDocument();
  });

  it('ignores a pending answer after an input change and shows the new plan', async () => {
    api.listYeasts.mockResolvedValue({ items: [yeast], next_cursor: null });
    let resolvePending: (value: typeof plan) => void = () => {};
    const pendingPlan = new Promise<typeof plan>((resolve) => {
      resolvePending = resolve;
    });
    api.calculateYeastStarter.mockReturnValueOnce(pendingPlan);
    renderStarter();
    await fillForm();
    expect(api.calculateYeastStarter).toHaveBeenCalledTimes(1);

    fireEvent.change(screen.getByLabelText('Wort volume (L)'), { target: { value: '25' } });
    await act(async () => {
      resolvePending(plan);
      await pendingPlan;
    });
    expect(screen.queryByText('78 %')).not.toBeInTheDocument();
    expect(screen.queryByText('Target not reached')).not.toBeInTheDocument();

    const nextPlan = { ...plan, viability_pct: 81, required_cells_billion: 210 };
    api.calculateYeastStarter.mockResolvedValue(nextPlan);
    fireEvent.click(screen.getByRole('button', { name: 'Calculate starter' }));

    expect(await screen.findByText('81 %')).toBeInTheDocument();
    expect(screen.getByText('210 billion cells')).toBeInTheDocument();
    expect(api.calculateYeastStarter).toHaveBeenCalledTimes(2);
    expect(api.calculateYeastStarter).toHaveBeenLastCalledWith('w', {
      yeast_id: 'y-1',
      quantity: 1,
      packaged_on: '2026-12-19',
      method: 'stir_plate',
      volume_l: 25,
      og_sg: 1.05,
      target_cells_billion: null,
    });
  });
});
