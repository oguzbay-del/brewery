import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { AlternativeRecipeForm, type AlternativeRecipeLabels } from './AlternativeRecipeForm';

const { createRecipe, newIdempotencyKey } = vi.hoisted(() => ({
  createRecipe: vi.fn(),
  newIdempotencyKey: vi.fn(() => '0192f1c0-7a3b-7000-8000-000000000001'),
}));

vi.mock('../draft/api', () => ({ createRecipe, newIdempotencyKey }));

const labels: AlternativeRecipeLabels = {
  title: 'Alternative recipe',
  description: 'Create a server-calculated draft.',
  name: 'Name',
  kind: 'Kind',
  kinds: { mead: 'Mead', cider: 'Cider', seltzer: 'Seltzer' },
  batchVolume: 'Batch volume',
  efficiency: 'Efficiency',
  targetGravity: 'Target gravity',
  create: 'Create draft',
  creating: 'Creating',
  invalidForm: 'Enter a name and a positive batch volume.',
  denied: 'You cannot create recipes.',
  readOnly: 'This workspace is read-only.',
  error: 'The draft could not be created.',
  created: 'Draft created.',
};

beforeEach(() => {
  createRecipe.mockReset();
  newIdempotencyKey.mockClear();
});

function show(canWrite = true) {
  const onCreated = vi.fn();
  render(
    <AlternativeRecipeForm
      workspaceId="workspace-1"
      canWrite={canWrite}
      labels={labels}
      onCreated={onCreated}
    />,
  );
  return onCreated;
}

function fill(kind = 'cider') {
  fireEvent.change(screen.getByLabelText(labels.name), { target: { value: 'Dry cider' } });
  fireEvent.change(screen.getByLabelText(labels.kind), { target: { value: kind } });
  fireEvent.change(screen.getByLabelText(labels.batchVolume), { target: { value: '20' } });
  fireEvent.change(screen.getByLabelText(labels.efficiency), { target: { value: '75' } });
  fireEvent.change(screen.getByLabelText(labels.targetGravity), { target: { value: '1.055' } });
}

describe('AlternativeRecipeForm', () => {
  it.each(['mead', 'cider', 'seltzer'])(
    'creates a %s recipe draft through the server',
    async (kind) => {
      const recipe = { id: 'recipe-1', name: 'Dry cider' };
      createRecipe.mockResolvedValue(recipe);
      const onCreated = show();

      fill(kind);
      fireEvent.click(screen.getByRole('button', { name: labels.create }));

      expect(createRecipe).toHaveBeenCalledWith(
        'workspace-1',
        {
          name: 'Dry cider',
          version: {
            kind,
            batch_volume_l: 20,
            efficiency_pct: 75,
            target_og_sg: 1.055,
          },
        },
        '0192f1c0-7a3b-7000-8000-000000000001',
      );
      expect(await screen.findByText(labels.created)).toBeInTheDocument();
      expect(onCreated).toHaveBeenCalledWith(recipe);
    },
  );

  it('clears the previous success when editing and waits for the next server result', async () => {
    const first = { id: 'recipe-1', name: 'Dry cider' };
    const second = { id: 'recipe-2', name: 'New cider' };
    let resolveSecond: (recipe: typeof second) => void = () => {};
    const pending = new Promise<typeof second>((resolve) => {
      resolveSecond = resolve;
    });
    createRecipe.mockResolvedValueOnce(first).mockReturnValueOnce(pending);
    const onCreated = show();
    fill();
    fireEvent.click(screen.getByRole('button', { name: labels.create }));
    expect(await screen.findByText(labels.created)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText(labels.name), { target: { value: second.name } });
    expect(screen.queryByText(labels.created)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: labels.create }));
    expect(screen.queryByText(labels.created)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: labels.creating })).toBeDisabled();
    expect(onCreated).toHaveBeenCalledTimes(1);

    await act(async () => resolveSecond(second));
    expect(screen.getByText(labels.created)).toBeInTheDocument();
    expect(onCreated).toHaveBeenLastCalledWith(second);
  });

  it('offers only the documented recipe kinds', () => {
    show();
    const select = screen.getByLabelText(labels.kind) as HTMLSelectElement;
    expect(Array.from(select.options, (option) => option.value)).toEqual([
      'mead',
      'cider',
      'seltzer',
    ]);
  });

  it('validates required client input without creating a request', () => {
    show();
    fireEvent.click(screen.getByRole('button', { name: labels.create }));
    expect(screen.getByText(labels.invalidForm)).toBeInTheDocument();
    expect(createRecipe).not.toHaveBeenCalled();
    fill();
    expect(screen.queryByText(labels.invalidForm)).not.toBeInTheDocument();
  });

  it('fails closed for read-only access', () => {
    show(false);
    expect(screen.getByText(labels.readOnly)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: labels.create })).toBeDisabled();
  });

  it('shows a permission-specific error after a denied request', async () => {
    createRecipe.mockRejectedValue(new ApiError(403, null));
    show();
    fill();
    fireEvent.click(screen.getByRole('button', { name: labels.create }));
    expect(await screen.findByText(labels.denied)).toBeInTheDocument();
  });

  it('shows the error state when the server rejects the draft', async () => {
    createRecipe.mockRejectedValue(new ApiError(500, null));
    const onCreated = show();
    fill('mead');
    fireEvent.click(screen.getByRole('button', { name: labels.create }));

    expect(await screen.findByText(labels.error)).toBeInTheDocument();
    expect(onCreated).not.toHaveBeenCalled();
  });

  it('reports secure key generation failure without creating a recipe', () => {
    newIdempotencyKey.mockImplementationOnce(() => {
      throw new Error('Secure UUID generation is unavailable');
    });
    show();
    fill();
    fireEvent.click(screen.getByRole('button', { name: labels.create }));

    expect(screen.getByText(labels.error)).toBeInTheDocument();
    expect(createRecipe).not.toHaveBeenCalled();
  });
});
