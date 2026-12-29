import { fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import BrewSheet from './BrewSheet';
import { sheetFixture } from './sheetFixture';

function rowNames() {
  return within(screen.getByRole('table'))
    .getAllByRole('rowheader')
    .map((cell) => cell.textContent);
}

afterEach(() => vi.restoreAllMocks());

describe('BrewSheet', () => {
  it('shows the steps, the targets and the empty rows of the server data', async () => {
    const load = vi.fn().mockResolvedValue(sheetFixture());
    render(<BrewSheet workspaceId="w" batchId="b1" load={load} />);

    expect(
      await screen.findByRole('heading', { name: 'Citra Pale Ale · B-0012' }),
    ).toBeInTheDocument();
    expect(rowNames().slice(0, 9)).toEqual([
      '1 · Prepare equipment',
      '2 · Mash step 1: 66\u00a0°C',
      'Sparge',
      '3 · Boil',
      'Magnum',
      'Cascade',
      'Whirlfloc',
      '4 · Cool and transfer',
      '5 · Pitch yeast',
    ]);
    // Four empty rows; fermentation and packaging are not brew day.
    expect(rowNames()).toHaveLength(13);
    expect(screen.getByText('24.5\u00A0L · 72\u00A0°C', { normalizer: (v) => v })).toBeVisible();
    expect(screen.getByText('19\u00A0g · 60\u00a0min', { normalizer: (v) => v })).toBeVisible();
    expect(screen.getByText('US-05 · Packs: 1')).toBeInTheDocument();
    expect(screen.getByText('Pre-boil SG · target 1.045')).toBeInTheDocument();
    expect(screen.getByText('OG · target 1.052')).toBeInTheDocument();
    expect(screen.queryByText(/recipe volume/)).not.toBeInTheDocument();
  });

  it('shows hop extracts in milliliters', async () => {
    const data = sheetFixture();
    data.version.hops = [
      { id: 'h1', name: 'CO2', amount_kg: 0.012, form: 'co2_extract', usage: 'boil' },
      { id: 'h2', name: 'Iso', amount_kg: 0.004, form: 'isomerized_extract', usage: 'boil' },
      { id: 'h3', name: 'Magnum', amount_kg: 0.019, form: 'pellet', usage: 'boil' },
    ];
    render(<BrewSheet workspaceId="w" batchId="b1" load={vi.fn().mockResolvedValue(data)} />);

    expect(await screen.findByText('12\u00A0mL', { normalizer: (v) => v })).toBeVisible();
    expect(screen.getByText('4\u00A0mL', { normalizer: (v) => v })).toBeVisible();
    expect(screen.getByText('19\u00A0g', { normalizer: (v) => v })).toBeVisible();
  });

  it('lists the sparge additions and the water additions below their stage', async () => {
    const data = sheetFixture();
    data.version.miscs = [{ id: 'm1', name: 'Rice hulls', amount: 0.2, usage: 'sparge' }];
    data.version.water_additions = [
      { id: 'w1', agent: 'gypsum', stage: null, amount_kg: 0.00345 },
      { id: 'w2', agent: 'lactic_acid', stage: 'sparge', amount_kg: 0.002, concentration_pct: 88 },
      { id: 'w3', agent: 'new_salt', stage: 'boil', amount_kg: 0.001 },
    ];
    render(<BrewSheet workspaceId="w" batchId="b1" load={vi.fn().mockResolvedValue(data)} />);

    await screen.findByRole('table');
    expect(rowNames().slice(1, 8)).toEqual([
      '2 · Mash step 1: 66\u00a0°C',
      'Gypsum',
      'Sparge',
      'Lactic acid',
      'Rice hulls',
      '3 · Boil',
      'new salt',
    ]);
    expect(screen.getByText('3.45\u00A0g', { normalizer: (v) => v })).toBeVisible();
    expect(screen.getByText('2\u00A0g · 88\u00A0%', { normalizer: (v) => v })).toBeVisible();
  });

  it('keeps the mash and sparge additions of a recipe without a mash step', async () => {
    const data = sheetFixture();
    data.steps = data.steps.filter((step) => step.kind !== 'mash_step');
    data.version.water_additions = [
      { id: 'w1', agent: 'gypsum', stage: 'mash', amount_kg: 0.003 },
      { id: 'w2', agent: 'chalk', stage: 'sparge', amount_kg: 0.001 },
    ];
    render(<BrewSheet workspaceId="w" batchId="b1" load={vi.fn().mockResolvedValue(data)} />);

    await screen.findByRole('table');
    expect(rowNames().slice(0, 3)).toEqual(['1 · Prepare equipment', 'Gypsum', 'Chalk']);
  });

  it('prints with the browser', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    render(
      <BrewSheet workspaceId="w" batchId="b1" load={vi.fn().mockResolvedValue(sheetFixture())} />,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Print or save as PDF' }));

    expect(print).toHaveBeenCalledOnce();
  });

  it('says for which volume the amounts are', async () => {
    const data = sheetFixture();
    data.batch.target_volume_l = 40;
    render(<BrewSheet workspaceId="w" batchId="b1" load={vi.fn().mockResolvedValue(data)} />);

    expect(
      await screen.findByText(
        'Ingredient and water amounts and the pre-boil volume are for the recipe volume: 23 L.',
      ),
    ).toBeInTheDocument();
  });

  it('reads again after a failed read', async () => {
    const load = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(sheetFixture());
    render(<BrewSheet workspaceId="w" batchId="b1" load={load} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));

    expect(await screen.findByRole('table')).toBeInTheDocument();
  });

  it('shows the permission refusal', async () => {
    const load = vi.fn().mockRejectedValue(
      new ApiError(403, {
        type: '/errors/forbidden',
        title: 'Forbidden',
        status: 403,
        code: 'forbidden',
        request_id: 'r',
      }),
    );
    render(<BrewSheet workspaceId="w" batchId="b1" load={load} />);

    expect(await screen.findByText('You cannot view this batch')).toBeInTheDocument();
  });
});
