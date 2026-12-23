import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { BoilProgram, type BoilProgramLabels } from './BoilProgram';
import type { RecipeBoilVersion } from './api';

const labels: BoilProgramLabels = {
  title: 'Boil program',
  loading: 'Loading',
  error: 'Load failed',
  denied: 'Access denied',
  empty: 'No boil additions',
  retry: 'Retry',
  boilTime: 'Boil time',
  boilVolume: 'Boil volume',
  totalBitterness: 'Total bitterness',
  ingredient: 'Ingredient',
  amount: 'Amount',
  alpha: 'Alpha',
  use: 'Use',
  time: 'Time',
  temperature: 'Temperature',
  minuteUnit: 'min',
  volumeUnit: 'L',
  massUnit: 'g',
  bitternessUnit: 'IBU',
  temperatureUnit: '°C',
  unknown: 'Unknown',
  noValue: 'Not available',
  usages: {
    boil: 'Boil',
    dry_hop: 'Dry hop',
    mash: 'Mash',
    first_wort: 'First wort',
    whirlpool: 'Whirlpool',
  },
};

const version: RecipeBoilVersion = {
  id: 'version-1',
  recipe_id: 'recipe-1',
  number: 1,
  status: 'published',
  version: 1,
  boil_time_min: 60,
  boil_volume_l: 26,
  calc_summary: { ibu: 38.127 },
  hops: [
    {
      id: 'hop-1',
      name: 'Magnum',
      amount_kg: 0.019,
      alpha_pct: 12,
      usage: 'boil',
      time_min: 60,
    },
  ],
};

describe('BoilProgram', () => {
  it('shows server-provided schedule fields without a client calculation', async () => {
    const getVersion = vi.fn().mockResolvedValue(version);
    render(
      <BoilProgram
        workspaceId="workspace 1"
        versionId="version 1"
        labels={labels}
        callbacks={{ getVersion }}
      />,
    );

    expect(await screen.findByRole('rowheader', { name: 'Magnum' })).toBeVisible();
    expect(screen.getByRole('region', { name: labels.ingredient })).toHaveAttribute(
      'tabindex',
      '0',
    );
    expect(screen.getByText('19 g')).toBeVisible();
    // The total IBU shows one decimal.
    expect(screen.getByText('38.1 IBU')).toBeVisible();
    expect(screen.getAllByText('60 min')).toHaveLength(2);
    expect(getVersion).toHaveBeenCalledWith('workspace 1', 'version 1', expect.any(AbortSignal));
  });

  it('does not display a unit after an unavailable summary value', async () => {
    const getVersion = vi.fn().mockResolvedValue({
      ...version,
      boil_volume_l: null,
      calc_summary: null,
    });
    render(
      <BoilProgram
        workspaceId="workspace"
        versionId="version"
        labels={labels}
        callbacks={{ getVersion }}
      />,
    );

    expect(await screen.findByRole('rowheader', { name: 'Magnum' })).toBeVisible();
    const summary = screen.getByText(labels.boilTime).closest('dl');
    expect(summary).not.toBeNull();
    expect(within(summary!).getAllByText(labels.noValue)).toHaveLength(2);
    expect(screen.queryByText(`${labels.noValue} ${labels.volumeUnit}`)).toBeNull();
    expect(screen.queryByText(`${labels.noValue} ${labels.bitternessUnit}`)).toBeNull();
  });

  it('retries a failed request and fails closed after a 403', async () => {
    const getVersion = vi
      .fn()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(version);
    const view = render(
      <BoilProgram
        workspaceId="workspace-1"
        versionId="version-1"
        labels={labels}
        callbacks={{ getVersion }}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: labels.retry }));
    expect(await screen.findByRole('rowheader', { name: 'Magnum' })).toBeVisible();

    view.unmount();
    getVersion.mockRejectedValue(new ApiError(403, null));
    render(
      <BoilProgram
        workspaceId="workspace-2"
        versionId="version-2"
        labels={labels}
        callbacks={{ getVersion }}
      />,
    );
    expect(await screen.findByText(labels.denied)).toBeVisible();
  });

  it('does not show a stale workspace response', async () => {
    let resolveOld!: (value: RecipeBoilVersion) => void;
    const oldRequest = new Promise<RecipeBoilVersion>((resolve) => {
      resolveOld = resolve;
    });
    const getVersion = vi
      .fn()
      .mockReturnValueOnce(oldRequest)
      .mockResolvedValueOnce({ ...version, hops: [{ ...version.hops![0]!, name: 'Cascade' }] });
    const view = render(
      <BoilProgram
        workspaceId="old"
        versionId="version"
        labels={labels}
        callbacks={{ getVersion }}
      />,
    );
    view.rerender(
      <BoilProgram
        workspaceId="new"
        versionId="version"
        labels={labels}
        callbacks={{ getVersion }}
      />,
    );
    expect(await screen.findByRole('rowheader', { name: 'Cascade' })).toBeVisible();
    resolveOld(version);
    await waitFor(() => expect(screen.queryByRole('rowheader', { name: 'Magnum' })).toBeNull());
  });
});
