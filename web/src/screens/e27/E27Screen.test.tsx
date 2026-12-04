import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E27Screen, type E27ScreenProps } from './E27Screen';

afterEach(cleanup);

function props(overrides: Partial<E27ScreenProps> = {}): E27ScreenProps {
  return {
    title: 'Profile',
    nameLabel: 'Name',
    name: 'Ale',
    onNameChange: vi.fn(),
    stepsLegend: 'Steps',
    stepNameLabel: 'Step',
    temperatureLabel: 'Temp',
    temperatureUnit: 'C',
    daysLabel: 'Days',
    daysUnit: 'd',
    steps: [{ id: 's1', name: 'Primary', temperature: 18, days: 7 }],
    onStepChange: vi.fn(),
    addStepLabel: 'Add step',
    onAddStep: vi.fn(),
    removeStepLabel: (step) => `Remove ${step.name}`,
    onRemoveStep: vi.fn(),
    saveLabel: 'Save',
    onSave: vi.fn(),
    ...overrides,
  };
}

describe('E27Screen', () => {
  it('reports add, remove and save actions', () => {
    const p = props();
    render(<E27Screen {...p} />);
    fireEvent.click(screen.getByRole('button', { name: 'Add step' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Primary' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(p.onAddStep).toHaveBeenCalledTimes(1);
    expect(p.onRemoveStep).toHaveBeenCalledWith('s1');
    expect(p.onSave).toHaveBeenCalledTimes(1);
  });

  it('reports a step name change', () => {
    const p = props();
    render(<E27Screen {...p} />);
    fireEvent.change(screen.getByLabelText('Step'), { target: { value: 'Cold' } });
    expect(p.onStepChange).toHaveBeenCalledWith('s1', { name: 'Cold' });
  });

  it('disables actions when read-only or saving and shows the name error', () => {
    render(<E27Screen {...props({ isReadOnly: true, nameError: 'Required' })} />);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add step' })).toBeDisabled();
    expect(screen.getByText('Required')).toBeInTheDocument();
  });

  it.each(['loading', 'empty', 'error', 'forbidden'] as const)('renders %s state only', (kind) => {
    render(<E27Screen {...props({ state: { kind, title: `state-${kind}` } })} />);
    expect(screen.getByText(`state-${kind}`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });
});
