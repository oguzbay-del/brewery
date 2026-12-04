import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { InspectorPanel } from './InspectorPanel';

describe('InspectorPanel', () => {
  it('renders a named persistent complementary region', () => {
    render(
      <InspectorPanel mode="persistent" title="Details" triggerLabel="Open" closeLabel="Close">
        Content
      </InspectorPanel>,
    );
    expect(screen.getByRole('complementary', { name: 'Details' })).toHaveTextContent('Content');
    expect(screen.queryByRole('button', { name: 'Open' })).not.toBeInTheDocument();
  });

  it('opens a named sheet, traps focus, and restores focus after Escape', async () => {
    render(
      <InspectorPanel mode="sheet" title="Details" triggerLabel="Open" closeLabel="Close">
        <button>First</button>
        <button>Last</button>
      </InspectorPanel>,
    );
    const trigger = screen.getByRole('button', { name: 'Open' });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog', { name: 'Details' });
    expect(dialog).toBeVisible();
    const close = screen.getByRole('button', { name: 'Close' });
    close.focus();
    trigger.focus();
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('closes the sheet with the labelled close button', async () => {
    render(
      <InspectorPanel mode="sheet" title="Details" triggerLabel="Open" closeLabel="Close">
        Content
      </InspectorPanel>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});
