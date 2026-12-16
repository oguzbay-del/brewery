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
  it('shows the server fields and the print notice', () => {
    const p = props({ printNotice: { title: 'Creates new codes' } });
    render(<E44Screen {...p} />);
    expect(screen.getByText('ABV')).toBeInTheDocument();
    expect(screen.getByText('5.2%')).toBeInTheDocument();
    expect(screen.getByText('Creates new codes')).toBeInTheDocument();
  });

  it('does not call label_print when it renders', () => {
    const p = props();
    render(<E44Screen {...p} />);
    expect(p.onPrint).not.toHaveBeenCalled();
  });

  it('prints only when the user presses the print button', () => {
    const p = props();
    render(<E44Screen {...p} />);
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(p.onPrint).toHaveBeenCalledTimes(1);
  });

  it.each([{ canPrint: false }, { isPrinting: true }])('disables print for %o', (extra) => {
    render(<E44Screen {...props(extra)} />);
    expect(screen.getByRole('button', { name: 'Print' })).toBeDisabled();
  });

  it('shows only the loading state', () => {
    render(<E44Screen {...props({ state: { kind: 'loading', title: 'Loading label' } })} />);
    expect(screen.getByText('Loading label')).toBeInTheDocument();
    expect(screen.queryByText('5.2%')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Print' })).toBeNull();
  });

  it('shows only the empty state', () => {
    render(<E44Screen {...props({ state: { kind: 'empty', title: 'No label data' } })} />);
    expect(screen.getByText('No label data')).toBeInTheDocument();
    expect(screen.queryByText('5.2%')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Print' })).toBeNull();
  });

  it('shows only the error state', () => {
    render(<E44Screen {...props({ state: { kind: 'error', title: 'Label request failed' } })} />);
    expect(screen.getByText('Label request failed')).toBeInTheDocument();
    expect(screen.queryByText('5.2%')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Print' })).toBeNull();
  });

  it('shows only the forbidden state', () => {
    render(<E44Screen {...props({ state: { kind: 'forbidden', title: 'No access' } })} />);
    expect(screen.getByText('No access')).toBeInTheDocument();
    expect(screen.queryByText('5.2%')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Print' })).toBeNull();
  });
});
