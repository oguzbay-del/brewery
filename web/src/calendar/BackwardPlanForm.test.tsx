import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import BackwardPlanForm from './BackwardPlanForm';
import { createBackwardPlan, listPlanRecipes } from './api';
import type { BackwardPlanResult } from './api';
import type { CalendarText } from './text';

vi.mock('./api', () => ({
  createBackwardPlan: vi.fn(),
  listPlanRecipes: vi.fn(),
}));

const mockedCreate = vi.mocked(createBackwardPlan);
const mockedRecipes = vi.mocked(listPlanRecipes);

const strings = {
  planTitle: 'Backward plan',
  recipeVersion: 'Recipe version',
  readyDate: 'Ready date',
  plan: 'Plan',
  error: 'Check the plan form',
  brewDate: 'Brew date',
  fermentationDays: 'Fermentation days',
  conditioningDays: 'Conditioning days',
  chooseRecipe: 'Choose a recipe',
  recipesLoading: 'Loading recipes',
  recipesEmpty: 'No recipes',
  recipesError: 'Recipes failed',
  retry: 'Retry',
  approvedVersion: (recipe: string) => `${recipe} (approved)`,
  draftVersion: (recipe: string) => `${recipe} (draft)`,
} as unknown as CalendarText;

const result = {
  brew_date: '2026-01-10',
  fermentation_days: 7,
  conditioning_days: 14,
} as unknown as BackwardPlanResult;

beforeEach(() => {
  mockedCreate.mockReset();
  mockedRecipes.mockReset();
  mockedRecipes.mockResolvedValue([
    { name: 'Pale Ale', approved_version_id: 'rv-1', draft_version_id: 'rv-2' },
    { name: 'Stout', approved_version_id: null, draft_version_id: 'rv-3' },
  ] as unknown as Awaited<ReturnType<typeof listPlanRecipes>>);
});

async function chooseVersion(id: string) {
  await screen.findByRole('option', { name: 'Pale Ale (approved)' });
  fireEvent.change(screen.getByLabelText('Recipe version'), { target: { value: id } });
}

it('BackwardPlanForm requires a target date', async () => {
  render(<BackwardPlanForm workspaceId="ws-1" strings={strings} />);

  await chooseVersion('rv-1');
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));

  expect(screen.getByRole('alert').textContent).toBe('Check the plan form');
  expect(mockedCreate).not.toHaveBeenCalled();
});

it('BackwardPlanForm requires a recipe version', async () => {
  render(<BackwardPlanForm workspaceId="ws-1" strings={strings} />);

  await screen.findByRole('option', { name: 'Pale Ale (approved)' });
  fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-01-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));

  expect(screen.getByRole('alert').textContent).toBe('Check the plan form');
  expect(mockedCreate).not.toHaveBeenCalled();
});

it('BackwardPlanForm submits the target date and recipe version', async () => {
  mockedCreate.mockResolvedValue(result);
  render(<BackwardPlanForm workspaceId="ws-1" strings={strings} />);

  await chooseVersion('rv-1');
  fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-01-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));

  await waitFor(() => {
    expect(mockedCreate).toHaveBeenCalledWith('ws-1', {
      recipe_version_id: 'rv-1',
      ready_date: '2026-01-01',
    });
  });
});

it('BackwardPlanForm offers the approved and the draft version by recipe name', async () => {
  render(<BackwardPlanForm workspaceId="ws-1" strings={strings} />);

  expect(screen.getByRole('combobox', { name: 'Recipe version' })).toBeDisabled();
  expect(await screen.findByRole('option', { name: 'Pale Ale (approved)' })).toHaveValue('rv-1');
  expect(screen.getByRole('option', { name: 'Pale Ale (draft)' })).toHaveValue('rv-2');
  expect(screen.getByRole('option', { name: 'Stout (draft)' })).toHaveValue('rv-3');
  expect(screen.getAllByRole('option')).toHaveLength(4);
  expect(mockedRecipes).toHaveBeenCalledWith('ws-1', expect.any(AbortSignal));
});

it('BackwardPlanForm loads the recipes again after an error', async () => {
  mockedRecipes.mockRejectedValueOnce(new Error('down'));
  render(<BackwardPlanForm workspaceId="ws-1" strings={strings} />);

  expect(await screen.findByRole('alert')).toHaveTextContent('Recipes failed');
  fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

  expect(await screen.findByRole('option', { name: 'Pale Ale (approved)' })).toBeInTheDocument();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('BackwardPlanForm sends one request for a double submit', async () => {
  mockedCreate.mockReturnValue(new Promise<BackwardPlanResult>(() => {}));
  render(<BackwardPlanForm workspaceId="ws-1" strings={strings} />);

  await chooseVersion('rv-1');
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

  await chooseVersion('rv-1');
  fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-01-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));

  const brewDate = await screen.findByText('Jan 10, 2026');
  expect(brewDate.textContent).toBe('Jan 10, 2026');
  expect(screen.getByText('7').textContent).toBe('7');
  expect(screen.getByText('14').textContent).toBe('14');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('BackwardPlanForm shows an error when the server rejects the plan', async () => {
  mockedCreate.mockRejectedValue(new Error('failed'));
  render(<BackwardPlanForm workspaceId="ws-1" strings={strings} />);

  await chooseVersion('rv-1');
  fireEvent.change(screen.getByLabelText('Ready date'), { target: { value: '2026-01-01' } });
  fireEvent.click(screen.getByRole('button', { name: 'Plan' }));

  await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Check the plan form'));
  expect(screen.queryByText('Jan 10, 2026')).toBeNull();
  expect(screen.getByRole('button', { name: 'Plan' })).toBeEnabled();
});
