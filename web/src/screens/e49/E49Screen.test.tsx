import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { E49Screen, type E49ScreenProps } from './index';

const props = {
  title: 'Screen title',
  kind: 'ready',

  vessel: {
    details: '10 hL',
    batch: 'Ready example',
    status: { label: 'In use', tone: 'info' },
    metrics: [],
  },
  groups: [],
  actions: [{ id: 'measure', label: 'Record measurement', onPress: vi.fn() }],
} satisfies E49ScreenProps;

describe('E49Screen', () => {
  it('renders the supplied data and forwards actions', () => {
    render(<E49Screen {...props} />);
    expect(screen.getByRole('heading', { name: props.title })).toBeVisible();

    expect(screen.getByText('Ready example')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Record measurement' }));
    expect(props.actions[0]?.onPress).toHaveBeenCalledOnce();
  });

  it.each(['loading', 'empty', 'error', 'permission'] as const)(
    'uses route copy and hides ready content in the %s state',
    (kind) => {
      render(
        <E49Screen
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
