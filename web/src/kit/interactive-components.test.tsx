import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Button, Dialog, SelectField, Toggle } from './index';

describe('React Aria Kit components', () => {
  it('requires an accessible name for an icon-only button', () => {
    render(
      <Button iconOnly aria-label="More actions" variant="plain">
        <svg aria-hidden="true" />
      </Button>,
    );

    expect(screen.getByRole('button', { name: 'More actions' })).toHaveAttribute(
      'data-variant',
      'plain',
    );
  });

  it('changes the switch state from its accessible label', () => {
    const onChange = vi.fn();
    render(<Toggle label="Enable notifications" onChange={onChange} />);

    fireEvent.click(screen.getByRole('switch', { name: 'Enable notifications' }));

    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('renders select field validation and forwards the selected option', () => {
    const onChange = vi.fn();
    render(
      <SelectField
        label="Fermentation vessel"
        options={[
          { value: 'fv1', label: 'FV1' },
          { value: 'fv2', label: 'FV2' },
        ]}
        value="fv1"
        isInvalid
        errorMessage="Select an available vessel."
        onChange={onChange}
      />,
    );

    expect(screen.getByRole('button', { name: /Fermentation vessel/ })).toHaveTextContent('FV1');
    expect(screen.getByText('Select an available vessel.')).toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: /Fermentation vessel/ }));
    fireEvent.click(screen.getByRole('option', { name: 'FV2' }));

    expect(onChange).toHaveBeenCalledWith('fv2');
  });

  it('confirms and closes an accessible dialog', () => {
    const onConfirm = vi.fn();
    render(
      <Dialog
        variant="confirmation"
        trigger="Archive batch"
        title="Archive this batch?"
        confirmLabel="Archive"
        cancelLabel="Cancel"
        onConfirm={onConfirm}
      >
        This moves the batch to the archive.
      </Dialog>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Archive batch' }));
    expect(screen.getByRole('dialog', { name: 'Archive this batch?' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /^Archive$/ }));

    expect(onConfirm).toHaveBeenCalledOnce();
    expect(screen.queryByRole('dialog', { name: 'Archive this batch?' })).not.toBeInTheDocument();
  });
});
