import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { E05Screen, type E05ScreenProps } from './index';

const props = {
  title: 'Screen title',
  kind: 'ready',

  sheetTitle: 'Brew sheet',
  steps: [
    {
      id: 'step',
      name: 'Ready example',
      plan: '66 °C',
      fields: {
        started: { label: 'Start time', value: '' },
        finished: { label: 'End time', value: '' },
        actual: { label: 'Actual result', value: '' },
        note: { label: 'Note', value: '' },
      },
    },
  ],
  actions: { print: { label: 'Print', onPress: vi.fn() } },
  onStepChange: vi.fn(),
} satisfies E05ScreenProps;

describe('E05Screen', () => {
  it('renders the supplied data and forwards actions', () => {
    render(<E05Screen {...props} />);
    expect(screen.getByRole('heading', { name: props.title })).toBeVisible();

    expect(screen.getByText('Ready example')).toBeVisible();
    fireEvent.change(screen.getByRole('textbox', { name: 'Start time' }), {
      target: { value: '08:30' },
    });
    expect(props.onStepChange).toHaveBeenCalledWith('step', 'started', '08:30');
    fireEvent.click(screen.getByRole('button', { name: 'Print' }));
    expect(props.actions.print.onPress).toHaveBeenCalledOnce();
  });

  it.each(['loading', 'empty', 'error', 'permission'] as const)(
    'uses route copy and hides ready content in the %s state',
    (kind) => {
      render(
        <E05Screen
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
