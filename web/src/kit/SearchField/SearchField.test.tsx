import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SearchField } from './SearchField';

describe('SearchField', () => {
  it('names the input from the label and reports changes', () => {
    const onChange = vi.fn();
    render(<SearchField label="Find recipe" clearLabel="Clear search" onChange={onChange} />);

    fireEvent.change(screen.getByRole('searchbox', { name: 'Find recipe' }), {
      target: { value: 'IPA' },
    });

    expect(onChange).toHaveBeenCalledWith('IPA');
  });

  it('submits on Enter', () => {
    const onSubmit = vi.fn();
    render(
      <SearchField
        label="Find recipe"
        clearLabel="Clear search"
        defaultValue="IPA"
        onSubmit={onSubmit}
      />,
    );

    fireEvent.keyDown(screen.getByRole('searchbox', { name: 'Find recipe' }), { key: 'Enter' });

    expect(onSubmit).toHaveBeenCalledWith('IPA');
  });

  it('clears the value with the clear button', () => {
    const onClear = vi.fn();
    render(
      <SearchField
        label="Find recipe"
        clearLabel="Clear search"
        defaultValue="IPA"
        onClear={onClear}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));

    expect(screen.getByRole('searchbox', { name: 'Find recipe' })).toHaveValue('');
    expect(onClear).toHaveBeenCalled();
  });

  it('links the description and shows the error message when invalid', () => {
    render(
      <SearchField
        label="Find recipe"
        clearLabel="Clear search"
        description="Search by name."
        isInvalid
        errorMessage="Enter a term."
      />,
    );

    expect(screen.getByRole('searchbox', { name: 'Find recipe' })).toHaveAccessibleDescription(
      'Search by name. Enter a term.',
    );
    expect(screen.getByText('Enter a term.')).toBeVisible();
  });

  it('disables the input', () => {
    render(<SearchField label="Find recipe" clearLabel="Clear search" isDisabled />);

    expect(screen.getByRole('searchbox', { name: 'Find recipe' })).toBeDisabled();
  });
});
