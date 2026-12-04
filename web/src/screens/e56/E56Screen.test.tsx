import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { E56Screen, type E56ScreenProps } from './index';

const props = {
  title: 'Screen title',
  kind: 'ready',

  active: {
    title: 'On dashboard',
    cards: [
      { id: 'tasks', title: 'Ready example' },
      { id: 'vessels', title: 'Tanks' },
    ],
  },
  available: { title: 'Available', cards: [{ id: 'alerts', title: 'Alerts' }] },
  views: { title: 'Saved views', select: { label: 'View', options: [] } },
  done: { label: 'Done', onPress: vi.fn() },
  cardLabel: (action, card) => `${action} ${card.title}`,
  onAdd: vi.fn(),
  onRemove: vi.fn(),
  onMove: vi.fn(),
} satisfies E56ScreenProps;

describe('E56Screen', () => {
  it('renders the supplied data and forwards actions', () => {
    render(<E56Screen {...props} />);
    expect(screen.getByRole('heading', { name: props.title })).toBeVisible();

    expect(screen.getByText('Ready example')).toBeVisible();
    expect(screen.getByRole('button', { name: 'up Ready example' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'up Tanks' }));
    expect(props.onMove).toHaveBeenCalledWith('vessels', 'up');
    fireEvent.click(screen.getByRole('button', { name: 'add Alerts' }));
    expect(props.onAdd).toHaveBeenCalledWith('alerts');
  });

  it.each(['loading', 'empty', 'error', 'permission'] as const)(
    'uses route copy and hides ready content in the %s state',
    (kind) => {
      render(
        <E56Screen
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
