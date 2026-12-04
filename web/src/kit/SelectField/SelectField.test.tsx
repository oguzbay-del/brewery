import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SelectField } from './SelectField';

const options = [
  { value: 'ale', label: 'Ale' },
  { value: 'lager', label: 'Lager' },
];

describe('SelectField', () => {
  it('names the trigger and reports a selected option', () => {
    const onChange = vi.fn();
    render(<SelectField label="Beer family" options={options} onChange={onChange} />);

    fireEvent.click(screen.getByRole('button', { name: /Beer family/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Lager' }));

    expect(onChange).toHaveBeenCalledWith('lager');
    expect(screen.getByRole('button', { name: /Beer family/ })).toHaveTextContent('Lager');
  });

  it('reflects a controlled value changed by its parent', () => {
    const { rerender } = render(<SelectField label="Beer family" options={options} value="ale" />);
    expect(screen.getByRole('button', { name: /Beer family/ })).toHaveTextContent('Ale');

    rerender(<SelectField label="Beer family" options={options} value="lager" />);
    expect(screen.getByRole('button', { name: /Beer family/ })).toHaveTextContent('Lager');
  });

  it('disables the trigger and links validation errors', () => {
    const { rerender } = render(<SelectField label="Beer family" options={options} isDisabled />);
    expect(screen.getByRole('button', { name: /Beer family/ })).toBeDisabled();

    rerender(
      <SelectField label="Beer family" options={options} isInvalid errorMessage="Pick one." />,
    );
    expect(screen.getByRole('button', { name: /Beer family/ })).toHaveAccessibleDescription(
      'Pick one.',
    );
  });
});
