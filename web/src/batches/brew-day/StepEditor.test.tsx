import { useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { addBrewDayStep, listBrewDaySteps, reorderBrewDaySteps, type BrewDayStep } from './api';
import { StepEditor } from './StepEditor';

vi.mock('../../i18n/catalog', async (original) => ({
  ...(await original<typeof import('../../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));
vi.mock('./api', () => ({
  addBrewDayStep: vi.fn(),
  listBrewDaySteps: vi.fn(),
  reorderBrewDaySteps: vi.fn(),
}));

function makeStep(id: string, position: number, status = 'pending'): BrewDayStep {
  return { id, batch_id: 'b', position, kind: 'prepare', name: id, status, version: 1 };
}
const page = (items: BrewDayStep[]) => ({ items, next_cursor: null });
const mash = makeStep('Mash', 0, 'done');
const boil = makeStep('Boil it', 1);
const cool = makeStep('Cool it', 2);

function Host({ initial }: { initial: BrewDayStep[] }) {
  const [steps, setSteps] = useState(initial);
  return (
    <StepEditor workspaceId="w" batchId="b" steps={steps} onSteps={setSteps}>
      {(moves) =>
        steps.map((step) => (
          <div key={step.id} data-testid="row">
            {step.name}
            {moves(step)}
          </div>
        ))
      }
    </StepEditor>
  );
}
const conflict = (code: string) =>
  new ApiError(409, { code: 'conflict', errors: [{ field: '/step_ids', code }] } as never);
const rows = () => screen.getAllByTestId('row').map((row) => row.textContent);

describe('StepEditor', () => {
  beforeEach(() => {
    vi.mocked(addBrewDayStep).mockReset();
    vi.mocked(listBrewDaySteps).mockReset();
    vi.mocked(reorderBrewDaySteps).mockReset();
  });

  it('adds a step behind the last step that started', async () => {
    const added = { ...makeStep('Decoction', 1), kind: 'custom', plan_position: null };
    vi.mocked(addBrewDayStep).mockResolvedValue(added);
    vi.mocked(listBrewDaySteps).mockResolvedValue(page([mash, added, boil, cool]));
    render(<Host initial={[mash, boil, cool]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add step' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(addBrewDayStep).not.toHaveBeenCalled();
    expect(dialog).toHaveTextContent('Enter a name');

    fireEvent.change(within(dialog).getByRole('textbox', { name: /Step name/ }), {
      target: { value: ' Decoction ' },
    });
    fireEvent.change(within(dialog).getByRole('textbox', { name: /duration/ }), {
      target: { value: '12.5' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(rows()).toEqual(['Mash', 'Decoction', 'Boil it', 'Cool it']));
    expect(addBrewDayStep).toHaveBeenCalledWith(
      'w',
      'b',
      { name: 'Decoction', duration_min: 12.5, after_step_id: 'Mash' },
      expect.any(String),
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('repeats a failed add with the same key', async () => {
    vi.mocked(addBrewDayStep).mockRejectedValue(new TypeError('offline'));
    render(<Host initial={[boil]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Add step' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /Step name/ }), {
      target: { value: 'Clean' },
    });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('could not be changed');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(addBrewDayStep).toHaveBeenCalledTimes(2));
    const [first, second] = vi.mocked(addBrewDayStep).mock.calls;
    expect(second?.[3]).toBe(first?.[3]);
  });

  it('moves only the waiting steps and keeps the focus on the moved step', async () => {
    vi.mocked(reorderBrewDaySteps).mockResolvedValue(
      page([mash, { ...cool, position: 1 }, { ...boil, position: 2 }]),
    );
    render(<Host initial={[mash, boil, cool]} />);
    expect(screen.queryByRole('button', { name: /^Move/ })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Change order' }));
    expect(screen.queryByRole('button', { name: 'Move Mash down' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move Boil it up' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Move Cool it up' }));

    await waitFor(() => expect(rows()).toEqual(['Mash', 'Cool it', 'Boil it']));
    expect(reorderBrewDaySteps).toHaveBeenCalledWith('w', 'b', ['Mash', 'Cool it', 'Boil it']);
    expect(screen.getByText('Cool it is now step 2.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Move Cool it down' })).toHaveFocus();
  });

  it('reads the steps again when they changed in the meantime', async () => {
    vi.mocked(reorderBrewDaySteps).mockRejectedValue(conflict('steps_changed'));
    vi.mocked(listBrewDaySteps).mockResolvedValue(page([mash, { ...boil, status: 'done' }, cool]));
    render(<Host initial={[mash, boil, cool]} />);

    fireEvent.click(screen.getByRole('button', { name: 'Change order' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Cool it up' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('The list is up to date now');
    expect(screen.queryByRole('button', { name: 'Move Boil it down' })).not.toBeInTheDocument();
  });
});
