import { apiFetch } from '../../api/client';

export interface RecipeCalculationSummary {
  [key: string]: unknown;
  abv_pct?: number | null;
  color_srm?: number | null;
  engine_version?: string | null;
  est_cells_ml?: number | null;
  fg_sg?: number | null;
  honey_pct?: number | null;
  ibu?: number | null;
  og_sg?: number | null;
  schema_version?: number | null;
  source?: string | null;
}

export interface RecipeVersionCalculation {
  id: string;
  number: number;
  status: string;
  batch_volume_l: number;
  boil_time_min: number;
  efficiency_pct: number;
  calc_summary: RecipeCalculationSummary | null;
}

function isCalculationSummary(value: unknown): value is RecipeCalculationSummary {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function getRecipeVersionCalculation(
  workspaceId: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<RecipeVersionCalculation> {
  const result = await apiFetch<unknown>(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions/${encodeURIComponent(versionId)}`,
    { signal },
  );
  if (
    typeof result !== 'object' ||
    result === null ||
    !('id' in result) ||
    typeof result.id !== 'string' ||
    !('number' in result) ||
    typeof result.number !== 'number' ||
    !('status' in result) ||
    typeof result.status !== 'string' ||
    !('batch_volume_l' in result) ||
    typeof result.batch_volume_l !== 'number' ||
    !('boil_time_min' in result) ||
    typeof result.boil_time_min !== 'number' ||
    !('efficiency_pct' in result) ||
    typeof result.efficiency_pct !== 'number' ||
    !('calc_summary' in result) ||
    !(result.calc_summary === null || isCalculationSummary(result.calc_summary))
  ) {
    throw new Error('Invalid recipe version response');
  }
  return {
    id: result.id,
    number: result.number,
    status: result.status,
    batch_volume_l: result.batch_volume_l,
    boil_time_min: result.boil_time_min,
    efficiency_pct: result.efficiency_pct,
    calc_summary: result.calc_summary,
  };
}
