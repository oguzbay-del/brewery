import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { E57Screen, type E57ScreenProps } from './index';

const props = {
  title: 'Screen title',
  kind: 'ready',

  priorities: { title: 'Ready example', rules: [] },
  preferences: {
    title: 'Preferences',
    quietStart: { label: 'Quiet hours start', defaultValue: '22:00' },
    quietEnd: { label: 'Quiet hours end', defaultValue: '07:00' },
    digest: { label: 'Daily summary', defaultValue: '17:30' },
  },
  save: { label: 'Save', onSubmit: vi.fn() },
} satisfies E57ScreenProps;

describe('E57Screen', () => {
  it('renders the supplied data and forwards actions', () => {
    render(<E57Screen {...props} />);
    expect(screen.getByRole('heading', { name: props.title })).toBeVisible();

    expect(screen.getByRole('group', { name: 'Ready example' })).toBeVisible();
    expect(screen.queryByRole('group', { name: 'Shifts' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(props.save.onSubmit).toHaveBeenCalledOnce();
  });

  it.each(['loading', 'empty', 'error', 'permission'] as const)(
    'uses route copy and hides ready content in the %s state',
    (kind) => {
      render(
        <E57Screen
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
