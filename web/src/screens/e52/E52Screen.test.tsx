import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { E52Screen, type E52ScreenProps } from './index';

const props = {
  title: 'Screen title',
  kind: 'ready',

  ingredientKind: { label: 'Kind', options: [{ label: 'Malt', value: 'malt' }], value: 'malt' },
  name: { label: 'Ready example', defaultValue: 'Pilsner' },
  analysis: {
    title: 'Analysis',
    fields: [{ id: 'extract', input: { label: 'Extract', unit: '%', defaultValue: 81 } }],
  },
  save: { label: 'Save', onSubmit: vi.fn() },
  cancel: { label: 'Cancel', onPress: vi.fn() },
} satisfies E52ScreenProps;

describe('E52Screen', () => {
  it('renders the supplied data and forwards actions', () => {
    render(<E52Screen {...props} />);
    expect(screen.getByRole('heading', { name: props.title })).toBeVisible();

    expect(screen.getByRole('textbox', { name: 'Ready example' })).toHaveValue('Pilsner');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(props.save.onSubmit).toHaveBeenCalledOnce();
  });

  it.each(['loading', 'empty', 'error', 'permission'] as const)(
    'uses route copy and hides ready content in the %s state',
    (kind) => {
      render(
        <E52Screen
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
