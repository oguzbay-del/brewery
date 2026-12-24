import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { Button } from '../../kit';
import { E12Screen, type E12Result, type E12ScreenProps, type E12ScreenState } from './E12Screen';
import { listWaterProfiles, type WaterProfile } from './api';
import {
  calculateWaterVersion,
  getWaterVersion,
  saveWaterDraft,
  type IonProfile,
  type RecipeWaterProfile,
  type WaterAdditionLine,
  type WaterSnapshot,
  type WaterSource,
  type WaterVersion,
} from './recipeApi';
import { e12Locale, e12Text, type E12Text } from './text';
import { WaterMatch } from './WaterMatch';

/** Screen salt id and the recipe water addition agent. */
const SALT_AGENTS = {
  gypsum: 'gypsum',
  calcium_chloride: 'calcium_chloride',
  epsom: 'epsom_salt',
  table_salt: 'table_salt',
  baking_soda: 'baking_soda',
  chalk: 'chalk',
  magnesium_chloride: 'magnesium_chloride',
  pickling_lime: 'slaked_lime',
} as const;
type SaltId = keyof typeof SALT_AGENTS;
const SALT_IDS = Object.keys(SALT_AGENTS) as SaltId[];

/** Screen acid id and the recipe water addition agent (a liquid acid, stored by mass). */
const ACID_AGENTS = { lactic: 'lactic_acid', phosphoric: 'phosphoric_acid' } as const;
type AcidId = keyof typeof ACID_AGENTS;
const ACID_IDS = Object.keys(ACID_AGENTS) as AcidId[];

const ION_KEYS = [
  'calcium_ppm',
  'magnesium_ppm',
  'sodium_ppm',
  'sulfate_ppm',
  'chloride_ppm',
  'bicarbonate_ppm',
] as const satisfies readonly (keyof IonProfile)[];

/** Mash additions that this screen edits. The screen keeps all other lines as they are. */
const EDITED_AGENTS = new Set<string>([
  ...Object.values(SALT_AGENTS),
  ...Object.values(ACID_AGENTS),
]);

export interface E12RecipeRouteProps {
  workspaceId: string;
  versionId: string;
  canWrite: boolean;
}

interface AcidDose {
  mass: number | null;
  concentration: number | null;
}

interface Form {
  profileId: string | null;
  salts: Record<string, number | null>;
  acids: Record<string, AcidDose>;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; version: WaterVersion; etag: string; profiles: WaterProfile[] }
  | { kind: 'failed'; status: number | null };

function statusOf(error: unknown): number | null {
  return error instanceof ApiError ? error.status : null;
}

function isEdited(line: WaterAdditionLine): boolean {
  return (line.stage ?? 'mash') === 'mash' && EDITED_AGENTS.has(line.agent);
}

/** The form of the stored lines. The amounts are kg on the server and g on the screen. */
export function formOf(version: WaterVersion): Form {
  const salts: Record<string, number | null> = {};
  const acids: Record<string, AcidDose> = {};
  for (const line of version.water_additions.filter(isEdited)) {
    const grams = line.amount_kg * 1000;
    const salt = SALT_IDS.find((id) => SALT_AGENTS[id] === line.agent);
    if (salt) salts[salt] = (salts[salt] ?? 0) + grams;
    const acid = ACID_IDS.find((id) => ACID_AGENTS[id] === line.agent);
    if (acid) {
      acids[acid] = {
        mass: (acids[acid]?.mass ?? 0) + grams,
        concentration: line.concentration_pct ?? acids[acid]?.concentration ?? null,
      };
    }
  }
  return {
    profileId: version.water_snapshot?.source?.water_profile_id ?? null,
    salts,
    acids,
  };
}

function sourceOf(profile: WaterProfile): WaterSource {
  return {
    water_profile_id: profile.id,
    name: profile.name ?? null,
    calcium_mg_l: profile.calcium_mg_l ?? null,
    magnesium_mg_l: profile.magnesium_mg_l ?? null,
    sodium_mg_l: profile.sodium_mg_l ?? null,
    sulfate_mg_l: profile.sulfate_mg_l ?? null,
    chloride_mg_l: profile.chloride_mg_l ?? null,
    bicarbonate_mg_l: profile.bicarbonate_mg_l ?? null,
    ph: profile.ph ?? null,
  };
}

/**
 * The patch of the save: the snapshot with the selected source water, and the water addition
 * lines. Lines that the screen does not edit (other stages, acid malt) stay as they are.
 */
