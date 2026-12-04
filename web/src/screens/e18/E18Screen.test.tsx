import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { E18Screen, type E18ScreenProps } from './E18Screen';

afterEach(cleanup);

function props(overrides: Partial<E18ScreenProps> = {}): E18ScreenProps {
  return {
    title: 'Compare',
    leftTitle: 'v1',
    rightTitle: 'v2',
    fieldHeader: 'Field',
    changedLabel: 'Changed',
    unchangedLabel: 'Same',
    tableLabel: 'Diff',
    changedCountLabel: 'Changes',
    emptyTitle: 'No rows',
    rows: [
      { id: '1', field: 'OG', left: '1.050', right: '1.055', changed: true },
      { id: '2', field: 'IBU', left: '30', right: '30', changed: false },
    ],
    ...overrides,
  };
}

describe('E18Screen', () => {
  it('shows both versions and marks changed rows', () => {
    render(<E18Screen {...props()} />);
    expect(screen.getByRole('grid', { name: 'Diff' })).toBeInTheDocument();
    expect(screen.getByText('1.055')).toBeInTheDocument();
    expect(screen.getAllByText('Changed')).toHaveLength(1);
    expect(screen.getAllByText('Same')).toHaveLength(1);
    expect(screen.getByText('1', { selector: '.kit-summary-value' })).toBeInTheDocument();
  });

  it('shows the empty table state when there are no rows', () => {
    render(<E18Screen {...props({ rows: [] })} />);
    expect(screen.getByText('No rows')).toBeInTheDocument();
  });

  it.each(['loading', 'empty', 'error', 'forbidden'] as const)('renders %s state only', (kind) => {
    render(<E18Screen {...props({ state: { kind, title: `state-${kind}` } })} />);
    expect(screen.getByText(`state-${kind}`)).toBeInTheDocument();
    expect(screen.queryByRole('grid')).toBeNull();
  });
});
