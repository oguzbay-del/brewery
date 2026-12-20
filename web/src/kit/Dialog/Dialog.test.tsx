import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';

describe('Dialog', () => {
  it('cancel closes a confirmation dialog without confirming', () => {
    const onConfirm = vi.fn();
    render(
      <Dialog
        variant="confirmation"
        trigger="Delete profile"
        title="Delete this profile?"
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={onConfirm}
      >
        The profile cannot be restored.
      </Dialog>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Delete profile' }));
    expect(screen.getByRole('dialog', { name: 'Delete this profile?' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onConfirm).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog', { name: 'Delete this profile?' })).not.toBeInTheDocument();
  });

  it('a standard dialog shows its title and content and closes with the close button', () => {
    render(
      <Dialog trigger="Show details" title="Batch details" closeLabel="Close">
        Brew day is on Saturday.
      </Dialog>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show details' }));
    expect(screen.getByRole('dialog', { name: 'Batch details' })).toBeVisible();
    expect(screen.getByText('Brew day is on Saturday.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog', { name: 'Batch details' })).not.toBeInTheDocument();
  });

  it('a controlled dialog without a trigger follows isOpen', () => {
    const onOpenChange = vi.fn();
    render(
      <Dialog isOpen onOpenChange={onOpenChange} title="Session expired" closeLabel="Close">
        Sign in again to continue.
      </Dialog>,
    );

    expect(screen.getByRole('dialog', { name: 'Session expired' })).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
