import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({
  getRecipeVersion: vi.fn(),
  scaleRecipeVersion: vi.fn(),
  saveScaled: vi.fn(),
}));
vi.mock('./api', () => api);
const equipment = vi.hoisted(() => ({
  listEquipment: vi.fn(() => Promise.resolve({ items: [] as { id: string; name: string }[] })),
}));
vi.mock('../../equipment/api', () => equipment);
const adjust = vi.hoisted(() => ({
  adjustRecipeVersion: vi.fn(),
  getVersionWithEtag: vi.fn(() => Promise.reject(new Error('not loaded'))),
  saveProposedAmounts: vi.fn(),
}));
vi.mock('../../recipes/adjust/api', () => adjust);

import { E47Route } from './E47Route';
import { e47Text } from './text';
import { translate } from '../../i18n/catalog';
import { targetAdjustText } from '../../recipes/adjust/text';

const text = e47Text('en');
const version = {
  batch_volume_l: 20,
  fermentables: [{ name: 'Pale malt', amount_kg: 4 }],
  hops: [{ name: 'Cascade', amount_kg: 0.03 }],
};
const scaled = {
  factor: 2,
  batch_volume_l: 40,
  fermentables: [{ name: 'Pale malt', amount_kg: 8 }],
  hops: [{ name: 'Cascade', amount_kg: 0.06 }],
};

function view() {
  return render(<E47Route workspaceId="w" versionId="v" />);
}

async function setFactor(value: string): Promise<void> {
  const field = await screen.findByLabelText(text.factor);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  equipment.listEquipment.mockResolvedValue({ items: [] });
  adjust.getVersionWithEtag.mockRejectedValue(new Error('not loaded'));
});

async function previewWithStatus(status: string): Promise<void> {
  api.getRecipeVersion.mockResolvedValue(version);
  api.scaleRecipeVersion.mockResolvedValue(scaled);
  adjust.getVersionWithEtag.mockResolvedValue({
    version: { ...version, status },
    etag: '"3"',
  } as never);
  view();
  await setFactor('2');
  fireEvent.click(screen.getByRole('button', { name: text.preview }));
}

