import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { NumberField } from './NumberField';

describe('NumberField', () => {
  it('names the input and commits a typed value on blur', () => {
    const onChange = vi.fn();
    render(<NumberField label="Original gravity" onChange={onChange} />);

    const input = screen.getByRole('textbox', { name: 'Original gravity' });
    fireEvent.change(input, { target: { value: '1.052' } });
    fireEvent.blur(input);

    expect(onChange).toHaveBeenCalledWith(1.052);
  });

  it('shows the unit from props without changing the value', () => {
    render(<NumberField label="Batch volume" unit="L" defaultValue={20} />);

    expect(screen.getByText('L')).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Batch volume' })).toHaveValue('20');
  });

  it('shows the error message when invalid', () => {
    render(<NumberField label="Batch volume" isInvalid errorMessage="Enter a volume." />);

    expect(screen.getByRole('textbox', { name: 'Batch volume' })).toBeInvalid();
    expect(screen.getByText('Enter a volume.')).toBeVisible();
  });

  it('links the description to the input', () => {
    render(<NumberField label="Batch volume" description="Post-boil volume." />);

    expect(screen.getByRole('textbox', { name: 'Batch volume' })).toHaveAccessibleDescription(
      'Post-boil volume.',
    );
  });

  it('links both the description and error to an invalid input', () => {
    render(
      <NumberField
        label="Batch volume"
        description="Post-boil volume."
        isInvalid
        errorMessage="Enter a volume."
      />,
    );

    expect(screen.getByRole('textbox', { name: 'Batch volume' })).toHaveAccessibleDescription(
      'Post-boil volume. Enter a volume.',
    );
  });
});
