import type { Locale } from '../../i18n/catalog';
import { batchStepName } from '../stepNames';
import type { SheetData, SheetHop, SheetMisc, SheetVersion, SheetWaterAddition } from './sheetApi';

/** One line of the sheet. A sub row (no number) is an addition of the step above it. */
export interface SheetRow {
  key: string;
  number: number | null;
  name: string;
  plan: string;
}

export interface SheetMeasure {
  key: 'mash_ph' | 'pre_boil_volume' | 'pre_boil_sg' | 'measured_og' | 'fermentor_volume';
  target: string | null;
}

type Translate = (key: string, params?: Record<string, string | number>) => string;

/** These stages come after brew day; the paper transfer keeps their numbers. */
const AFTER_BREW_DAY = ['ferment', 'package'];
const BOIL_USAGES = ['first_wort', 'boil', 'whirlpool'];
/** The server keeps the amount of these hop forms in liters. */
const HOP_EXTRACTS = ['co2_extract', 'isomerized_extract'];
/** Text of a water addition agent. An agent that is not here shows its server name. */
export const WATER_AGENTS: Record<string, string> = {
  gypsum: 'ui.e12.salt.gypsum',
  calcium_chloride: 'ui.e12.salt.calcium_chloride',
  epsom_salt: 'ui.e12.salt.epsom',
  table_salt: 'ui.e12.salt.table_salt',
  baking_soda: 'ui.e12.salt.baking_soda',
  chalk: 'ui.e12.salt.chalk',
  magnesium_chloride: 'ui.e12.salt.magnesium_chloride',
  slaked_lime: 'ui.e12.salt.pickling_lime',
  lactic_acid: 'ui.brew_sheet.lactic_acid',
  phosphoric_acid: 'ui.brew_sheet.phosphoric_acid',
};

function present(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function sheetNumber(value: unknown, locale: Locale, digits = 1): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(value);
}

export function sheetGravity(value: unknown, locale: Locale): string | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(value);
}

function withUnit(
  value: number | null | undefined,
  unit: string,
  locale: Locale,
  digits?: number,
): string | null {
  const text = sheetNumber(value, locale, digits);
  return text === null ? null : `${text}\u00A0${unit}`;
}

function join(...parts: (string | null)[]): string {
  return parts.filter(Boolean).join(' · ');
}

function hopRow(hop: SheetHop, index: number, t: Translate, locale: Locale): SheetRow {
  return {
    key: `hop-${hop.id ?? index}`,
    number: null,
    name: hop.name || t('ui.brew_sheet.addition'),
    plan: join(
      // Display unit only: kilograms show as grams, the liters of an extract as milliliters.
      withUnit(hop.amount_kg * 1000, HOP_EXTRACTS.includes(hop.form ?? '') ? 'mL' : 'g', locale),
      present(hop.whirlpool_temp_c) ? withUnit(hop.whirlpool_temp_c, '°C', locale) : null,
      present(hop.time_min)
        ? t('ui.brew_sheet.minutes', { value: sheetNumber(hop.time_min, locale) ?? '' })
        : null,
    ),
  };
}

function miscRow(misc: SheetMisc, index: number, t: Translate, locale: Locale): SheetRow {
  return {
    key: `misc-${misc.id ?? index}`,
    number: null,
    name: misc.name || t('ui.brew_sheet.addition'),
    plan: join(
      misc.is_liquid
        ? withUnit(misc.amount, 'L', locale)
        : withUnit(misc.amount * 1000, 'g', locale),
      present(misc.time_min)
        ? t('ui.brew_sheet.minutes', { value: sheetNumber(misc.time_min, locale) ?? '' })
        : null,
    ),
  };
}

function waterRow(line: SheetWaterAddition, index: number, t: Translate, locale: Locale): SheetRow {
  const label = WATER_AGENTS[line.agent];
  return {
    key: `water-${line.id ?? `${line.stage ?? 'mash'}-${index}`}`,
    number: null,
    name: label ? t(label) : line.agent.replaceAll('_', ' '),
    plan: join(
      // Salts are small: two decimals.
      withUnit(line.amount_kg * 1000, 'g', locale, 2),
      withUnit(line.concentration_pct, '%', locale),
    ),
  };
}

/** The salts and acids of one stage: `mash`, `sparge` or `boil`. */
function waterRows(version: SheetVersion, stage: string, t: Translate, locale: Locale): SheetRow[] {
  return (version.water_additions ?? [])
    .filter((line) => (line.stage ?? 'mash') === stage)
    .map((line, index) => waterRow(line, index, t, locale));
}

