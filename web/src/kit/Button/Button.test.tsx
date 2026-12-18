import { fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { Button } from './Button';

describe('Button', () => {
  it('uses the primary regular defaults', () => {
    render(<Button>Save</Button>);

    const button = screen.getByRole('button', { name: 'Save' });

    expect(button).toHaveAttribute('data-variant', 'primary');
    expect(button).toHaveAttribute('data-size', 'regular');
    expect(button).not.toHaveAttribute('data-icon-only');
  });

  it('applies size, variant, icon-only and class name', () => {
    render(
      <Button size="sm" variant="destructive" iconOnly aria-label="Delete" className="extra">
        <svg aria-hidden="true" />
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'Delete' });

    expect(button).toHaveAttribute('data-size', 'sm');
    expect(button).toHaveAttribute('data-variant', 'destructive');
    expect(button).toHaveAttribute('data-icon-only', 'true');
    expect(button).toHaveClass('kit-button', 'extra');
  });

  it('a disabled button ignores presses and forwards the ref', () => {
    const onPress = vi.fn();
    const ref = createRef<HTMLButtonElement>();
    render(
      <Button ref={ref} isDisabled onPress={onPress}>
        Save
      </Button>,
    );

    const button = screen.getByRole('button', { name: 'Save' });
    fireEvent.click(button);

    expect(button).toBeDisabled();
    expect(onPress).not.toHaveBeenCalled();
    expect(ref.current).toBeInstanceOf(HTMLButtonElement);
  });
});
