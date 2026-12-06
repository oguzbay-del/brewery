import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Dialog } from './Dialog';

describe('Dialog', () => {
  it('reports dismissal of a controlled dialog without a trigger', async () => {
    const onOpenChange = vi.fn();
    const { rerender } = render(
      <Dialog isOpen title="Batch details" closeLabel="Close" onOpenChange={onOpenChange}>
        Content
      </Dialog>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Batch details' });
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(onOpenChange).toHaveBeenCalledWith(false);

    rerender(
      <Dialog isOpen={false} title="Batch details" closeLabel="Close" onOpenChange={onOpenChange}>
        Content
      </Dialog>,
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('cancels a confirmation without calling its action and restores focus', async () => {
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
        Content
      </Dialog>,
    );

    const trigger = screen.getByRole('button', { name: 'Archive batch' });
    trigger.focus();
    fireEvent.click(trigger);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onConfirm).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});
