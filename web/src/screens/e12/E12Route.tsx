import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError } from '../../api/errors';
import { E12Screen, type E12Result, type E12ScreenProps, type E12ScreenState } from './E12Screen';
import {
  calculateWater,
  listWaterProfiles,
  type WaterCalculateRequest,
  type WaterCalculateResponse,
  type WaterProfile,
} from './api';
import { e12Text, type E12Text } from './text';

const SALT_IDS = [
  'gypsum',
  'calcium_chloride',
  'epsom',
  'table_salt',
  'baking_soda',
  'chalk',
  'magnesium_chloride',
] as const;

/**
 * Mash and volume inputs come from the recipe or the caller. The screen has no fields for them
 * and the client does not compute them.
 */
export interface E12RouteContext {
  kind: string;
  waterL: number;
  volumes?: Record<string, number | boolean>;
  mashPh?: {
    grains: { amount_kg: number; color_srm: number; kind: string }[];
    mash_thickness_l_per_kg: number;
    target_ph: number;
  };
  /** Acid strength in percent by acid id (for example `lactic`). Only listed acids get a field. */
  acidStrengths?: Record<string, number>;
}

export interface E12RouteProps {
  workspaceId: string;
  context: E12RouteContext;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; profiles: WaterProfile[] }
  | { kind: 'failed'; status: number | null };

function statusOf(error: unknown): number | null {
  return error instanceof ApiError ? error.status : null;
}

function loadState(load: Load, text: E12Text, retry: () => void): E12ScreenState | undefined {
  const action = (
    <button type="button" onClick={retry}>
      {text.retry}
    </button>
  );
  if (load.kind === 'loading') return { kind: 'loading', title: text.loading };
  if (load.kind === 'failed') {
    return load.status === 403
      ? { kind: 'forbidden', title: text.forbiddenTitle }
      : { kind: 'error', title: text.errorTitle, action };
  }
  if (load.profiles.length === 0) {
    return { kind: 'empty', title: text.emptyTitle, description: text.emptyBody };
  }
  return undefined;
}

function format(value: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(value);
}

function mapResults(data: WaterCalculateResponse, text: E12Text): E12Result[] {
  const rows: { id: string; label: string; value?: number | null; unit?: string }[] = [
    { id: 'water-ph', label: text.waterPh, value: data.water_ph },
    { id: 'estimated-ph', label: text.estimatedPh, value: data.mash_ph?.estimated_ph },
    { id: 'adjusted-ph', label: text.adjustedPh, value: data.mash_ph?.adjusted_ph },
    { id: 'grist-ph', label: text.gristPh, value: data.mash_ph?.grist_ph },
    {
      id: 'alkalinity',
      label: text.alkalinity,
      value: data.mash_stats?.alkalinity_ppm,
      unit: text.ppm,
    },
    { id: 'hardness', label: text.hardness, value: data.mash_stats?.hardness_ppm, unit: text.ppm },
    {
      id: 'ra',
      label: text.residualAlkalinity,
      value: data.mash_stats?.residual_alkalinity_ppm,
      unit: text.ppm,
    },
    {
      id: 'so4-cl',
      label: text.sulfateChlorideRatio,
      value: data.mash_stats?.sulfate_chloride_ratio,
    },
  ];
  return rows.flatMap((row) =>
    typeof row.value === 'number'
      ? [{ id: row.id, label: row.label, value: format(row.value), unit: row.unit }]
      : [],
  );
}

