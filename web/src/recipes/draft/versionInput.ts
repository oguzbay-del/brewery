import type { VersionInput } from './api';

const VERSION_INPUT_KEYS = [
  'kind',
  'style_id',
  'equipment_id',
  'batch_volume_l',
  'boil_volume_l',
  'boil_time_min',
  'efficiency_pct',
  'target_og_sg',
  'target_fg_sg',
  'target_ibu',
  'target_srm',
  'target_abv_pct',
  'target_co2_vols',
  'change_note',
  'fermentables',
  'hops',
  'yeasts',
  'miscs',
  'water_additions',
  'mash_snapshot',
  'fermentation_snapshot',
] as const satisfies readonly (keyof VersionInput)[];

/** The editable part of a version, as `recipe_version_update` takes it. */
export function versionInputOf(version: object): VersionInput {
  const source = version as Record<string, unknown>;
  const input: Record<string, unknown> = {};
  for (const key of VERSION_INPUT_KEYS) {
    if (source[key] !== undefined) input[key] = source[key];
  }
  return input as VersionInput;
}
