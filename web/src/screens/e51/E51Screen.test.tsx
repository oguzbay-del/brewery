import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { E51Screen, type E51ScreenProps } from './index';

const props = {
  title: 'Screen title',
  kind: 'ready',

  metric: { label: 'Original gravity', value: '1.052' },
  breakdown: {
    title: 'Contributions',
    labels: { ingredient: 'Ingredient', basis: 'Basis', value: 'Value' },
    contributions: [{ id: 'malt', ingredient: 'Ready example', basis: '4.50 kg', value: '44.7' }],
    explanation: { title: 'Calculation method', detail: 'Explanation from the route' },
  },
  done: { label: 'Done', onPress: vi.fn() },
} satisfies E51ScreenProps;

describe('E51Screen', () => {
  it('renders the supplied data and forwards actions', () => {
    render(<E51Screen {...props} />);
    expect(screen.getByRole('heading', { name: props.title })).toBeVisible();

    expect(screen.getByText('Ready example')).toBeVisible();
    expect(screen.getByText('44.7')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(props.done.onPress).toHaveBeenCalledOnce();
  });

  it.each(['loading', 'empty', 'error', 'permission'] as const)(
    'uses route copy and hides ready content in the %s state',
    (kind) => {
      render(
        <E51Screen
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
