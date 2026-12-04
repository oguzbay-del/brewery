import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Menu } from './Menu';

const items = [
  { id: 'rename', label: 'Rename' },
  { id: 'archive', label: 'Archive', isDisabled: true },
  { id: 'delete', label: 'Delete', destructive: true },
];

describe('Menu', () => {
  it('opens from the trigger and reports the chosen action', () => {
    const onAction = vi.fn();
    render(<Menu label="Actions" items={items} onAction={onAction} />);

    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    expect(screen.getByRole('menu', { name: 'Actions' })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
    expect(onAction).toHaveBeenCalledWith('delete');
  });

  it('marks disabled and destructive items', () => {
    render(<Menu label="Actions" items={items} onAction={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));

    expect(screen.getByRole('menuitem', { name: 'Archive' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveAttribute(
      'data-destructive',
      'true',
    );
  });

  it('does not call onAction for a disabled item', () => {
    const onAction = vi.fn();
    render(<Menu label="Actions" items={items} onAction={onAction} />);
    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Archive' }));

    expect(onAction).not.toHaveBeenCalled();
  });
});
