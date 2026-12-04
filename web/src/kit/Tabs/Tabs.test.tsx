import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Tabs } from './Tabs';

const tabs = [
  { id: 'overview', label: 'Overview', content: 'Overview body' },
  { id: 'steps', label: 'Steps', content: 'Steps body' },
  { id: 'notes', label: 'Notes', content: 'Notes body', isDisabled: true },
];

describe('Tabs', () => {
  it('shows the first panel and switches on click', () => {
    const onSelectionChange = vi.fn();
    render(<Tabs label="Recipe sections" tabs={tabs} onSelectionChange={onSelectionChange} />);

    expect(screen.getByRole('tablist', { name: 'Recipe sections' })).toBeInTheDocument();
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Overview body');

    fireEvent.mouseDown(screen.getByRole('tab', { name: 'Steps' }));
    fireEvent.click(screen.getByRole('tab', { name: 'Steps' }));

    expect(onSelectionChange).toHaveBeenCalledWith('steps');
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Steps body');
  });

  it('moves selection with the arrow keys', () => {
    render(<Tabs label="Recipe sections" tabs={tabs} />);

    const first = screen.getByRole('tab', { name: 'Overview' });
    first.focus();
    fireEvent.keyDown(first, { key: 'ArrowRight' });

    expect(screen.getByRole('tab', { name: 'Steps' })).toHaveAttribute('aria-selected', 'true');
  });

  it('marks a disabled tab', () => {
    render(<Tabs label="Recipe sections" tabs={tabs} />);

    expect(screen.getByRole('tab', { name: 'Notes' })).toHaveAttribute('aria-disabled', 'true');
  });
});
