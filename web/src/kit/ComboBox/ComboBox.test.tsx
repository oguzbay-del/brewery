import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ComboBox } from './ComboBox';

const options = [
  { value: 'pale', label: 'Pale Ale' },
  { value: 'stout', label: 'Stout' },
];

function setup(props: Partial<React.ComponentProps<typeof ComboBox>> = {}) {
  return render(
    <ComboBox
      label="Beer style"
      toggleLabel="Show styles"
      emptyLabel="No style found"
      options={options}
      {...props}
    />,
  );
}

describe('ComboBox', () => {
  it('names the input from the label and links the description', () => {
    setup({ description: 'Pick a style.' });
    expect(screen.getByRole('combobox', { name: 'Beer style' })).toHaveAccessibleDescription(
      'Pick a style.',
    );
  });

  it('opens the list and reports the chosen option', () => {
    const onChange = vi.fn();
    setup({ onChange });

    fireEvent.click(screen.getByRole('button', { name: /Show styles/ }));
    fireEvent.click(screen.getByRole('option', { name: 'Stout' }));

    expect(onChange).toHaveBeenCalledWith('stout');
  });

  it('filters options by the typed text', () => {
    setup();
    const input = screen.getByRole('combobox', { name: 'Beer style' });
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.change(input, { target: { value: 'Pal' } });

    expect(screen.getByRole('option', { name: 'Pale Ale' })).toBeVisible();
    expect(screen.queryByRole('option', { name: 'Stout' })).toBeNull();
  });

  it('updates the available options when the parent changes them', () => {
    const { rerender } = setup();
    rerender(
      <ComboBox
        label="Beer style"
        toggleLabel="Show styles"
        emptyLabel="No style found"
        options={[{ value: 'porter', label: 'Porter' }]}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: /Show styles/ }));
    expect(screen.getByRole('option', { name: 'Porter' })).toBeVisible();
    expect(screen.queryByRole('option', { name: 'Pale Ale' })).toBeNull();
  });

  it('shows the empty label when nothing matches', () => {
    setup();
    const input = screen.getByRole('combobox', { name: 'Beer style' });
    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'ArrowDown' });
    fireEvent.change(input, { target: { value: 'zzz' } });

    expect(screen.getByText('No style found')).toBeVisible();
  });

  it('shows the error message when invalid', () => {
    setup({ isInvalid: true, errorMessage: 'Choose a style.' });
    expect(screen.getByText('Choose a style.')).toBeVisible();
  });

  it('disables the input', () => {
    setup({ isDisabled: true });
    expect(screen.getByRole('combobox', { name: 'Beer style' })).toBeDisabled();
  });
});
