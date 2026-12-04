import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { E38Screen, type E38ScreenProps } from './E38Screen';

afterEach(cleanup);

function props(overrides: Partial<E38ScreenProps> = {}): E38ScreenProps {
  return {
    title: 'Style guides',
    styleLabel: 'Style',
    styleOptions: [{ label: 'Pale Ale', value: 'pa' }],
    styleId: 'pa',
    onStyleChange: () => undefined,
    metricHeader: 'Metric',
    bjcpHeader: 'BJCP',
    baHeader: 'BA',
    tableLabel: 'Ranges',
    emptyTitle: 'No ranges',
    rows: [{ id: 'og', metric: 'OG', bjcp: '1.045-1.060', ba: '1.044-1.056' }],
    ...overrides,
  };
}

describe('E38Screen', () => {
  it('shows both guide ranges side by side', () => {
    render(<E38Screen {...props()} />);
    expect(screen.getByText('1.045-1.060')).toBeInTheDocument();
    expect(screen.getByText('1.044-1.056')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: 'BJCP' })).toBeInTheDocument();
  });

  it('shows the empty table state when there are no rows', () => {
    render(<E38Screen {...props({ rows: [] })} />);
    expect(screen.getByText('No ranges')).toBeInTheDocument();
  });

  it.each(['loading', 'empty', 'error', 'forbidden'] as const)('renders %s state only', (kind) => {
    render(<E38Screen {...props({ state: { kind, title: `state-${kind}` } })} />);
    expect(screen.getByText(`state-${kind}`)).toBeInTheDocument();
    expect(screen.queryByRole('grid')).toBeNull();
  });
});
