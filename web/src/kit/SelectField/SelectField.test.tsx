import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SelectField } from './SelectField';

const options = [
  { value: 'fv1', label: 'FV1' },
  { value: 'fv2', label: 'FV2' },
  { value: 'fv3', label: 'FV3' },
];

describe('SelectField', () => {
  it('shows the placeholder when no value is set', () => {
    render(
      <SelectField label="Fermentation vessel" options={options} placeholder="Select vessel" />,
    );

    const trigger = screen.getByRole('button', { name: /Fermentation vessel/ });

    expect(trigger).toHaveTextContent('Select vessel');
  });

  it('lists every option when opened', () => {
    render(<SelectField label="Fermentation vessel" options={options} />);

    fireEvent.click(screen.getByRole('button', { name: /Fermentation vessel/ }));

    const renderedOptions = screen.getAllByRole('option');

    expect(renderedOptions).toHaveLength(options.length);
    expect(renderedOptions.map((option) => option.textContent)).toEqual(
      options.map((option) => option.label),
    );
  });

  it('a disabled field does not open', () => {
    const onChange = vi.fn();
    render(
      <SelectField
        label="Fermentation vessel"
        options={options}
        placeholder="Select vessel"
        isDisabled
        onChange={onChange}
      />,
    );

    const trigger = screen.getByRole('button', { name: /Fermentation vessel/ });

    expect(trigger).toBeDisabled();

    fireEvent.click(trigger);

    expect(screen.queryByRole('option')).not.toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();
  });
});
