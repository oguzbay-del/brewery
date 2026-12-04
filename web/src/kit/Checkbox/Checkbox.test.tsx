import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Checkbox } from './Checkbox';

describe('Checkbox', () => {
  it('toggles from its accessible label', () => {
    const onChange = vi.fn();
    render(<Checkbox label="Dry hop" onChange={onChange} />);

    const box = screen.getByRole('checkbox', { name: 'Dry hop' });
    fireEvent.click(box);

    expect(onChange).toHaveBeenCalledWith(true);
    expect(box).toBeChecked();
  });

  it('supports the indeterminate state', () => {
    render(<Checkbox label="All hops" isIndeterminate />);

    expect(screen.getByRole('checkbox', { name: 'All hops' })).toHaveProperty(
      'indeterminate',
      true,
    );
  });

  it('disables the input and marks the state', () => {
    render(<Checkbox label="Dry hop" isDisabled />);

    expect(screen.getByRole('checkbox', { name: 'Dry hop' })).toBeDisabled();
  });

  it('shows the description text', () => {
    render(<Checkbox label="Dry hop" description="Adds aroma." />);

    expect(screen.getByText('Adds aroma.')).toBeVisible();
  });
});
