import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { E55Screen, type E55ScreenProps } from './E55Screen';

afterEach(cleanup);

function props(overrides: Partial<E55ScreenProps> = {}): E55ScreenProps {
  return {
    title: 'Operator',
    tasksHeading: 'Today',
    tasks: [
      { id: 't1', title: 'Dry hop', time: '09:00', status: { tone: 'warning', label: 'Due' } },
    ],
    tasksEmptyTitle: 'No tasks',
    tanksHeading: 'Tanks',
    tanks: [
      {
        id: 'k1',
        name: 'FV-1',
        value: '18.2',
        unit: 'C',
        status: { tone: 'success', label: 'In range' },
      },
    ],
    tanksEmptyTitle: 'No tanks',
    ...overrides,
  };
}

describe('E55Screen', () => {
  it('shows tanks and tasks with status badges', () => {
    render(<E55Screen {...props()} />);
    expect(screen.getByRole('heading', { name: 'Tanks' })).toBeInTheDocument();
    expect(screen.getByText('18.2')).toBeInTheDocument();
    expect(screen.getByText('In range')).toBeInTheDocument();
    expect(screen.getByText('Dry hop')).toBeInTheDocument();
    expect(screen.getByText('Due')).toBeInTheDocument();
  });

  it('shows section empty states', () => {
    render(<E55Screen {...props({ tasks: [], tanks: [] })} />);
    expect(screen.getByText('No tasks')).toBeInTheDocument();
    expect(screen.getByText('No tanks')).toBeInTheDocument();
  });

  it.each(['loading', 'empty', 'error', 'forbidden'] as const)('renders %s state only', (kind) => {
    render(<E55Screen {...props({ state: { kind, title: `state-${kind}` } })} />);
    expect(screen.getByText(`state-${kind}`)).toBeInTheDocument();
    expect(screen.queryByText('Dry hop')).toBeNull();
  });
});