export function waterPatch(
  version: WaterVersion,
  form: Form,
  profiles: readonly WaterProfile[],
): { water_snapshot: WaterSnapshot; water_additions: WaterAdditionLine[] } {
  const snapshot: WaterSnapshot = { ...(version.water_snapshot ?? {}) };
  const profile = profiles.find((item) => item.id === form.profileId);
  if (profile) snapshot.source = sourceOf(profile);
  const lines: WaterAdditionLine[] = version.water_additions.filter((line) => !isEdited(line));
  for (const id of SALT_IDS) {
    const grams = form.salts[id] ?? null;
    if (grams === null || grams <= 0) continue;
    lines.push({ agent: SALT_AGENTS[id], stage: 'mash', amount_kg: grams / 1000 });
  }
  for (const id of ACID_IDS) {
    const dose = form.acids[id];
    if (!dose || dose.mass === null || dose.mass <= 0 || dose.concentration === null) continue;
    lines.push({
      agent: ACID_AGENTS[id],
      stage: 'mash',
      amount_kg: dose.mass / 1000,
      concentration_pct: dose.concentration,
    });
  }
  return { water_snapshot: snapshot, water_additions: lines };
}

function format(value: number): string {
  return new Intl.NumberFormat(e12Locale(), { maximumFractionDigits: 2 }).format(value);
}

/** The result cards of the server water profile. */
export function profileResults(profile: RecipeWaterProfile, text: E12Text): E12Result[] {
  const rows: { id: string; label: string; value?: number | null; unit?: string }[] = [
    { id: 'estimated-ph', label: text.estimatedPh, value: profile.mash_ph?.estimated_ph },
    { id: 'adjusted-ph', label: text.adjustedPh, value: profile.mash_ph?.adjusted_ph },
    { id: 'target-ph', label: text.targetPh, value: profile.inputs?.target_ph },
    { id: 'grist-ph', label: text.gristPh, value: profile.mash_ph?.grist_ph },
    { id: 'water-ph', label: text.waterPh, value: profile.water_ph },
    {
      id: 'ra',
      label: text.residualAlkalinity,
      value: profile.mash_stats?.residual_alkalinity_ppm,
      unit: text.ppm,
    },
    {
      id: 'so4-cl',
      label: text.sulfateChlorideRatio,
      value: profile.mash_stats?.sulfate_chloride_ratio,
    },
    {
      id: 'alkalinity',
      label: text.alkalinity,
      value: profile.mash_stats?.alkalinity_ppm,
      unit: text.ppm,
    },
    {
      id: 'hardness',
      label: text.hardness,
      value: profile.mash_stats?.hardness_ppm,
      unit: text.ppm,
    },
    ...ION_KEYS.map((key) => ({
      id: `mash-${key}`,
      label: text.ion[key],
      value: profile.mash?.[key],
      unit: text.ppm,
    })),
    {
      id: 'thickness',
      label: text.mashThickness,
      value: profile.inputs?.mash_thickness_l_per_kg,
      unit: text.lPerKgUnit,
    },
  ];
  return rows.flatMap((row) =>
    typeof row.value === 'number'
      ? [{ id: row.id, label: row.label, value: format(row.value), unit: row.unit }]
      : [],
  );
}

function warningText(codes: readonly string[], text: E12Text): string {
  return codes
    .map((code) => (code === 'chalk_solubility' ? text.warningChalk : text.warningBwModel))
    .join(' ');
}

/**
 * E12 in the recipe: the source water and the mash salts and acids of one recipe version. The
 * save writes the draft through the recipe update; the server calculates the water profile and
 * the mash pH (`water_profile` of the calculation summary).
 */
