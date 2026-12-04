import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { E03Screen, type E03ScreenProps } from './index';

const props = {
  title: 'Screen title',
  kind: 'ready',

  total: { label: 'Total bitterness', value: '38' },
  phases: [
    {
      id: 'boil',
      title: 'Boil',
      detail: '60 min',
      additions: [
        { id: 'a', name: 'Ready example', timing: '60 min', amount: '20 g' },
        { id: 'b', name: 'Cascade', timing: '10 min', amount: '30 g' },
      ],
    },
  ],
  moveEarlierLabel: ({ name }) => `Earlier: ${name}`,
  moveLaterLabel: ({ name }) => `Later: ${name}`,
  onMove: vi.fn(),
} satisfies E03ScreenProps;

describe('E03Screen', () => {
  it('renders the supplied data and forwards actions', () => {
    render(<E03Screen {...props} />);
    expect(screen.getByRole('heading', { name: props.title })).toBeVisible();

    expect(screen.getByText('Ready example')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Earlier: Ready example' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Earlier: Cascade' }));
    expect(props.onMove).toHaveBeenCalledWith('boil', 'b', 'earlier');
  });

  it.each(['loading', 'empty', 'error', 'permission'] as const)(
    'uses route copy and hides ready content in the %s state',
    (kind) => {
      render(
        <E03Screen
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