describe('E47Route', () => {
  it('saves the preview in a draft with the ETag of the version', async () => {
    api.saveScaled.mockResolvedValue({});
    await previewWithStatus('draft');
    fireEvent.click(await screen.findByRole('button', { name: text.apply }));
    await screen.findByText(text.applied);
    expect(api.saveScaled).toHaveBeenCalledWith(
      'w',
      'v',
      expect.objectContaining({ etag: '"3"' }),
      scaled,
      undefined,
    );
  });

  it('shows no apply button for a published version', async () => {
    await previewWithStatus('published');
    await screen.findByText(text.draftOnly);
    expect(screen.queryByRole('button', { name: text.apply })).toBeNull();
  });

  it('names a water addition by its agent and gives a misc its unit', async () => {
    api.getRecipeVersion.mockResolvedValue({
      ...version,
      miscs: [
        { name: 'Irish moss', amount: 0.005 },
        { name: 'Extract', amount: 0.2, is_liquid: true },
      ],
      water_additions: [
        { agent: 'gypsum', amount_kg: 0.004 },
        { agent: 'new_agent', amount_kg: 0.001 },
      ],
    });
    view();
    expect(await screen.findByText(translate('ui.e12.salt.gypsum', 'tr'))).toBeInTheDocument();
    expect(screen.getByText('new_agent')).toBeInTheDocument();
    expect(screen.getByText(/^0[.,]005\s*kg$/)).toBeInTheDocument();
    expect(screen.getByText(/^0[.,]2\s*L$/)).toBeInTheDocument();
  });

  it('says that the recipe changed on a 412 answer', async () => {
    api.saveScaled.mockRejectedValue(new ApiError(412, null));
    await previewWithStatus('draft');
    fireEvent.click(await screen.findByRole('button', { name: text.apply }));
    await screen.findByText(text.applyConflict);
  });

  it('sends the equipment and the mode without a value, and clears the old preview', async () => {
    equipment.listEquipment.mockResolvedValue({ items: [{ id: 'eq-1', name: 'HERMS' }] });
    api.getRecipeVersion.mockResolvedValue(version);
    api.scaleRecipeVersion.mockResolvedValue(scaled);
    view();
    fireEvent.click(await screen.findByRole('button', { name: new RegExp(text.equipment) }));
    fireEvent.click(await screen.findByRole('option', { name: 'HERMS' }));
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    expect(await screen.findByText('8 kg')).toBeInTheDocument();
    expect(api.scaleRecipeVersion.mock.calls[0]?.[2]).toEqual({
      equipment_id: 'eq-1',
      mode: 'target',
    });
    fireEvent.click(screen.getByRole('radio', { name: text.ratioMode }));
    expect(screen.queryByText('8 kg')).not.toBeInTheDocument();
  });

  it('shows server-scaled values without client rounding', async () => {
    api.getRecipeVersion.mockResolvedValue(version);
    api.scaleRecipeVersion.mockResolvedValue(scaled);
    view();
    expect(screen.getByText(text.loading)).toBeInTheDocument();
    await setFactor('2');
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    expect(await screen.findByText('8 kg')).toBeInTheDocument();
    expect(screen.getByText('60 g')).toBeInTheDocument();
    expect(screen.getByText('40')).toBeInTheDocument();
    expect(api.scaleRecipeVersion.mock.calls[0]?.[2]).toEqual({ factor: 2 });
  });

  it('compares the recipe values before and after the scaling', async () => {
    api.getRecipeVersion.mockResolvedValue({
      ...version,
      calc_summary: { og_sg: 1.052, ibu: 38, color_srm: 7, water: { total_water_l: 35 } },
    });
    api.scaleRecipeVersion.mockResolvedValue({
      ...scaled,
      summary: { og_sg: 1.053, ibu: 39, color_srm: 7.2, water: { total_water_l: 58.6 } },
    });
    view();
    await setFactor('2');
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    const totals = await screen.findByRole('grid', { name: text.totals });
    expect(within(totals).getByRole('row', { name: /OG/ })).toHaveTextContent('1.0521.053');
    expect(within(totals).getByRole('row', { name: /IBU/ })).toHaveTextContent('3839');
    expect(
      within(totals).getByRole('row', { name: new RegExp(text.totalWater) }),
    ).toHaveTextContent(/35.L58\.6.L/);
  });

  it('sends batch_volume_l in volume mode', async () => {
    api.getRecipeVersion.mockResolvedValue(version);
    api.scaleRecipeVersion.mockResolvedValue(scaled);
    view();
    await screen.findByLabelText(text.factor);
    fireEvent.click(screen.getByRole('radio', { name: text.volumeMode }));
    const volume = await screen.findByLabelText(new RegExp(text.volume));
    fireEvent.change(volume, { target: { value: '40' } });
    fireEvent.blur(volume);
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    await waitFor(() => expect(api.scaleRecipeVersion).toHaveBeenCalled());
    expect(api.scaleRecipeVersion.mock.calls[0]?.[2]).toEqual({ batch_volume_l: 40 });
  });

  it('rejects an empty value without a request', async () => {
    api.getRecipeVersion.mockResolvedValue(version);
    view();
    await screen.findByLabelText(text.factor);
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    expect(await screen.findByText(text.valueRequired)).toBeInTheDocument();
    expect(api.scaleRecipeVersion).not.toHaveBeenCalled();
  });

  it('shows a preview error on a server failure', async () => {
    api.getRecipeVersion.mockResolvedValue(version);
    api.scaleRecipeVersion.mockRejectedValue(new ApiError(500, null));
    view();
    await setFactor('2');
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    expect(await screen.findByText(text.previewError)).toBeInTheDocument();
  });

  it('shows forbidden when the preview returns 403', async () => {
    api.getRecipeVersion.mockResolvedValue(version);
    api.scaleRecipeVersion.mockRejectedValue(new ApiError(403, null));
    view();
    await setFactor('2');
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    expect(await screen.findByText(text.forbiddenTitle)).toBeInTheDocument();
  });

  it('shows an empty table for a recipe without ingredients', async () => {
    api.getRecipeVersion.mockResolvedValue({ batch_volume_l: 20 });
    view();
    expect(await screen.findByText(text.emptyTitle)).toBeInTheDocument();
  });

  it('shows a load error with retry and a forbidden state', async () => {
    api.getRecipeVersion.mockRejectedValueOnce(new ApiError(500, null));
    view();
    expect(await screen.findByText(text.errorTitle)).toBeInTheDocument();
    api.getRecipeVersion.mockRejectedValue(new ApiError(403, null));
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText(text.forbiddenTitle)).toBeInTheDocument();
  });

  it('discards a pending preview when switching modes and accepts a fresh preview', async () => {
    api.getRecipeVersion.mockResolvedValue(version);
    let resolveObsolete!: (value: typeof scaled) => void;
    const freshScaled = {
      factor: 1.5,
      batch_volume_l: 30,
      fermentables: [{ name: 'Pale malt', amount_kg: 6 }],
      hops: [{ name: 'Cascade', amount_kg: 0.045 }],
    };
    api.scaleRecipeVersion
      .mockReturnValueOnce(
        new Promise<typeof scaled>((resolve) => {
          resolveObsolete = resolve;
        }),
      )
      .mockResolvedValueOnce(freshScaled);

    view();
    await setFactor('2');
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    expect(screen.getByRole('button', { name: text.preview })).toBeDisabled();

    fireEvent.click(screen.getByRole('radio', { name: text.volumeMode }));
    expect(screen.getByRole('button', { name: text.preview })).toBeEnabled();

    await act(async () => {
      resolveObsolete(scaled);
    });

    expect(screen.queryByText('8 kg')).not.toBeInTheDocument();
    expect(screen.queryByText('40')).not.toBeInTheDocument();

    const volume = await screen.findByLabelText(new RegExp(text.volume));
    fireEvent.change(volume, { target: { value: '30' } });
    fireEvent.blur(volume);
    fireEvent.click(screen.getByRole('button', { name: text.preview }));

    expect(await screen.findByText('6 kg')).toBeInTheDocument();
    expect(screen.getByText('30')).toBeInTheDocument();
  });

  it('clears the prior version while loading and ignores an obsolete version response', async () => {
    let resolveObsolete!: (value: typeof version) => void;
    let resolveCurrent!: (value: typeof version) => void;
    api.getRecipeVersion
      .mockResolvedValueOnce(version)
      .mockImplementationOnce(
        () =>
          new Promise<typeof version>((resolve) => {
            resolveObsolete = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise<typeof version>((resolve) => {
            resolveCurrent = resolve;
          }),
      );
    api.scaleRecipeVersion.mockResolvedValue(scaled);

    const { rerender } = view();
    await setFactor('2');
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    expect(await screen.findByText('8 kg')).toBeInTheDocument();

    rerender(<E47Route workspaceId="w" versionId="obsolete" />);
    expect(screen.getByText(text.loading)).toBeInTheDocument();
    expect(screen.queryByText('Pale malt')).not.toBeInTheDocument();
    expect(screen.queryByText('40')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: text.preview })).not.toBeInTheDocument();

    rerender(<E47Route workspaceId="other" versionId="current" />);
    const current = { ...version, fermentables: [{ name: 'Wheat malt', amount_kg: 4 }] };
    await act(async () => resolveCurrent(current));
    expect(screen.getByText('Wheat malt')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: text.preview }));
    expect(await screen.findByText(text.valueRequired)).toBeInTheDocument();
    expect(api.scaleRecipeVersion).toHaveBeenCalledTimes(1);

    await act(async () => resolveObsolete(version));
    expect(screen.getByText('Wheat malt')).toBeInTheDocument();
    expect(screen.queryByText('Pale malt')).not.toBeInTheDocument();
  });

  it('loads the recipe again after a saved target and keeps the save message', async () => {
    const adjustText = targetAdjustText();
    const saved = { ...version, fermentables: [{ name: 'Pale malt', amount_kg: 5 }] };
    api.getRecipeVersion.mockResolvedValueOnce(version).mockResolvedValue(saved);
    api.scaleRecipeVersion.mockResolvedValue(scaled);
    adjust.getVersionWithEtag.mockResolvedValue({
      version: { ...version, status: 'draft' },
      etag: '"1"',
    } as never);
    adjust.adjustRecipeVersion.mockResolvedValue({
      target: 'og',
      value: 1.06,
      status: 'adjusted',
      reached: true,
      color_min_srm: null,
      color_max_srm: null,
      fermentables: saved.fermentables,
      hops: version.hops,
      summary: null,
    });
    adjust.saveProposedAmounts.mockResolvedValue({});
    view();
    await setFactor('2');
    fireEvent.click(screen.getAllByRole('button', { name: text.preview })[0]!);
    expect(await screen.findByText('8 kg')).toBeInTheDocument();

    const target = screen.getByLabelText(new RegExp(adjustText.valueLabel.og));
    fireEvent.change(target, { target: { value: '1.06' } });
    fireEvent.blur(target);
    const panel = target.closest('section')!;
    fireEvent.click(within(panel).getByRole('button', { name: adjustText.preview }));
    fireEvent.click(await within(panel).findByRole('button', { name: adjustText.save }));

    const lines = screen.getByRole('grid', { name: text.table });
    expect(await within(lines).findByText('5 kg')).toBeInTheDocument();
    expect(within(lines).queryByText('4 kg')).not.toBeInTheDocument();
    expect(api.getRecipeVersion).toHaveBeenCalledTimes(2);
    // The old preview belongs to the old amounts.
    expect(screen.queryByText('8 kg')).not.toBeInTheDocument();
    expect(screen.getByText(adjustText.saved)).toBeInTheDocument();
  });
});
