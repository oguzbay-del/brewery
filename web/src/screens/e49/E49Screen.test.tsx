import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { E49Screen, type E49ScreenProps } from './index';

const onMeasure = vi.fn();
const onTransfer = vi.fn();

const readyProps = {
  title: 'Tank detail',
  kind: 'ready',
  vessel: {
    name: 'FV-1',
    details: 'Fermenter · 30 L',
    batch: 'B-0001 House IPA',
    status: { label: 'In use', tone: 'info' },
    metrics: [],
  },
  groups: [
    {
      id: 'plan',
      title: 'Planned batches',
      labels: { label: 'Batch', detail: 'Recipe', date: 'Brew day' },
      rows: [
        {
          id: '0192f1c0-7a3b-7000-8000-000000000001',
          label: 'B-0002 Pale Ale',
          detail: 'Pale Ale',
          date: '2026-12-01',
        },
      ],
    },
  ],
  actions: [
    { id: 'measure', label: 'Record measurement', onPress: onMeasure },
    { id: 'transfer', label: 'Transfer', onPress: onTransfer, disabled: true },
  ],
} satisfies E49ScreenProps;

describe('E49Screen', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('shows the vessel name and the server data', () => {
    render(<E49Screen {...readyProps} />);

    expect(screen.getByRole('heading', { name: 'Tank detail' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'FV-1' })).toBeVisible();
    expect(screen.getByText('Fermenter · 30 L')).toBeVisible();
    expect(screen.getByText('In use')).toBeVisible();
    expect(screen.getByText('B-0001 House IPA')).toBeVisible();
  });

  it('forwards an action press', () => {
    render(<E49Screen {...readyProps} />);

    fireEvent.click(screen.getByRole('button', { name: 'Record measurement' }));
    expect(onMeasure).toHaveBeenCalledOnce();
    expect(onTransfer).not.toHaveBeenCalled();
  });

  it('shows each history group with its rows', () => {
    render(<E49Screen {...readyProps} />);

    expect(screen.getByRole('heading', { name: 'Planned batches' })).toBeVisible();
    expect(screen.getByText('B-0002 Pale Ale')).toBeVisible();
    expect(screen.getByText('Pale Ale')).toBeVisible();
    expect(screen.getByText('2026-12-01')).toBeVisible();
  });

  it.each(['loading', 'empty', 'error', 'permission'] as const)(
    'uses route copy and hides the vessel detail in the %s state',
    (kind) => {
      render(
        <E49Screen
          title="Tank detail"
          kind={kind}
          status={{ title: 'Route status', description: 'Route detail' }}
        />,
      );

      expect(screen.getByText('Route status')).toBeVisible();
      expect(screen.getByText('Route detail')).toBeVisible();
      expect(screen.queryByRole('heading', { name: 'FV-1' })).not.toBeInTheDocument();
      expect(screen.queryByText('B-0001 House IPA')).not.toBeInTheDocument();
    },
  );
});
