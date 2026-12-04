import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { Button } from '../Button/Button';
import { Tooltip } from './Tooltip';

describe('Tooltip', () => {
  it('shows on keyboard focus and links to the trigger', () => {
    render(
      <Tooltip content="Export the recipe" delay={0}>
        <Button variant="secondary">Export</Button>
      </Tooltip>,
    );

    const trigger = screen.getByRole('button', { name: 'Export' });
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();

    act(() => {
      fireEvent.keyDown(document.body, { key: 'Tab' });
      trigger.focus();
    });

    const tooltip = screen.getByRole('tooltip');
    expect(tooltip).toHaveTextContent('Export the recipe');
    expect(trigger).toHaveAttribute('aria-describedby', tooltip.id);
  });

  it('renders when controlled open', () => {
    render(
      <Tooltip content="Export the recipe" isOpen>
        <Button variant="secondary">Export</Button>
      </Tooltip>,
    );

    expect(screen.getByRole('tooltip')).toBeInTheDocument();
  });

  it('keeps the trigger name independent of the tooltip text', () => {
    render(
      <Tooltip content="Extra hint" delay={0}>
        <Button variant="secondary">Export</Button>
      </Tooltip>,
    );

    expect(screen.getByRole('button', { name: 'Export' })).toBeInTheDocument();
  });
});
