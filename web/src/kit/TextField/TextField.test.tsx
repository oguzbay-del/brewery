import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TextField } from './TextField';

describe('TextField', () => {
  it('names the input from the label and reports changes', () => {
    const onChange = vi.fn();
    render(<TextField label="Batch name" onChange={onChange} />);

    fireEvent.change(screen.getByRole('textbox', { name: 'Batch name' }), {
      target: { value: 'IPA 12' },
    });

    expect(onChange).toHaveBeenCalledWith('IPA 12');
  });

  it('links the description to the input', () => {
    render(<TextField label="Batch name" description="Shown on the label." />);

    expect(screen.getByRole('textbox', { name: 'Batch name' })).toHaveAccessibleDescription(
      'Shown on the label.',
    );
  });

  it('shows the error message when invalid', () => {
    render(<TextField label="Batch name" isInvalid errorMessage="Enter a name." />);

    const input = screen.getByRole('textbox', { name: 'Batch name' });
    expect(input).toBeInvalid();
    expect(screen.getByText('Enter a name.')).toBeVisible();
  });

  it('links both the description and error to an invalid input', () => {
    render(
      <TextField
        label="Batch name"
        description="Shown on the label."
        isInvalid
        errorMessage="Enter a name."
      />,
    );

    expect(screen.getByRole('textbox', { name: 'Batch name' })).toHaveAccessibleDescription(
      'Shown on the label. Enter a name.',
    );
  });

  it('disables the input', () => {
    render(<TextField label="Batch name" isDisabled />);

    expect(screen.getByRole('textbox', { name: 'Batch name' })).toBeDisabled();
  });
});
