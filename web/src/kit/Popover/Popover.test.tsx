import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Popover } from './Popover';

describe('Popover', () => {
  it('is closed until the trigger is pressed', () => {
    render(
      <Popover trigger="Details" label="Batch details">
        Batch body
      </Popover>,
    );

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Details' }));

    expect(screen.getByRole('dialog', { name: 'Batch details' })).toHaveTextContent('Batch body');
  });

  it('closes on Escape and reports the open state', () => {
    const onOpenChange = vi.fn();
    render(
      <Popover trigger="Details" label="Batch details" onOpenChange={onOpenChange}>
        Batch body
      </Popover>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(onOpenChange).toHaveBeenLastCalledWith(true);

    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
  });

  it('can be controlled open', () => {
    render(
      <Popover trigger="Details" label="Batch details" isOpen>
        Batch body
      </Popover>,
    );

    expect(screen.getByRole('dialog', { name: 'Batch details' })).toBeInTheDocument();
  });
});
