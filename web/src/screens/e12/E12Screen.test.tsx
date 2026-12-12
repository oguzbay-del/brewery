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
    acids: [
      {
        id: 'lactic',
        volumeLabel: 'Lactic acid, volume',
        volumeUnit: 'ml',
        volume: 1,
        concentrationLabel: 'Lactic acid, concentration',
        concentrationUnit: '%',
        concentration: 88,
      },
    ],
    onAcidVolumeChange: vi.fn(),
    onAcidConcentrationChange: vi.fn(),
    calculateLabel: 'Calculate',
    onCalculate: vi.fn(),
    resultsLegend: 'Results',
    matchLabel: 'Profile match',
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

  it('reports the salt amount', () => {
    const onSaltChange = vi.fn();
    render(<E12Screen {...props({ onSaltChange })} />);
    const gypsum = screen.getByLabelText(/Gypsum/);
    fireEvent.change(gypsum, { target: { value: '4' } });
    fireEvent.blur(gypsum);
    expect(onSaltChange).toHaveBeenCalledWith('gypsum', 4);
  });

  it('reports the acid volume and the acid concentration', () => {
    const onAcidVolumeChange = vi.fn();
    const onAcidConcentrationChange = vi.fn();
    render(<E12Screen {...props({ onAcidVolumeChange, onAcidConcentrationChange })} />);
    const volume = screen.getByLabelText(/Lactic acid, volume/);
    fireEvent.change(volume, { target: { value: '2' } });
    fireEvent.blur(volume);
    const concentration = screen.getByLabelText(/Lactic acid, concentration/);
    fireEvent.change(concentration, { target: { value: '80' } });
    fireEvent.blur(concentration);
    expect(onAcidVolumeChange).toHaveBeenCalledWith('lactic', 2);
    expect(onAcidConcentrationChange).toHaveBeenCalledWith('lactic', 80);
  });

  it('shows the profile match with the results', () => {
    render(
      <E12Screen
        {...props({
          results: [{ id: 'ph', label: 'Mash pH', value: '5.4' }],
          matchProfileName: 'Tap water',
        })}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Profile match' })).toBeInTheDocument();
    expect(screen.getByText('Tap water')).toBeInTheDocument();
  });

  it('does not show the profile match before a calculation', () => {
    render(<E12Screen {...props({ matchProfileName: 'Tap water' })} />);
    expect(screen.queryByText('Tap water')).toBeNull();
  });
});
