import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { Toggle } from './Toggle';

describe('Toggle', () => {
  it('renders the label and description and starts on with defaultSelected', () => {
    render(
      <>
        <Toggle label="Enable notifications" description="Send push messages." defaultSelected />
        <Toggle label="Enable digest" />
      </>,
    );

    expect(screen.getByText('Enable notifications')).toBeVisible();
    expect(screen.getByText('Send push messages.')).toBeVisible();
    expect(screen.getByRole('switch', { name: /Enable notifications/ })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Enable digest' })).not.toBeChecked();
  });

  it('reports each change of an uncontrolled switch', () => {
    const onChange = vi.fn();
    render(<Toggle label="Enable notifications" onChange={onChange} />);

    const toggle = screen.getByRole('switch', { name: 'Enable notifications' });
    fireEvent.click(toggle);
    fireEvent.click(toggle);

    expect(onChange).toHaveBeenNthCalledWith(1, true);
    expect(onChange).toHaveBeenNthCalledWith(2, false);
  });

  it('a disabled switch does not change', () => {
    const onChange = vi.fn();
    render(<Toggle label="Enable notifications" isDisabled onChange={onChange} />);

    const toggle = screen.getByRole('switch', { name: 'Enable notifications' });
    expect(toggle).toBeDisabled();

    fireEvent.click(toggle);

    expect(onChange).not.toHaveBeenCalled();
    expect(toggle).not.toBeChecked();
  });
});