function buildRequest(
  profile: WaterProfile,
  context: E12RouteContext,
  salts: Record<string, number | null>,
  acids: Record<string, number | null>,
): WaterCalculateRequest {
  const request: WaterCalculateRequest = {
    kind: context.kind,
    waters: [
      {
        amount_l: context.waterL,
        ph: profile.ph,
        ions: {
          calcium_ppm: profile.calcium_mg_l,
          magnesium_ppm: profile.magnesium_mg_l,
          sodium_ppm: profile.sodium_mg_l,
          sulfate_ppm: profile.sulfate_mg_l,
          chloride_ppm: profile.chloride_mg_l,
          bicarbonate_ppm: profile.bicarbonate_mg_l,
        },
      },
    ],
    salts: Object.entries(salts)
      .filter(([, amount]) => amount !== null && amount > 0)
      .map(([salt, amount]) => ({ salt, amount_g: amount as number, usage: 'mash' as const })),
    volumes: context.volumes,
  };
  if (context.mashPh) {
    request.mash_ph = {
      ...context.mashPh,
      acids: Object.entries(acids)
        .filter(([, volume]) => volume !== null && volume > 0)
        .map(([acid, volume]) => ({
          acid,
          volume_ml: volume as number,
          concentration_pct: context.acidStrengths?.[acid] as number,
        })),
    };
  }
  return request;
}

export function E12Route({ workspaceId, context }: E12RouteProps) {
  const text = e12Text();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [profileId, setProfileId] = useState<string | null>(null);
  const [salts, setSalts] = useState<Record<string, number | null>>({});
  const [acids, setAcids] = useState<Record<string, number | null>>({});
  const [results, setResults] = useState<E12Result[]>([]);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [calcFailure, setCalcFailure] = useState<number | null | undefined>(undefined);
  const [isCalculating, setIsCalculating] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    listWaterProfiles(workspaceId, controller.signal)
      .then((page) => {
        const profiles = page.items.filter((item) => !item.deleted_at);
        setLoad({ kind: 'ready', profiles });
        setProfileId((current) => current ?? profiles[0]?.id ?? null);
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'failed', status: statusOf(error) });
      });
    return () => controller.abort();
  }, [workspaceId, attempt]);

  const retry = useCallback(() => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const profiles = useMemo(() => (load.kind === 'ready' ? load.profiles : []), [load]);
  const acidIds = Object.keys(context.acidStrengths ?? {});

  const onCalculate = useCallback(() => {
    const profile = profiles.find((item) => item.id === profileId);
    if (!profile) return;
    setIsCalculating(true);
    setCalcFailure(undefined);
    calculateWater(workspaceId, buildRequest(profile, context, salts, acids))
      .then((data) => {
        setResults(mapResults(data, text));
        setWarnings(data.warnings ?? []);
      })
      .catch((error: unknown) => {
        setResults([]);
        setWarnings([]);
        setCalcFailure(statusOf(error));
      })
      .finally(() => setIsCalculating(false));
  }, [profiles, profileId, workspaceId, context, salts, acids, text]);

  const phNote = useMemo<E12ScreenProps['phNote']>(() => {
    if (calcFailure !== undefined) {
      return {
        tone: 'error',
        title: calcFailure === 403 ? text.calcForbiddenTitle : text.calcErrorTitle,
      };
    }
    if (warnings.length === 0) return undefined;
    return {
      tone: 'warning',
      title: warnings
        .map((code) => (code === 'chalk_solubility' ? text.warningChalk : text.warningBwModel))
        .join(' '),
    };
  }, [calcFailure, warnings, text]);

  return (
    <E12Screen
      title={text.title}
      description={text.description}
      state={loadState(load, text, retry)}
      profileLabel={text.profile}
      profileOptions={profiles.map((item) => ({ label: item.name ?? item.id, value: item.id }))}
      profileId={profileId}
      onProfileChange={setProfileId}
      saltsLegend={text.salts}
      salts={SALT_IDS.map((id) => ({
        id,
        label: text.salt[id],
        unit: text.gramsUnit,
        value: salts[id] ?? null,
      }))}
      onSaltChange={(id, value) => setSalts((current) => ({ ...current, [id]: value }))}
      acidLegend={text.acids}
      acids={acidIds.map((id) => ({
        id,
        label: text.acid[id as keyof E12Text['acid']] ?? id,
        unit: text.mlUnit,
        value: acids[id] ?? null,
      }))}
      onAcidChange={(id, value) => setAcids((current) => ({ ...current, [id]: value }))}
      calculateLabel={text.calculate}
      onCalculate={onCalculate}
      isCalculating={isCalculating}
      resultsLegend={text.results}
      results={results}
      phNote={phNote}
    />
  );
}
