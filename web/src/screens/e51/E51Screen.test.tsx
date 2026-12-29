import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setSessionLocale } from '../../i18n/catalog';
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
      { metric: 'ibu', value: 38, unit: 'IBU', precision: 1, inputs: [] },
      { metric: 'og', value: 1.052, unit: 'SG', precision: 3, inputs: [] },
    ],
  },
  done: { label: 'Done', onPress: vi.fn() },
} satisfies E51ScreenProps;

describe('E51Screen', () => {
  beforeEach(() => setSessionLocale('en'));
  afterEach(() => setSessionLocale(null));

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
    expect(
      screen.getByText(
        'Source: Result calculated by the engine · Schema v1 · Calculation engine 0.1.0',
      ),
    ).toBeVisible();
    expect(screen.getByRole('heading', { name: 'ibu = 38\u00a0IBU' })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'og = 1.052\u00a0SG' })).toBeVisible();
    expect(screen.getByText('Precision: 1')).toBeVisible();
    expect(screen.getByText('Precision: 3')).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(
      screen.getByText('This response does not include the formula name or inputs.'),
    ).toBeVisible();
    expect(screen.queryByText('Warnings')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(calculationProps.done.onPress).toHaveBeenCalledOnce();
  });

  it('renders the server calculation explanation with a single metric and no obsolete rows', () => {
    render(
      <E51Screen
        title={calculationProps.title}
        kind="ready"
        calculation={{
          engine_version: '0.1.0',
          schema_version: 1,
          source: 'stored',
          metrics: [{ metric: 'color', value: 8, unit: 'SRM', precision: 1, inputs: [] }],
        }}
      />,
    );
    expect(screen.getByRole('heading', { name: calculationProps.title })).toBeVisible();
    expect(screen.getByRole('heading', { name: 'color = 8\u00a0SRM' })).toBeVisible();
    expect(
      screen.getByText('Source: Saved result · Schema v1 · Calculation engine 0.1.0'),
    ).toBeVisible();
    expect(screen.getByText('Precision: 1')).toBeVisible();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(
      screen.getByText('This response does not include the formula name or inputs.'),
    ).toBeVisible();
    expect(screen.queryByText('Warnings')).not.toBeInTheDocument();
    expect(screen.queryByText('Calculation method')).not.toBeInTheDocument();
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
