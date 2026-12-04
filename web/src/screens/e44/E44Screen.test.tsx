import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E44Screen, type E44ScreenProps } from './E44Screen';

afterEach(cleanup);

function props(overrides: Partial<E44ScreenProps> = {}): E44ScreenProps {
  return {
    title: 'Label',
    fieldsLabel: 'Fields',
    fields: [{ id: 'abv', label: 'ABV', value: '5.2%' }],
    printLabel: 'Print',
    onPrint: vi.fn(),
    ...overrides,
  };
}

describe('E44Screen', () => {
  it('shows fields and the print notice, and prints on press', () => {
    const p = props({ printNotice: { title: 'Creates new codes' } });
    render(<E44Screen {...p} />);
    expect(screen.getByText('5.2%')).toBeInTheDocument();
    expect(screen.getByText('Creates new codes')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(p.onPrint).toHaveBeenCalledTimes(1);
  });

  it.each([{ canPrint: false }, { isPrinting: true }])('disables print for %o', (extra) => {
    render(<E44Screen {...props(extra)} />);
    expect(screen.getByRole('button', { name: 'Print' })).toBeDisabled();
  });

  it.each(['loading', 'empty', 'error', 'forbidden'] as const)('renders %s state only', (kind) => {
    render(<E44Screen {...props({ state: { kind, title: `state-${kind}` } })} />);
    expect(screen.getByText(`state-${kind}`)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Print' })).toBeNull();
  });
});
