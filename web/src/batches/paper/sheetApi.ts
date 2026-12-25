import { apiFetch } from '../../api/client';
import { getBatch, getBatchSummary, type Batch, type BatchSummaryData } from '../api';
import { listPaperSteps, type PaperStep } from './api';

interface AdditionLine {
  id?: string;
  name?: string | null;
  usage?: string | null;
  time_min?: number | null;
}

/** `amount_kg` is in liters for the extract forms (`co2_extract`, `isomerized_extract`). */
export type SheetHop = AdditionLine & {
  amount_kg: number;
  form?: string | null;
  whirlpool_temp_c?: number | null;
};
export type SheetMisc = AdditionLine & { amount: number; is_liquid?: boolean | null };
export interface SheetWaterAddition {
  id?: string | null;
  agent: string;
  /** `mash` (default), `sparge`, `boil`. */
  stage?: string | null;
  amount_kg: number;
  concentration_pct?: number | null;
}
export type SheetYeast = AdditionLine & { packs?: number | null };

/** The fields of `recipe_version_get` that the sheet shows. The server calculates the figures. */
export interface SheetVersion {
  id: string;
  number: number;
  batch_volume_l?: number | null;
  boil_volume_l?: number | null;
  boil_time_min?: number | null;
  equipment_snapshot?: { name?: string | null } | null;
  mash_snapshot?: { steps?: { time_min?: number | null }[] } | null;
  water_snapshot?: { target_ph?: number | null } | null;
  calc_summary?: {
    pre_boil_sg?: number | null;
    water?: {
      mash_water_l?: number | null;
      sparge_l?: number | null;
      strike_c?: number | null;
      preboil_l?: number | null;
    } | null;
  } | null;
  hops?: SheetHop[];
  miscs?: SheetMisc[];
  yeasts?: SheetYeast[];
  water_additions?: SheetWaterAddition[];
}

export interface SheetData {
  batch: Batch;
  steps: PaperStep[];
  summary: BatchSummaryData;
  version: SheetVersion;
}

/** `batch_get`, `batchstep_list`, `batch_summary` and `recipe_version_get` for one sheet. */
export async function loadSheet(
  workspaceId: string,
  batchId: string,
  signal?: AbortSignal,
): Promise<SheetData> {
  const [batch, page, summary] = await Promise.all([
    getBatch(workspaceId, batchId, signal),
    listPaperSteps(workspaceId, batchId, signal),
    getBatchSummary(workspaceId, batchId, signal),
  ]);
  const version = await apiFetch<SheetVersion>(
    `/v1/workspaces/${encodeURIComponent(workspaceId)}/recipe-versions/${encodeURIComponent(batch.recipe_version_id)}`,
    { signal },
  );
  return { batch, steps: page.items, summary, version };
}
