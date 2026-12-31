import type { NewRecipe, Recipe, VersionInput } from '../draft/api';
import { getRecipeVersion } from '../editor/api';

const VERSION_KEYS = [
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
  'mash_snapshot',
  'fermentation_snapshot',
  'water_snapshot',
  'options',
] as const satisfies readonly (keyof VersionInput)[];

const LINE_KEYS = [
  'fermentables',
  'hops',
  'yeasts',
  'miscs',
  'water_additions',
] as const satisfies readonly (keyof VersionInput)[];

/** The content of a version for a new recipe: no `null` values and no line identifiers. */
export function copiedVersion(version: object): VersionInput {
  const source = version as Record<string, unknown>;
  const input: Record<string, unknown> = {};
  for (const key of VERSION_KEYS) {
    if (source[key] !== undefined && source[key] !== null) input[key] = source[key];
  }
  for (const key of LINE_KEYS) {
    const lines = source[key];
    if (!Array.isArray(lines)) continue;
    input[key] = lines.map((line: Record<string, unknown>) =>
      Object.fromEntries(Object.entries(line).filter(([name]) => name !== 'id')),
    );
  }
  return input as VersionInput;
}

/** The body of the copy: the open draft of the source, else its published version. */
export async function copyBody(
  workspaceId: string,
  source: Recipe,
  name: string,
): Promise<NewRecipe> {
  const versionId = source.draft_version_id ?? source.approved_version_id;
  const version = versionId ? await getRecipeVersion(workspaceId, versionId) : null;
  return {
    name: name.slice(0, 200),
    folder_id: source.folder_id ?? null,
    notes: source.notes ?? null,
    tag_ids: source.tag_ids,
    ...(version && { version: copiedVersion(version) }),
  };
}
