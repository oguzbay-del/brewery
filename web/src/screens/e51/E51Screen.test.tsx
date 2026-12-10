import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { E51Screen, type E51ScreenProps } from './index';

const breakdownProps = {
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

const calculationProps = {
  title: 'How it was calculated',
  kind: 'ready',
  calculation: {
    engine_version: '0.1.0',
    schema_version: 1,
    source: 'engine',
    metrics: [
      {
        metric: 'ibu',
        value: 38,
        unit: 'IBU',
        formula: { id: 'ibu.tinseth', version: '1', doc_ref: 'formuller/03' },
        inputs: [{ name: 'boil_gravity_sg', value: 1.052, unit: 'SG', origin: 'equipment' }],
        steps: [
          {
            label: 'Hop addition 1',
            value: 38,
            unit: 'IBU',
            contributions: [{ ref: '0192f1c0-7a3b-7000-8000-000000000011', value: 38 }],
          },
        ],
        warnings: ['low alpha acid'],
      },
    ],
  },
  done: { label: 'Done', onPress: vi.fn() },
} satisfies E51ScreenProps;

describe('E51Screen', () => {
  it('renders the supplied breakdown data and forwards actions', () => {
    render(<E51Screen {...breakdownProps} />);
    expect(screen.getByRole('heading', { name: breakdownProps.title })).toBeVisible();

    expect(screen.getByText('Ready example')).toBeVisible();
    expect(screen.getByText('44.7')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(breakdownProps.done.onPress).toHaveBeenCalledOnce();
  });

  it('renders the server calculation explanation and forwards actions', () => {
    render(<E51Screen {...calculationProps} />);
    expect(screen.getByRole('heading', { name: calculationProps.title })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'ibu = 38 IBU' })).toBeVisible();
    expect(screen.getByText('ibu.tinseth v1 (formuller/03)')).toBeVisible();
    expect(screen.getByText('boil_gravity_sg')).toBeVisible();
    expect(screen.getByText('1.052 SG')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Hop addition 1: 38 IBU' })).toBeVisible();
    expect(screen.getByText('0192f1c0-7a3b-7000-8000-000000000011')).toBeVisible();
    expect(screen.getByText('low alpha acid')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(calculationProps.done.onPress).toHaveBeenCalledOnce();
  });

  it('renders the server calculation explanation with a metric that has no inputs and no steps', () => {
    render(
      <E51Screen
        title={calculationProps.title}
        kind="ready"
        calculation={{
          engine_version: '0.1.0',
          schema_version: 1,
          source: 'engine',
          metrics: [
            {
              metric: 'og',
              value: 1.052,
              unit: 'SG',
              formula: { id: 'og.simple', version: '1', doc_ref: null },
              inputs: [],
              steps: [],
              warnings: [],
            },
          ],
        }}
      />,
    );
    expect(screen.getByRole('heading', { name: 'How it was calculated' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'og = 1.052 SG' })).toBeVisible();
    expect(screen.getByText('og.simple v1')).toBeVisible();
    expect(screen.queryByText('Warnings')).not.toBeInTheDocument();
  });

  it('uses the empty state when a ready screen has no data', () => {
    render(
      <E51Screen
        title={breakdownProps.title}
        kind="ready"
        breakdownUnavailable="The server did not send a breakdown."
      />,
    );
    expect(screen.getByRole('heading', { name: breakdownProps.title })).toBeVisible();
    expect(screen.getByText('The server did not send a breakdown.')).toBeVisible();
    expect(screen.queryByText('Ready example')).not.toBeInTheDocument();
  });

  it.each(['loading', 'empty', 'error', 'permission'] as const)(
    'uses route copy and hides ready content in the %s state',
    (kind) => {
      render(
        <E51Screen
          title={breakdownProps.title}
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
