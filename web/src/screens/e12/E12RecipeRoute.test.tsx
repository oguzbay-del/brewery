import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({ listWaterProfiles: vi.fn(), calculateWater: vi.fn() }));
vi.mock('./api', () => api);
const recipeApi = vi.hoisted(() => ({
  getWaterVersion: vi.fn(),
  calculateWaterVersion: vi.fn(),
  saveWaterDraft: vi.fn(),
}));
vi.mock('./recipeApi', () => recipeApi);

import { E12RecipeRoute, formOf, profileResults, waterPatch } from './E12RecipeRoute';
import type { WaterVersion } from './recipeApi';
import { e12Text } from './text';

const text = e12Text('en');

const tap = {
  id: 'p1',
  name: 'Tap',
  calcium_mg_l: 50,
  magnesium_mg_l: 10,
  sodium_mg_l: 15,
  sulfate_mg_l: 40,
  chloride_mg_l: 30,
  bicarbonate_mg_l: 150,
  ph: 7.5,
  created_at: '',
  updated_at: '',
  version: 1,
};
const ro = { ...tap, id: 'p2', name: 'RO', calcium_mg_l: 1, bicarbonate_mg_l: 2, ph: 6 };

function version(overrides: Partial<WaterVersion> = {}): WaterVersion {
  return {
    id: 'v1',
    recipe_id: 'r1',
    number: 1,
    status: 'draft',
    approved_at: null,
    created_at: '',
    updated_at: '',
    version: 3,
    fermentables: [],
    hops: [],
    yeasts: [],
    miscs: [],
    water_snapshot: { source: { water_profile_id: 'p1', name: 'Tap', calcium_mg_l: 50 } },
    water_additions: [
      { id: 'l1', agent: 'gypsum', stage: 'mash', amount_kg: 0.005 },
      { id: 'l2', agent: 'calcium_chloride', stage: 'sparge', amount_kg: 0.002 },
      { id: 'l3', agent: 'lactic_acid', stage: 'mash', amount_kg: 0.004, concentration_pct: 88 },
      { id: 'l4', agent: 'acid_malt', stage: 'mash', amount_kg: 0.1 },
    ],
    calc_summary: null,
    ...overrides,
  } as WaterVersion;
}

const serverProfile = {
  water_ph: 7.5,
  mash: { calcium_ppm: 112.3, sulfate_ppm: 139.45 },
  mash_stats: { residual_alkalinity_ppm: 1.12, sulfate_chloride_ratio: 1.43 },
  mash_ph: { grist_ph: 5.62, estimated_ph: 5.62, adjusted_ph: 5.38 },
  warnings: [],
  inputs: { mash_thickness_l_per_kg: 3, target_ph: 5.4, ignored: [] },
};

