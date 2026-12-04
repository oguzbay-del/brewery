import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RadioGroup } from './RadioGroup';

const options = [
  { value: 'ale', label: 'Ale' },
  { value: 'lager', label: 'Lager' },
  { value: 'sour', label: 'Sour', isDisabled: true },
];

describe('RadioGroup', () => {
  it('names the group and its radios', () => {
    render(<RadioGroup label="Beer family" options={options} />);

    expect(screen.getByRole('radiogroup', { name: 'Beer family' })).toBeVisible();
    expect(screen.getAllByRole('radio')).toHaveLength(3);
  });

  it('forwards the selected value', () => {
    const onChange = vi.fn();
    render(<RadioGroup label="Beer family" options={options} onChange={onChange} />);

    fireEvent.click(screen.getByRole('radio', { name: 'Lager' }));

    expect(onChange).toHaveBeenCalledWith('lager');
    expect(screen.getByRole('radio', { name: 'Lager' })).toBeChecked();
  });

  it('disables one option', () => {
    render(<RadioGroup label="Beer family" options={options} />);

    expect(screen.getByRole('radio', { name: 'Sour' })).toBeDisabled();
  });

  it('shows the error message when invalid', () => {
    render(<RadioGroup label="Beer family" options={options} isInvalid errorMessage="Pick one." />);

    expect(screen.getByText('Pick one.')).toBeVisible();
  });
});
