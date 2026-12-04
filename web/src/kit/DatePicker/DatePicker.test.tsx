import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { DatePicker } from './DatePicker';

function setup(props: Partial<React.ComponentProps<typeof DatePicker>> = {}) {
  return render(
    <DatePicker
      label="Brew date"
      openLabel="Open calendar"
      previousLabel="Previous month"
      nextLabel="Next month"
      {...props}
    />,
  );
}

describe('DatePicker', () => {
  it('names the date segments from the label', () => {
    setup();
    expect(screen.getByRole('spinbutton', { name: /month/ })).toBeVisible();
  });

  it('opens the calendar from the button', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: /Open calendar/ }));

    expect(screen.getByRole('button', { name: /Previous month/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Next month/ })).toBeInTheDocument();
    expect(screen.getByRole('grid')).toBeInTheDocument();
  });

  it('shows the error message when invalid', () => {
    setup({ isInvalid: true, errorMessage: 'Pick a valid date.' });
    expect(screen.getByText('Pick a valid date.')).toBeVisible();
  });

  it('shows the description', () => {
    setup({ description: 'Day of the brew.' });
    expect(screen.getByText('Day of the brew.')).toBeVisible();
  });

  it('disables the open button', () => {
    setup({ isDisabled: true });
    expect(screen.getByRole('button', { name: /Open calendar/ })).toBeDisabled();
  });
});