beforeEach(() => {
  api.listWaterProfiles.mockResolvedValue({ items: [tap, ro] });
  recipeApi.getWaterVersion.mockResolvedValue({ version: version(), etag: '"3"' });
  recipeApi.calculateWaterVersion.mockResolvedValue({ water_profile: serverProfile });
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E12RecipeRoute', () => {
  it('shows the stored additions and the server water profile', async () => {
    render(<E12RecipeRoute workspaceId="w1" versionId="v1" canWrite />);
    expect(await screen.findByText('5.38')).toBeInTheDocument();
    expect(screen.getByText(text.adjustedPh)).toBeInTheDocument();
    expect(screen.getByText(text.ion.sulfate_ppm)).toBeInTheDocument();
    expect(screen.getByLabelText(new RegExp(text.salt.gypsum))).toHaveValue('5');
    expect(screen.getByLabelText(new RegExp(`${text.acid.lactic}, ${text.mass}`))).toHaveValue('4');
    expect(recipeApi.calculateWaterVersion).toHaveBeenCalledWith('w1', 'v1', expect.anything());
  });

  it('saves the source water and the mash additions to the draft and calculates again', async () => {
    const saved = version({
      version: 4,
      water_snapshot: { source: { water_profile_id: 'p2', name: 'RO' } },
    });
    recipeApi.saveWaterDraft.mockResolvedValue({ version: saved, etag: '"4"' });
    render(<E12RecipeRoute workspaceId="w1" versionId="v1" canWrite />);
    const gypsum = await screen.findByLabelText(new RegExp(text.salt.gypsum));
    fireEvent.change(gypsum, { target: { value: '3' } });
    fireEvent.blur(gypsum);
    fireEvent.click(screen.getByRole('button', { name: text.save }));
    await waitFor(() => expect(recipeApi.saveWaterDraft).toHaveBeenCalledTimes(1));
    const [ws, id, patch, etag] = recipeApi.saveWaterDraft.mock.calls[0] ?? [];
    expect([ws, id, etag]).toEqual(['w1', 'v1', '"3"']);
    expect(patch.water_snapshot.source.water_profile_id).toBe('p1');
    expect(patch.water_additions).toEqual([
      { id: 'l2', agent: 'calcium_chloride', stage: 'sparge', amount_kg: 0.002 },
      { id: 'l4', agent: 'acid_malt', stage: 'mash', amount_kg: 0.1 },
      { agent: 'gypsum', stage: 'mash', amount_kg: 0.003 },
      { agent: 'lactic_acid', stage: 'mash', amount_kg: 0.004, concentration_pct: 88 },
    ]);
    await waitFor(() => expect(recipeApi.calculateWaterVersion).toHaveBeenCalledTimes(2));
  });

  it('shows a published version read-only', async () => {
    recipeApi.getWaterVersion.mockResolvedValue({
      version: version({ status: 'approved' }),
      etag: '"3"',
    });
    render(<E12RecipeRoute workspaceId="w1" versionId="v1" canWrite />);
    expect(await screen.findByText(text.readOnlyTitle)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.save })).toBeNull();
    expect(screen.getByLabelText(new RegExp(text.salt.gypsum))).toBeDisabled();
  });

  it('asks for a source water when the draft has none', async () => {
    recipeApi.getWaterVersion.mockResolvedValue({
      version: version({ water_snapshot: null, water_additions: [] }),
      etag: '"3"',
    });
    render(<E12RecipeRoute workspaceId="w1" versionId="v1" canWrite />);
    expect(await screen.findByText(text.noSourceTitle)).toBeInTheDocument();
    expect(recipeApi.calculateWaterVersion).not.toHaveBeenCalled();
  });

  it('shows a conflict when the draft changed in another session', async () => {
    recipeApi.saveWaterDraft.mockRejectedValue(new ApiError(412, null));
    render(<E12RecipeRoute workspaceId="w1" versionId="v1" canWrite />);
    fireEvent.click(await screen.findByRole('button', { name: text.save }));
    expect(await screen.findByText(text.conflictTitle)).toBeInTheDocument();
  });

  it('shows the load error with a retry', async () => {
    recipeApi.getWaterVersion.mockRejectedValue(new ApiError(500, null));
    render(<E12RecipeRoute workspaceId="w1" versionId="v1" canWrite />);
    expect(await screen.findByText(text.versionErrorTitle)).toBeInTheDocument();
    recipeApi.getWaterVersion.mockResolvedValue({ version: version(), etag: '"3"' });
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText('5.38')).toBeInTheDocument();
  });

  it('notes ignored additions and engine warnings', async () => {
    recipeApi.calculateWaterVersion.mockResolvedValue({
      water_profile: {
        ...serverProfile,
        warnings: ['chalk_solubility'],
        inputs: {
          ...serverProfile.inputs,
          ignored: [{ agent: 'acid_malt', stage: 'mash', reason: 'not_supported' }],
        },
      },
    });
    render(<E12RecipeRoute workspaceId="w1" versionId="v1" canWrite />);
    expect(
      await screen.findByText(`${text.warningChalk} ${text.ignoredTitle}`),
    ).toBeInTheDocument();
  });
});

describe('E12 recipe form', () => {
  it('reads the mash salts and acids and keeps the other lines in the patch', () => {
    const v = version();
    const form = formOf(v);
    expect(form).toEqual({
      profileId: 'p1',
      salts: { gypsum: 5 },
      acids: { lactic: { mass: 4, concentration: 88 } },
    });
    const patch = waterPatch(v, { ...form, profileId: 'p2', salts: {} }, [tap, ro]);
    expect(patch.water_snapshot.source).toEqual({
      water_profile_id: 'p2',
      name: 'RO',
      calcium_mg_l: 1,
      magnesium_mg_l: 10,
      sodium_mg_l: 15,
      sulfate_mg_l: 40,
      chloride_mg_l: 30,
      bicarbonate_mg_l: 2,
      ph: 6,
    });
    expect(patch.water_additions.map((line) => line.agent)).toEqual([
      'calcium_chloride',
      'acid_malt',
      'lactic_acid',
    ]);
  });

  it('drops an acid without a concentration', () => {
    const v = version({ water_additions: [] });
    const patch = waterPatch(
      v,
      { profileId: null, salts: {}, acids: { lactic: { mass: 2, concentration: null } } },
      [],
    );
    expect(patch.water_additions).toEqual([]);
    expect(patch.water_snapshot.source?.water_profile_id).toBe('p1');
  });

  it('maps only the numbers that the server gives', () => {
    const rows = profileResults({ mash_ph: { adjusted_ph: 5.4 } }, text);
    expect(rows).toEqual([{ id: 'adjusted-ph', label: text.adjustedPh, value: '5.4' }]);
  });
});

describe('pickling lime of a match', () => {
  it('is saved with the recipe agent of the server', () => {
    const form = formOf(version());
    const patch = waterPatch(version(), { ...form, salts: { pickling_lime: 2 } }, []);
    expect(patch.water_additions).toContainEqual({
      agent: 'slaked_lime',
      stage: 'mash',
      amount_kg: 0.002,
    });
    expect(formOf(version({ water_additions: patch.water_additions })).salts['pickling_lime']).toBe(
      2,
    );
  });
});
