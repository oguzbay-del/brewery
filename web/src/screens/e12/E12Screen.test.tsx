import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E12Screen, type E12ScreenProps } from './E12Screen';

afterEach(cleanup);

function props(overrides: Partial<E12ScreenProps> = {}): E12ScreenProps {
  return {
    title: 'T',
    profileLabel: 'Profile',
    profileOptions: [{ label: 'Source', value: 'p1' }],
    profileId: 'p1',
    onProfileChange: vi.fn(),
    saltsLegend: 'Salts',
    salts: [{ id: 'gypsum', label: 'Gypsum', unit: 'g', value: 2 }],
    onSaltChange: vi.fn(),
    acidLegend: 'Acids',
    acids: [{ id: 'lactic', label: 'Lactic', unit: 'ml', value: null }],
    onAcidChange: vi.fn(),
    calculateLabel: 'Calculate',
    onCalculate: vi.fn(),
    resultsLegend: 'Results',
    results: [],
    ...overrides,
  };
}

describe('E12Screen', () => {
  it('calls onCalculate and renders results and the pH note', () => {
    const onCalculate = vi.fn();
    render(
      <E12Screen
        {...props({
          onCalculate,
          results: [{ id: 'ph', label: 'Mash pH', value: '5.4' }],
          phNote: { tone: 'warning', title: 'High pH' },
        })}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Calculate' }));
    expect(onCalculate).toHaveBeenCalledTimes(1);
    expect(screen.getByText('5.4')).toBeInTheDocument();
    expect(screen.getByText('High pH')).toBeInTheDocument();
  });

  it('disables calculate while calculating', () => {
    render(<E12Screen {...props({ isCalculating: true })} />);
    expect(screen.getByRole('button', { name: 'Calculate' })).toBeDisabled();
  });

  it.each(['loading', 'empty', 'error', 'forbidden'] as const)('renders %s state only', (kind) => {
    render(<E12Screen {...props({ state: { kind, title: `state-${kind}` } })} />);
    expect(screen.getByText(`state-${kind}`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Calculate' })).toBeNull();
  });
});
