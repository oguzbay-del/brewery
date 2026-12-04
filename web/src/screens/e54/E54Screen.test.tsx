import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { E54Screen, type E54ScreenProps } from './index';

const props = {
  title: 'Screen title',
  kind: 'ready',

  measurements: {
    title: 'Measurements',
    labels: { name: 'Metric', profile: 'Profile', readings: 'Readings', status: 'Status' },
    rows: [
      {
        id: 'efficiency',
        name: 'Ready example',
        profile: '72%',
        readings: '74%, 74%, 74%',
        status: 'Proposal ready',
      },
    ],
  },
  proposals: [
    {
      id: 'efficiency',
      title: 'Efficiency proposal',
      explanation: 'Server proposal',
      rows: [],
      labels: { name: 'Metric', current: 'Current', proposed: 'Proposed' },
      applyLabel: 'Apply',
      dismissLabel: 'Dismiss',
    },
  ],
  onApply: vi.fn(),
} satisfies E54ScreenProps;

describe('E54Screen', () => {
  it('renders the supplied data and forwards actions', () => {
    render(<E54Screen {...props} />);
    expect(screen.getByRole('heading', { name: props.title })).toBeVisible();

    expect(screen.getByText('Ready example')).toBeVisible();
    expect(props.onApply).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    expect(props.onApply).toHaveBeenCalledWith('efficiency');
  });

  it.each(['loading', 'empty', 'error', 'permission'] as const)(
    'uses route copy and hides ready content in the %s state',
    (kind) => {
      render(
        <E54Screen
          title={props.title}
          kind={kind}
          status={{ title: 'Route status', description: 'Route detail' }}
        />,
      );
      expect(screen.getByRole('status')).toHaveTextContent('Route status');
      expect(screen.getByText('Route detail')).toBeVisible();
      expect(screen.queryByText('Ready example')).not.toBeInTheDocument();
    },
  );
});
