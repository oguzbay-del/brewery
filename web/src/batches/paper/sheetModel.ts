import type { Locale } from '../../i18n/catalog';
import { batchStepName } from '../stepNames';
import type { SheetData, SheetHop, SheetMisc, SheetVersion } from './sheetApi';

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

function withUnit(value: number | null | undefined, unit: string, locale: Locale): string | null {
  const text = sheetNumber(value, locale);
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
      // Display unit only: the API has kilograms, the sheet shows grams.
      withUnit(hop.amount_kg * 1000, 'g', locale),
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
      } else if (mashIndex >= 0) {
        row.plan = minutes(version.mash_snapshot?.steps?.[mashIndex]?.time_min, t, locale);
        if (mashIndex === 0) below.push(...additions(version, ['mash'], t, locale));
        if (mashIndex === mashSteps.length - 1 && present(water?.sparge_l) && water.sparge_l > 0) {
          below.push({
            key: 'sparge',
            number: null,
            name: t('ui.brew_sheet.sparge'),
            plan: withUnit(water.sparge_l, 'L', locale) ?? '',
          });
        }
      } else if (step.kind === 'boil') {
        row.plan = minutes(version.boil_time_min, t, locale);
        below.push(...additions(version, BOIL_USAGES, t, locale));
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
