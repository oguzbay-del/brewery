import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  apiFetch,
}));

import type { WaterProfile } from './api';
import { e12Text } from './text';
import { WaterMatch } from './WaterMatch';

const text = e12Text();
const ions = {
  calcium_mg_l: 50,
  magnesium_mg_l: 10,
  sodium_mg_l: 15,
  sulfate_mg_l: 40,
  chloride_mg_l: 30,
  bicarbonate_mg_l: 150,
};
const tap = { id: 'p1', name: 'Tap', kind: 'source', ph: 7.5, ...ions } as WaterProfile;
const pale = { id: 'p2', name: 'Pale', kind: 'target', ...ions, calcium_mg_l: 100 } as WaterProfile;

const answer = {
  mash: [
    { salt: 'gypsum', amount_g: 3.5 },
    { salt: 'pickling_lime', amount_g: 1 },
  ],
  sparge: [{ salt: 'calcium_chloride', amount_g: 2.25 }],
  best_fit: { calcium_ppm: 101, sulfate_ppm: 140 },
};

beforeEach(() => apiFetch.mockResolvedValue(answer));
afterEach(() => {
  cleanup();
  apiFetch.mockReset();
});

function setup(source: WaterProfile = tap, salts: Record<string, number | null> = {}) {
  const onApply = vi.fn();
  const view = (next: Record<string, number | null>) => (
    <WaterMatch
      workspaceId="w1"
      profiles={[source, pale]}
      sourceId={source.id}
      salts={next}
      onApply={onApply}
    />
  );
  const rendered = render(view(salts));
  return { onApply, rerender: (next: Record<string, number>) => rendered.rerender(view(next)) };
}

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const find = () => fireEvent.click(screen.getByRole('button', { name: text.matchAction }));

describe('WaterMatch', () => {
  it('keeps the result when a salt field rounds the amount, not when the user changes it', async () => {
    apiFetch.mockResolvedValue({ ...answer, mash: [{ salt: 'gypsum', amount_g: 3.45678 }] });
    const { onApply, rerender } = setup();
    type(text.matchMashWater, '15');
    find();
    await waitFor(() => expect(onApply).toHaveBeenCalledWith({ gypsum: 3.45678 }));
    rerender({ gypsum: 3.457 });
    expect(screen.getByText(text.matchApplied)).toBeTruthy();
    rerender({ gypsum: 3.46 });
    expect(screen.queryByText(text.matchApplied)).toBeNull();
  });

  it('sends the iPad inputs, applies the mash salts and shows the server results', async () => {
    const { onApply, rerender } = setup();
    type(text.matchMashWater, '15,5');
    type(text.matchSparge, '10');
    find();
    await waitFor(() => expect(onApply).toHaveBeenCalledWith({ gypsum: 3.5, pickling_lime: 1 }));
    rerender({ gypsum: 3.5, pickling_lime: 1 });
    expect(screen.getByText(text.matchApplied)).toBeTruthy();
    expect(screen.getByText(text.bestFit)).toBeTruthy();
    expect(screen.getByText(text.spargeSalts)).toBeTruthy();
    expect(screen.getByText(text.salt.calcium_chloride)).toBeTruthy();
    expect(apiFetch.mock.calls[0]).toEqual([
      '/v1/workspaces/w1/tools/profile-match',
      {
        method: 'POST',
        body: {
          kind: 'all_grain',
          waters: [
            {
              amount_l: 15.5,
              ph: 7.5,
              ions: {
                calcium_ppm: 50,
                magnesium_ppm: 10,
                sodium_ppm: 15,
                sulfate_ppm: 40,
                chloride_ppm: 30,
                bicarbonate_ppm: 150,
              },
            },
          ],
          target: expect.objectContaining({ calcium_ppm: 100 }) as unknown,
          volumes: { mash_water_l: 15.5, sparge_l: 10 },
          excluded: ['chalk'],
          combine_salts: false,
        },
      },
    ]);
    // A changed salt field ends the match: the figures are not for these salts.
    rerender({ gypsum: 4 });
    expect(screen.queryByText(text.bestFit)).toBeNull();
  });

  it('sends nothing without the mash water or without all ions of the source', () => {
    setup();
    find();
    expect(screen.getByText(text.matchInvalid)).toBeTruthy();
    cleanup();
    setup({ ...tap, sodium_mg_l: null } as unknown as WaterProfile);
    type(text.matchMashWater, '15');
    find();
    expect(screen.getByText(text.matchNoIons)).toBeTruthy();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it.each([
    [new ApiError(403, null), text.matchDenied],
    [
      new ApiError(422, {
        code: 'validation_failed',
        errors: [{ field: '/waters/0/ph', code: 'out_of_range' }],
      } as never),
      `${text.matchRefused} ${text.matchSourcePh}`,
    ],
    [new ApiError(503, null), text.matchFailed],
  ])('shows the failure %s', async (error, message) => {
    apiFetch.mockRejectedValue(error);
    const { onApply } = setup();
    type(text.matchMashWater, '15');
    find();
    expect(await screen.findByText(message)).toBeTruthy();
    expect(onApply).not.toHaveBeenCalled();
  });

  it('refuses an answer with an unknown salt', async () => {
    apiFetch.mockResolvedValue({ mash: [{ salt: 'unobtainium', amount_g: 1 }], sparge: [] });
    const { onApply } = setup();
    type(text.matchMashWater, '15');
    find();
    expect(await screen.findByText(text.matchFailed)).toBeTruthy();
    expect(onApply).not.toHaveBeenCalled();
  });
});
