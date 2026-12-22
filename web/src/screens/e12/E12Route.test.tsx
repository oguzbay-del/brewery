import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({ listWaterProfiles: vi.fn(), calculateWater: vi.fn() }));
vi.mock('./api', () => api);

import { E12Route, type E12RouteContext } from './E12Route';
import { e12Text } from './text';

const text = e12Text('en');
const context: E12RouteContext = {
  kind: 'all_grain',
  waterL: 25,
  mashPh: {
    grains: [{ amount_kg: 5, color_srm: 3, kind: 'grain' }],
    mash_thickness_l_per_kg: 3,
    target_ph: 5.4,
  },
  acidStrengths: { lactic: 88 },
};

const profile = {
  id: 'p1',
  name: 'Tap',
  calcium_mg_l: 50,
  ph: 7.4,
  created_at: '',
  updated_at: '',
  version: 1,
};

function problem(status: number) {
  return new ApiError(status, null);
}

beforeEach(() => {
  api.listWaterProfiles.mockResolvedValue({ items: [profile] });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E12Route', () => {
  it('sends the selected profile and the salts and shows the server results', async () => {
    api.calculateWater.mockResolvedValue({
      water_ph: 7.4,
      mash_ph: { estimated_ph: 5.41 },
      warnings: ['chalk_solubility'],
    });
    render(<E12Route workspaceId="w1" context={context} />);
    const gypsum = await screen.findByLabelText(new RegExp(text.salt.gypsum));
    fireEvent.change(gypsum, { target: { value: '3' } });
    fireEvent.blur(gypsum);
    fireEvent.click(screen.getByRole('button', { name: text.calculate }));
    expect(await screen.findByText('5.41')).toBeInTheDocument();
    expect(screen.getByText(text.warningChalk)).toBeInTheDocument();
    const body = api.calculateWater.mock.calls[0]?.[1];
    expect(body?.waters[0]?.ions.calcium_ppm).toBe(50);
    expect(body?.salts).toEqual([{ salt: 'gypsum', amount_g: 3, usage: 'mash' }]);
    // No acid volume was entered, so the request has no acid dose.
    expect(body?.mash_ph?.acids).toEqual([]);
  });

  it('sends the acid volume and the acid concentration', async () => {
    api.calculateWater.mockResolvedValue({ mash_ph: { estimated_ph: 5.4 } });
    render(<E12Route workspaceId="w1" context={context} />);
    const volume = await screen.findByLabelText(
      new RegExp(`${text.acid.lactic}, ${text.volume}`, 'i'),
    );
    fireEvent.change(volume, { target: { value: '2.5' } });
    fireEvent.blur(volume);
    fireEvent.click(screen.getByRole('button', { name: text.calculate }));
    await screen.findByText('5.4');
    const body = api.calculateWater.mock.calls[0]?.[1];
    expect(body?.mash_ph?.acids).toEqual([
      { acid: 'lactic', volume_ml: 2.5, concentration_pct: 88 },
    ]);
  });

  it('uses the acid concentration that the user enters', async () => {
    api.calculateWater.mockResolvedValue({ mash_ph: { estimated_ph: 5.4 } });
    render(<E12Route workspaceId="w1" context={context} />);
    const volume = await screen.findByLabelText(
      new RegExp(`${text.acid.lactic}, ${text.volume}`, 'i'),
    );
    fireEvent.change(volume, { target: { value: '2' } });
    fireEvent.blur(volume);
    const concentration = screen.getByLabelText(
      new RegExp(`${text.acid.lactic}, ${text.concentration}`, 'i'),
    );
    fireEvent.change(concentration, { target: { value: '80' } });
    fireEvent.blur(concentration);
    fireEvent.click(screen.getByRole('button', { name: text.calculate }));
    await screen.findByText('5.4');
    const body = api.calculateWater.mock.calls[0]?.[1];
    expect(body?.mash_ph?.acids).toEqual([{ acid: 'lactic', volume_ml: 2, concentration_pct: 80 }]);
  });

  it('shows the profile match of the last calculation', async () => {
    api.calculateWater.mockResolvedValue({ water_ph: 7.4, mash_ph: { estimated_ph: 5.41 } });
    render(<E12Route workspaceId="w1" context={context} />);
    fireEvent.click(await screen.findByRole('button', { name: text.calculate }));
    expect(await screen.findByRole('heading', { name: text.matchLabel })).toBeInTheDocument();
    expect(screen.getByText('Tap', { selector: 'strong' })).toBeInTheDocument();
  });

  it('shows a calculation error', async () => {
    api.calculateWater.mockRejectedValue(problem(500));
    render(<E12Route workspaceId="w1" context={context} />);
    fireEvent.click(await screen.findByRole('button', { name: text.calculate }));
    expect(await screen.findByText(text.calcErrorTitle)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: text.matchLabel })).toBeNull();
  });

  it('shows a permission message when the calculation is forbidden', async () => {
    api.calculateWater.mockRejectedValue(problem(403));
    render(<E12Route workspaceId="w1" context={context} />);
    fireEvent.click(await screen.findByRole('button', { name: text.calculate }));
    expect(await screen.findByText(text.calcForbiddenTitle)).toBeInTheDocument();
  });

  it('shows the loading state first', () => {
    api.listWaterProfiles.mockReturnValue(new Promise(() => undefined));
    render(<E12Route workspaceId="w1" context={context} />);
    expect(screen.getByText(text.loading)).toBeInTheDocument();
  });

  it('shows the empty state for no profiles', async () => {
    api.listWaterProfiles.mockResolvedValue({ items: [] });
    render(<E12Route workspaceId="w1" context={context} />);
    expect(await screen.findByText(text.emptyTitle)).toBeInTheDocument();
  });

  it('shows the error state and retries', async () => {
    api.listWaterProfiles.mockRejectedValueOnce(problem(500));
    render(<E12Route workspaceId="w1" context={context} />);
    fireEvent.click(await screen.findByRole('button', { name: text.retry }));
    await waitFor(() => expect(api.listWaterProfiles).toHaveBeenCalledTimes(2));
    expect(await screen.findByRole('button', { name: text.calculate })).toBeInTheDocument();
  });

  it('shows the forbidden state for 403', async () => {
    api.listWaterProfiles.mockRejectedValue(problem(403));
    render(<E12Route workspaceId="w1" context={context} />);
    expect(await screen.findByText(text.forbiddenTitle)).toBeInTheDocument();
  });

  it('clears previous results and warnings when the water profile changes', async () => {
    const secondProfile = { ...profile, id: 'p2', name: 'RO', calcium_mg_l: 5, ph: 7.0 };
    api.listWaterProfiles.mockResolvedValue({ items: [profile, secondProfile] });
    api.calculateWater.mockResolvedValue({
      water_ph: 7.4,
      mash_ph: { estimated_ph: 5.41 },
      warnings: ['chalk_solubility'],
    });

    render(<E12Route workspaceId="w1" context={context} />);
    fireEvent.click(await screen.findByRole('button', { name: text.calculate }));
    expect(await screen.findByText('5.41')).toBeInTheDocument();
    expect(screen.getByText('Tap', { selector: 'strong' })).toBeInTheDocument();
    expect(screen.getByText(text.warningChalk)).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.profile) }));
    fireEvent.click(screen.getByRole('option', { name: 'RO' }));

    expect(screen.queryByText('5.41')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: text.matchLabel })).not.toBeInTheDocument();
    expect(screen.queryByText(text.warningChalk)).not.toBeInTheDocument();
  });

  it('ignores an out-of-order late response after the water profile changes', async () => {
    const secondProfile = { ...profile, id: 'p2', name: 'RO', calcium_mg_l: 5, ph: 7.0 };
    api.listWaterProfiles.mockResolvedValue({ items: [profile, secondProfile] });
    let resolveFirst!: (value: unknown) => void;
    let resolveSecond!: (value: unknown) => void;
    api.calculateWater
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise((resolve) => {
          resolveSecond = resolve;
        }),
      );

    render(<E12Route workspaceId="w1" context={context} />);
    const calcButton = await screen.findByRole('button', { name: text.calculate });
    fireEvent.click(calcButton);

    fireEvent.click(screen.getByRole('button', { name: new RegExp(text.profile) }));
    fireEvent.click(screen.getByRole('option', { name: 'RO' }));
    fireEvent.click(screen.getByRole('button', { name: text.calculate }));

    resolveSecond({ water_ph: 7.0, mash_ph: { estimated_ph: 5.25 } });
    expect(await screen.findByText('5.25')).toBeInTheDocument();
    expect(screen.getByText('RO', { selector: 'strong' })).toBeInTheDocument();

    await act(async () => {
      resolveFirst({
        water_ph: 7.4,
        mash_ph: { estimated_ph: 5.49 },
        warnings: ['chalk_solubility'],
      });
    });

    expect(screen.getByRole('button', { name: text.calculate })).toBeEnabled();
    expect(screen.queryByText('5.49')).not.toBeInTheDocument();
    expect(screen.queryByText(text.warningChalk)).not.toBeInTheDocument();
    expect(screen.getByText('5.25')).toBeInTheDocument();
    expect(screen.getByText('RO', { selector: 'strong' })).toBeInTheDocument();
  });
});
