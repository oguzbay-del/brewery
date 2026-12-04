import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
  it('sends the selected profile, salts and acids and shows the server results', async () => {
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
  });

  it('shows a calculation error', async () => {
    api.calculateWater.mockRejectedValue(problem(500));
    render(<E12Route workspaceId="w1" context={context} />);
    fireEvent.click(await screen.findByRole('button', { name: text.calculate }));
    expect(await screen.findByText(text.calcErrorTitle)).toBeInTheDocument();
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
});
