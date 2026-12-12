import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E42Screen, type E42ScreenProps, type E42Text } from './E42Screen';

const text: E42Text = {
  title: 'T-title',
  description: 'T-desc',
  tableLabel: 'T-table',
  columns: {
    occurredAt: 'C-time',
    actor: 'C-actor',
    action: 'C-action',
    target: 'C-target',
    outcome: 'C-outcome',
  },
  filters: { actorLabel: 'F-actor', actionLabel: 'F-action' },
  loading: { title: 'S-loading' },
  empty: { title: 'S-empty' },
  error: { title: 'S-error' },
  permission: { title: 'S-permission' },
};

function props(over: Partial<E42ScreenProps> = {}): E42ScreenProps {
  return {
    text,
    state: 'ready',
    entries: [
      {
        id: '1',
        occurredAt: 'V-time',
        actor: 'V-actor',
        action: 'V-action',
        target: 'V-target',
        outcomeLabel: 'V-ok',
        outcomeTone: 'success',
      },
    ],
    actorQuery: '',
    onActorQueryChange: vi.fn(),
    actionOptions: [{ label: 'O-one', value: 'one' }],
    actionFilter: null,
    onActionFilterChange: vi.fn(),
    ...over,
  };
}

afterEach(cleanup);

describe('E42Screen', () => {
  it('renders rows and headers from props', () => {
    render(<E42Screen {...props()} />);
    expect(screen.getByRole('heading', { name: 'T-title' })).toBeTruthy();
    expect(screen.getByRole('grid', { name: 'T-table' })).toBeTruthy();
    expect(screen.getByText('V-actor')).toBeTruthy();
    expect(screen.getByText('V-ok')).toBeTruthy();
    expect(screen.getByText('C-outcome')).toBeTruthy();
  });

  it('reports actor filter changes', () => {
    const onActorQueryChange = vi.fn();
    render(<E42Screen {...props({ onActorQueryChange })} />);
    fireEvent.change(screen.getByLabelText('F-actor'), { target: { value: 'x' } });
    expect(onActorQueryChange).toHaveBeenCalledWith('x');
  });

  it('shows the empty state', () => {
    render(<E42Screen {...props({ entries: [] })} />);
    expect(screen.getByText('S-empty')).toBeTruthy();
  });

  it('shows the loading state without the table', () => {
    render(<E42Screen {...props({ state: 'loading' })} />);
    expect(screen.getByText('S-loading')).toBeTruthy();
    expect(screen.queryByRole('grid')).toBeNull();
  });

  it('shows the error state without the table', () => {
    render(<E42Screen {...props({ state: 'error' })} />);
    expect(screen.getByText('S-error')).toBeTruthy();
    expect(screen.queryByRole('grid')).toBeNull();
  });

  it('shows the permission state without the table', () => {
    render(<E42Screen {...props({ state: 'permission' })} />);
    expect(screen.getByText('S-permission')).toBeTruthy();
    expect(screen.queryByRole('grid')).toBeNull();
  });
});