/** Additions of the given uses: first wort first, then by time before the end of the boil. */
function additions(
  version: SheetVersion,
  usages: readonly string[],
  t: Translate,
  locale: Locale,
): SheetRow[] {
  const order = (line: { usage?: string | null }) => usages.indexOf(line.usage ?? 'boil');
  const byUse = <Line extends { usage?: string | null; time_min?: number | null }>(lines: Line[]) =>
    lines
      .filter((line) => order(line) >= 0)
      .sort((a, b) => order(a) - order(b) || Number(b.time_min ?? 0) - Number(a.time_min ?? 0));
  return [
    ...byUse(version.hops ?? []).map((hop, index) => hopRow(hop, index, t, locale)),
    ...byUse(version.miscs ?? []).map((misc, index) => miscRow(misc, index, t, locale)),
  ];
}

function minutes(value: number | null | undefined, t: Translate, locale: Locale): string {
  const text = sheetNumber(value, locale);
  return text === null ? '' : t('ui.brew_sheet.minutes', { value: text });
}

/** The rows of the sheet, in the order and with the numbers of the paper transfer screen. */
export function sheetRows(data: SheetData, t: Translate, locale: Locale): SheetRow[] {
  const { version } = data;
  const water = version.calc_summary?.water;
  const steps = [...data.steps].sort((a, b) => a.position - b.position);
  const mashSteps = steps.filter((step) => step.kind === 'mash_step');
  const stage = (name: 'mash' | 'sparge') => [
    ...waterRows(version, name, t, locale),
    ...additions(version, [name], t, locale),
  ];
  return steps
    .filter((step) => !AFTER_BREW_DAY.includes(step.kind))
    .flatMap((step) => {
      const row: SheetRow = {
        key: step.id,
        number: step.position + 1,
        name: batchStepName(step, locale),
        plan: '',
      };
      const below: SheetRow[] = [];
      const mashIndex = mashSteps.indexOf(step);
      if (step.kind === 'prepare') {
        row.plan = join(
          withUnit(water?.mash_water_l, 'L', locale),
          withUnit(water?.strike_c, '°C', locale),
        );
        // No mash step (an extract recipe): the additions go below the preparation.
        if (mashSteps.length === 0) below.push(...stage('mash'), ...stage('sparge'));
      } else if (mashIndex >= 0) {
        row.plan = minutes(version.mash_snapshot?.steps?.[mashIndex]?.time_min, t, locale);
        if (mashIndex === 0) below.push(...stage('mash'));
        if (mashIndex === mashSteps.length - 1 && present(water?.sparge_l) && water.sparge_l > 0) {
          below.push({
            key: 'sparge',
            number: null,
            name: t('ui.brew_sheet.sparge'),
            plan: withUnit(water.sparge_l, 'L', locale) ?? '',
          });
        }
        if (mashIndex === mashSteps.length - 1) below.push(...stage('sparge'));
      } else if (step.kind === 'boil') {
        row.plan = minutes(version.boil_time_min, t, locale);
        below.push(
          ...waterRows(version, 'boil', t, locale),
          ...additions(version, BOIL_USAGES, t, locale),
        );
      } else if (step.kind === 'pitch') {
        row.plan = join(
          ...(version.yeasts ?? []).map((yeast) =>
            join(
              yeast.name ?? null,
              present(yeast.packs)
                ? t('ui.brew_sheet.packs', { value: sheetNumber(yeast.packs, locale) ?? '' })
                : null,
            ),
          ),
        );
      }
      return [row, ...below];
    });
}

/** The measurement boxes with the target values of the server. */
export function sheetMeasures(data: SheetData, locale: Locale): SheetMeasure[] {
  const { version, summary } = data;
  const calc = version.calc_summary;
  return [
    { key: 'mash_ph', target: sheetNumber(version.water_snapshot?.target_ph, locale, 2) },
    {
      key: 'pre_boil_volume',
      target: withUnit(calc?.water?.preboil_l ?? version.boil_volume_l, 'L', locale),
    },
    { key: 'pre_boil_sg', target: sheetGravity(calc?.pre_boil_sg, locale) },
    { key: 'measured_og', target: sheetGravity(summary.plan?.og_sg, locale) },
    {
      key: 'fermentor_volume',
      target: withUnit(data.batch.target_volume_l ?? version.batch_volume_l, 'L', locale),
    },
  ];
}
