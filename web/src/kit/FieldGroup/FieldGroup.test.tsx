import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { TextField } from '../TextField/TextField';
import { FieldGroup } from './FieldGroup';

describe('FieldGroup', () => {
  it('names the group from the legend and holds its fields', () => {
    render(
      <FieldGroup legend="Mash">
        <TextField label="Mash name" />
      </FieldGroup>,
    );

    const group = screen.getByRole('group', { name: 'Mash' });
    expect(group).toContainElement(screen.getByRole('textbox', { name: 'Mash name' }));
  });

  it('shows the description', () => {
    render(
      <FieldGroup legend="Mash" description="Single infusion.">
        <TextField label="Mash name" />
      </FieldGroup>,
    );

    expect(screen.getByRole('group', { name: 'Mash' })).toHaveAccessibleDescription(
      'Single infusion.',
    );
  });

  it('disables the fields inside', () => {
    render(
      <FieldGroup legend="Mash" isDisabled>
        <TextField label="Mash name" />
      </FieldGroup>,
    );

    expect(screen.getByRole('textbox', { name: 'Mash name' })).toBeDisabled();
  });
});
