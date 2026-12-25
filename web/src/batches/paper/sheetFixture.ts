import type { SheetData } from './sheetApi';

/** A sheet answer of the server for tests. */
export function sheetFixture(): SheetData {
  const step = (position: number, kind: string, name: string) => ({
    id: `step-${position}`,
    batch_id: 'b1',
    position,
    kind,
    name,
    status: 'pending',
    version: 1,
  });
  return {
    batch: {
      id: 'b1',
      code: 'B-0012',
      name: 'Citra Pale Ale',
      recipe_id: 'r1',
      recipe_version_id: 'v1',
      recipe_version_number: 3,
      stage: 'planned',
      planned_date: '2026-10-31',
      target_volume_l: 23,
      created_at: '2026-10-30T08:00:00Z',
      updated_at: '2026-10-30T08:00:00Z',
      version: 1,
    },
    steps: [
      step(0, 'prepare', 'Prepare equipment'),
      step(1, 'mash_step', 'Mash step 1: 66 C'),
      step(2, 'boil', 'Boil'),
      step(3, 'cool', 'Cool and transfer'),
      step(4, 'pitch', 'Pitch yeast'),
      step(5, 'ferment', 'Fermentation'),
      step(6, 'package', 'Package'),
    ],
    summary: { plan: { og_sg: 1.052, ibu: 38.2 } },
    version: {
      id: 'v1',
      number: 3,
      batch_volume_l: 23,
      boil_time_min: 60,
      equipment_snapshot: { name: '30 L all-in-one' },
      mash_snapshot: { steps: [{ time_min: 60 }] },
      water_snapshot: { target_ph: 5.4 },
      calc_summary: {
        pre_boil_sg: 1.045,
        water: { mash_water_l: 24.5, strike_c: 72, sparge_l: 19, preboil_l: 29 },
      },
      hops: [
        { id: 'h2', name: 'Cascade', amount_kg: 0.03, usage: 'boil', time_min: 10 },
        { id: 'h1', name: 'Magnum', amount_kg: 0.019, usage: 'boil', time_min: 60 },
        { id: 'h3', name: 'Citra', amount_kg: 0.05, usage: 'dry_hop' },
      ],
      miscs: [{ id: 'm1', name: 'Whirlfloc', amount: 0.001, usage: 'boil', time_min: 10 }],
      yeasts: [{ id: 'y1', name: 'US-05', packs: 1 }],
    },
  };
}
