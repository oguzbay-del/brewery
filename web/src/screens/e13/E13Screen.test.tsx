import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { mashStepsFromSnapshot } from './api';
import { E13Screen, type E13ScreenProps } from './index';

const props = {
  title: 'Screen title',
  kind: 'ready',

  mash: {
    title: 'Mash',
    profile: { label: 'Mash profile', options: [] },
    columns: {
      name: 'Step',
      method: 'Type',
      temperature: 'Temperature',
      duration: 'Duration',
      water: 'Water',
    },
    emptyTitle: 'No mash steps yet.',
    steps: [
      {
        id: 'a',
        name: 'Ready example',
        method: 'Infusion',
        temperature: '66 °C',
        duration: '60 min',
        water: '15 L',
      },
    ],
  },
  starter: {
    title: 'Starter',
    yeast: 'WLP001',
    metrics: [{ label: 'Viability', value: '71%' }],
    reminder: { label: 'Add reminder', onPress: vi.fn() },
  },
} satisfies E13ScreenProps;

describe('E13Screen', () => {
  it('renders the supplied data and forwards actions', () => {
    render(<E13Screen {...props} />);
    expect(screen.getByRole('heading', { name: props.title })).toBeVisible();

    expect(screen.getByText('Ready example')).toBeVisible();
    expect(screen.getByText('71%')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Add reminder' }));
    expect(props.starter.reminder.onPress).toHaveBeenCalledOnce();
  });

  it('renders every mash step of the recipe version', () => {
    const steps = [
      {
        id: 'a',
        name: 'Saccharification',
        method: 'Infusion',
        temperature: '66 °C',
        duration: '60 min',
        water: '15 L',
      },
      {
        id: 'b',
        name: 'Mash out',
        method: 'Temperature',
        temperature: '76 °C',
        duration: '10 min',
        water: '—',
      },
    ];

    render(<E13Screen {...props} mash={{ ...props.mash, steps }} />);

    expect(screen.getByText('Saccharification')).toBeVisible();
    expect(screen.getByText('Mash out')).toBeVisible();
    expect(screen.getByText('76 °C')).toBeVisible();
    expect(screen.getByText('10 min')).toBeVisible();
  });

  it('shows an empty state when the recipe version has no mash steps', () => {
    render(<E13Screen {...props} mash={{ ...props.mash, steps: [] }} />);

    expect(screen.getByText('No mash steps yet.')).toBeVisible();
    expect(screen.queryByText('Ready example')).not.toBeInTheDocument();
  });

  it('maps a recipe version mash snapshot to table rows', () => {
    const rows = mashStepsFromSnapshot(
      {
        biab: false,
        steps: [{ kind: 'infusion', temp_c: 66, time_min: 60, infusion_l: 15 }],
      },
      {
        methods: { infusion: 'Infusion', decoction: 'Decoction', temperature: 'Temperature' },
        minutes: 'min',
      },
    );

    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: '0-infusion',
      name: 'Infusion',
      method: 'Infusion',
      temperature: '66 °C',
      duration: '60 min',
      water: '15 L',
    });
  });

  it.each(['loading', 'empty', 'error', 'permission'] as const)(
    'uses route copy and hides ready content in the %s state',
    (kind) => {
      render(
        <E13Screen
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