export function E12RecipeRoute({ workspaceId, versionId, canWrite }: E12RecipeRouteProps) {
  const text = e12Text();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [form, setForm] = useState<Form>({ profileId: null, salts: {}, acids: {} });
  const [profile, setProfile] = useState<RecipeWaterProfile | null>(null);
  const [failure, setFailure] = useState<'save' | 'conflict' | 'calc' | 'forbidden' | null>(null);
  const [busy, setBusy] = useState(false);
  const requestId = useRef(0);

  const calculate = useCallback(
    (signal?: AbortSignal) =>
      calculateWaterVersion(workspaceId, versionId, signal).then((summary) => {
        setProfile(summary.water_profile ?? null);
      }),
    [workspaceId, versionId],
  );

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([
      getWaterVersion(workspaceId, versionId, controller.signal),
      listWaterProfiles(workspaceId, controller.signal),
    ])
      .then(([loaded, page]) => {
        const profiles = page.items.filter((item) => !item.deleted_at);
        setLoad({ kind: 'ready', version: loaded.version, etag: loaded.etag, profiles });
        setForm(formOf(loaded.version));
        if (loaded.version.water_snapshot?.source) {
          calculate(controller.signal).catch((error: unknown) => {
            if (controller.signal.aborted) return;
            setFailure(statusOf(error) === 403 ? 'forbidden' : 'calc');
          });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'failed', status: statusOf(error) });
      });
    return () => {
      controller.abort();
      requestId.current += 1;
    };
  }, [workspaceId, versionId, attempt, calculate]);

  const retry = useCallback(() => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const ready = load.kind === 'ready' ? load : null;
  const readOnly = !canWrite || (ready !== null && ready.version.status !== 'draft');

  const onSave = useCallback(() => {
    if (!ready || readOnly) return;
    const id = ++requestId.current;
    setBusy(true);
    setFailure(null);
    saveWaterDraft(
      workspaceId,
      versionId,
      waterPatch(ready.version, form, ready.profiles),
      ready.etag,
    )
      .then((saved) => {
        if (requestId.current !== id) return undefined;
        setLoad({ ...ready, version: saved.version, etag: saved.etag });
        setForm(formOf(saved.version));
        return calculate().catch((error: unknown) => {
          if (requestId.current !== id) return;
          setFailure(statusOf(error) === 403 ? 'forbidden' : 'calc');
        });
      })
      .catch((error: unknown) => {
        if (requestId.current !== id) return;
        const status = statusOf(error);
        setFailure(status === 412 ? 'conflict' : status === 403 ? 'forbidden' : 'save');
      })
      .finally(() => {
        if (requestId.current === id) setBusy(false);
      });
  }, [ready, readOnly, workspaceId, versionId, form, calculate]);

  const state = useMemo<E12ScreenState | undefined>(() => {
    if (load.kind === 'loading') return { kind: 'loading', title: text.loading };
    if (load.kind === 'failed') {
      if (load.status === 403) return { kind: 'forbidden', title: text.forbiddenTitle };
      return {
        kind: 'error',
        title: text.versionErrorTitle,
        action: (
          <Button variant="secondary" onPress={retry}>
            {text.retry}
          </Button>
        ),
      };
    }
    return undefined;
  }, [load, text, retry]);

  const notice = useMemo<E12ScreenProps['notice']>(() => {
    if (ready && ready.version.status !== 'draft') {
      return { tone: 'info', title: text.readOnlyTitle };
    }
    if (ready && !ready.version.water_snapshot?.source) {
      return { tone: 'info', title: text.noSourceTitle };
    }
    return undefined;
  }, [ready, text]);

  const phNote = useMemo<E12ScreenProps['phNote']>(() => {
    if (failure === 'conflict') return { tone: 'error', title: text.conflictTitle };
    if (failure === 'save') return { tone: 'error', title: text.saveErrorTitle };
    if (failure === 'forbidden') return { tone: 'error', title: text.calcForbiddenTitle };
    if (failure === 'calc') return { tone: 'error', title: text.calcErrorTitle };
    const warnings = profile?.warnings ?? [];
    const ignored = profile?.inputs?.ignored ?? [];
    if (warnings.length === 0 && ignored.length === 0) return undefined;
    const title = [warningText(warnings, text), ignored.length > 0 ? text.ignoredTitle : '']
      .filter((part) => part !== '')
      .join(' ');
    return { tone: 'warning', title };
  }, [failure, profile, text]);

  const profiles = ready?.profiles ?? [];
  const results = profile ? profileResults(profile, text) : [];

  return (
    <E12Screen
      title={text.title}
      description={text.recipeDescription}
      state={state}
      notice={notice}
      readOnly={readOnly}
      profileLabel={text.profile}
      profileOptions={profiles.map((item) => ({ label: item.name ?? item.id, value: item.id }))}
      profileId={form.profileId}
      onProfileChange={(profileId) => setForm((current) => ({ ...current, profileId }))}
      saltsLegend={text.salts}
      salts={SALT_IDS.map((id) => ({
        id,
        label: text.salt[id],
        unit: text.gramsUnit,
        value: form.salts[id] ?? null,
      }))}
      onSaltChange={(id, value) =>
        setForm((current) => ({ ...current, salts: { ...current.salts, [id]: value } }))
      }
      acidLegend={text.acids}
      acids={ACID_IDS.map((id) => ({
        id,
        volumeLabel: `${text.acid[id]}, ${text.mass}`,
        volumeUnit: text.gramsUnit,
        volume: form.acids[id]?.mass ?? null,
        concentrationLabel: `${text.acid[id]}, ${text.concentration}`,
        concentrationUnit: text.percentUnit,
        concentration: form.acids[id]?.concentration ?? null,
      }))}
      onAcidVolumeChange={(id, value) =>
        setForm((current) => ({
          ...current,
          acids: {
            ...current.acids,
            [id]: { mass: value, concentration: current.acids[id]?.concentration ?? null },
          },
        }))
      }
      onAcidConcentrationChange={(id, value) =>
        setForm((current) => ({
          ...current,
          acids: {
            ...current.acids,
            [id]: { mass: current.acids[id]?.mass ?? null, concentration: value },
          },
        }))
      }
      calculateLabel={text.save}
      onCalculate={onSave}
      match={
        ready && !readOnly ? (
          <WaterMatch
            workspaceId={workspaceId}
            profiles={profiles}
            sourceId={form.profileId}
            salts={form.salts}
            onApply={(salts) => {
              setForm((current) => ({ ...current, salts }));
              // The shown figures belong to the stored salts, not to the new ones.
              setProfile(null);
            }}
          />
        ) : undefined
      }
      isCalculating={busy}
      resultsLegend={text.results}
      matchLabel={text.matchLabel}
      matchProfileName={profile ? (ready?.version.water_snapshot?.source?.name ?? null) : null}
      results={results}
      phNote={phNote}
    />
  );
}
