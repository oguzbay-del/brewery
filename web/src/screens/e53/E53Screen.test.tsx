import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E53Screen, type E53ScreenProps } from './E53Screen';

afterEach(cleanup);

function props(overrides: Partial<E53ScreenProps> = {}): E53ScreenProps {
  return {
    title: 'Water report',
    nameLabel: 'Name',
    name: 'Tap',
    onNameChange: vi.fn(),
    ionsLegend: 'Ions',
    ions: [
      { id: 'ca', label: 'Calcium', unit: 'ppm', value: 50 },
      { id: 'mg', label: 'Magnesium', unit: 'ppm', value: null, error: 'Required' },
    ],
    onIonChange: vi.fn(),
    submitLabel: 'Save',
    onSubmit: vi.fn(),
    ...overrides,
  };
}

describe('E53Screen', () => {
  it('shows per-ion errors', () => {
    render(<E53Screen {...props()} />);
    expect(screen.getByText('Required')).toBeInTheDocument();
  });

  it('submits when no field is invalid', () => {
    const p = props({ ions: [{ id: 'ca', label: 'Calcium', unit: 'ppm', value: 50 }] });
    render(<E53Screen {...p} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(p.onSubmit).toHaveBeenCalledTimes(1);
  });

  it('reports a name change', () => {
    const p = props();
    render(<E53Screen {...p} />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Well' } });
    expect(p.onNameChange).toHaveBeenCalledWith('Well');
  });

  it.each([{ isReadOnly: true }, { isSubmitting: true }])('disables save for %o', (extra) => {
    render(<E53Screen {...props(extra)} />);
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it.each(['loading', 'empty', 'error', 'forbidden'] as const)('renders %s state only', (kind) => {
    render(<E53Screen {...props({ state: { kind, title: `state-${kind}` } })} />);
    expect(screen.getByText(`state-${kind}`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
  });
});
