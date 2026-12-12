import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import BackwardPlanForm from './BackwardPlanForm';
import { createBackwardPlan } from './api';
import type { BackwardPlanResult } from './api';
import type { CalendarText } from './text';

vi.mock('./api', () => ({
  createBackwardPlan: vi.fn(),
}));

const mockedCreate = vi.mocked(createBackwardPlan);

const strings = {
  planTitle: 'Backward plan',
  recipeVersion: 'Recipe version',
  readyDate: 'Ready date',
  plan: 'Plan',
  error: 'Check the plan form',
  brewDate: 'Brew date',
  fermentationDays: 'Fermentation days',
  conditioningDays: 'Conditioning days',
} as unknown as CalendarText;

const result = {
  brew_date: '2026-01-10',
  fermentation_days: 7,
  conditioning_days: 14,
} as unknown as BackwardPlanResult;

beforeEach(() => {
  mockedCreate.mockReset();
});

it('BackwardPlanForm requires a target date', () => {
  render(<BackwardPlanForm workspaceId="ws-1" strings={strings} />);

  fireEvent.change(screen.getByLabelText('Recipe version'), { target: { value: 'rv-1' } });
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));

  expect(screen.getByRole('alert').textContent).toBe('Check the plan form');
  expect(mockedCreate).not.toHaveBeenCalled();
});

it('BackwardPlanForm rejects a whitespace-only recipe version', () => {
  render(<BackwardPlanForm workspaceId="ws-1" strings={strings} />);

  fireEvent.change(screen.getByLabelText('Recipe version'), { target: { value: '   ' } });
  fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-01-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));

  expect(screen.getByRole('alert').textContent).toBe('Check the plan form');
  expect(mockedCreate).not.toHaveBeenCalled();
});

it('BackwardPlanForm submits the target date and recipe version', async () => {
  mockedCreate.mockResolvedValue(result);
  render(<BackwardPlanForm workspaceId="ws-1" strings={strings} />);

  fireEvent.change(screen.getByLabelText('Recipe version'), { target: { value: 'rv-1' } });
  fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-01-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));

  await waitFor(() => {
    expect(mockedCreate).toHaveBeenCalledWith('ws-1', {
      recipe_version_id: 'rv-1',
      ready_date: '2026-01-01',
    });
  });
});

it('BackwardPlanForm trims the recipe version', async () => {
  mockedCreate.mockResolvedValue(result);
  render(<BackwardPlanForm workspaceId="ws-1" strings={strings} />);

  fireEvent.change(screen.getByLabelText('Recipe version'), { target: { value: '  rv-1  ' } });
  fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-01-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));

  await waitFor(() => {
    expect(mockedCreate).toHaveBeenCalledWith('ws-1', {
      recipe_version_id: 'rv-1',
      ready_date: '2026-01-01',
    });
  });
});

it('BackwardPlanForm sends one request for a double submit', async () => {
  mockedCreate.mockReturnValue(new Promise<BackwardPlanResult>(() => {}));
  render(<BackwardPlanForm workspaceId="ws-1" strings={strings} />);

  fireEvent.change(screen.getByLabelText('Recipe version'), { target: { value: 'rv-1' } });
  fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-01-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));

  await waitFor(() => expect(mockedCreate).toHaveBeenCalledTimes(1));
  expect(screen.getByRole('button', { name: 'Plan' })).toBeDisabled();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('BackwardPlanForm shows the server result unchanged', async () => {
  mockedCreate.mockResolvedValue(result);
  render(<BackwardPlanForm workspaceId="ws-1" strings={strings} />);

  fireEvent.change(screen.getByLabelText('Recipe version'), { target: { value: 'rv-1' } });
  fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-01-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));

  const brewDate = await screen.findByText('2026-01-10');
  expect(brewDate.textContent).toBe('2026-01-10');
  expect(screen.getByText('7').textContent).toBe('7');
  expect(screen.getByText('14').textContent).toBe('14');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('BackwardPlanForm shows an error when the server rejects the plan', async () => {
  mockedCreate.mockRejectedValue(new Error('failed'));
  render(<BackwardPlanForm workspaceId="ws-1" strings={strings} />);

  fireEvent.change(screen.getByLabelText('Recipe version'), { target: { value: 'rv-1' } });
  fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-01-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));

  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Check the plan form'));
  expect(screen.queryByText('2026-01-10')).toBeNull();
  expect(screen.getByRole('button', { name: 'Plan' })).toBeEnabled();
});
