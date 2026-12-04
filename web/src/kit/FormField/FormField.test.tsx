import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FormField } from './FormField';

describe('FormField', () => {
  it('groups the control under the label', () => {
    render(
      <FormField label="Mash temperature">
        {({ labelId }) => <input aria-labelledby={labelId} />}
      </FormField>,
    );

    expect(screen.getByRole('group', { name: 'Mash temperature' })).toBeVisible();
    expect(screen.getByRole('textbox', { name: 'Mash temperature' })).toBeVisible();
  });

  it('links description and error to the control', () => {
    render(
      <FormField label="Mash temperature" description="In degrees." errorMessage="Too high.">
        {({ labelId, descriptionId, errorId }) => (
          <input
            aria-labelledby={labelId}
            aria-describedby={`${descriptionId} ${errorId}`}
            aria-invalid="true"
          />
        )}
      </FormField>,
    );

    expect(screen.getByRole('textbox', { name: 'Mash temperature' })).toHaveAccessibleDescription(
      'In degrees. Too high.',
    );
    expect(screen.getByRole('textbox', { name: 'Mash temperature' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByRole('group', { name: 'Mash temperature' })).toBeVisible();
    expect(screen.getByRole('alert')).toHaveTextContent('Too high.');
  });

  it('omits description and error when not given', () => {
    render(
      <FormField label="Mash temperature">
        {({ labelId, descriptionId, errorId }) => (
          <input
            aria-labelledby={labelId}
            data-described={descriptionId ?? 'none'}
            data-error={errorId ?? 'none'}
          />
        )}
      </FormField>,
    );

    const input = screen.getByRole('textbox');
    expect(input).toHaveAttribute('data-described', 'none');
    expect(input).toHaveAttribute('data-error', 'none');
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
