import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E47Screen, type E47ScreenProps } from './E47Screen';

afterEach(cleanup);

function props(overrides: Partial<E47ScreenProps> = {}): E47ScreenProps {
  return {
    title: 'Scale',
    modeLabel: 'Mode',
    factorModeLabel: 'By factor',
    volumeModeLabel: 'By volume',
    mode: 'factor',
    onModeChange: vi.fn(),
    factorLabel: 'Factor',
    volumeLabel: 'Batch volume',
    volumeUnit: 'L',
    value: 2,
    onValueChange: vi.fn(),
    previewLabel: 'Preview',
    onPreview: vi.fn(),
    tableLabel: 'Lines',
    nameHeader: 'Name',
    originalHeader: 'Original',
    scaledHeader: 'Scaled',
    lines: [{ id: '1', name: 'Pale malt', original: '4 kg', scaled: '8 kg' }],
    emptyTitle: 'No lines',
    ...overrides,
  };
}

describe('E47Screen', () => {
  it('shows server-scaled lines and previews on submit', () => {
    const p = props();
    render(<E47Screen {...p} />);
    expect(screen.getByText('8 kg')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    expect(p.onPreview).toHaveBeenCalledTimes(1);
  });

  it('switches the input label with the mode and reports mode changes', () => {
    const p = props({ mode: 'volume' });
    render(<E47Screen {...p} />);
    expect(screen.getByLabelText('Batch volume')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'By factor' }));
    expect(p.onModeChange).toHaveBeenCalledWith('factor');
  });

  it('disables preview while previewing and shows the value error', () => {
    render(<E47Screen {...props({ isPreviewing: true, valueError: 'Must be positive' })} />);
    expect(screen.getByRole('button', { name: 'Preview' })).toBeDisabled();
    expect(screen.getByText('Must be positive')).toBeInTheDocument();
  });

  it.each(['loading', 'empty', 'error', 'forbidden'] as const)('renders %s state only', (kind) => {
    render(<E47Screen {...props({ state: { kind, title: `state-${kind}` } })} />);
    expect(screen.getByText(`state-${kind}`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preview' })).toBeNull();
  });
});
