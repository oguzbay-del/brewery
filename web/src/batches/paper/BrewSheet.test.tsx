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
      '2 · Mash step 1: 66 °C',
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
    expect(screen.getByText('19\u00A0g · 60 min', { normalizer: (v) => v })).toBeVisible();
    expect(screen.getByText('US-05 · Packs: 1')).toBeInTheDocument();
    expect(screen.getByText('Pre-boil SG · target 1.045')).toBeInTheDocument();
    expect(screen.getByText('OG · target 1.052')).toBeInTheDocument();
    expect(screen.queryByText(/recipe volume/)).not.toBeInTheDocument();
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
      await screen.findByText('Ingredient amounts are for the recipe volume: 23 L.'),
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
