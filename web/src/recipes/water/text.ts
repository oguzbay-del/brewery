import { resolveLocale, translate } from '../../i18n/catalog';

export interface WaterProfileText {
  title: string;
  source: string;
  target: string;
  loading: string;
  loadError: string;
  empty: string;
  retry: string;
  denied: string;
  readOnly: string;
  stale: string;
  changeWorkspace: string;
  name: string;
  kind: string;
  calcium: string;
  magnesium: string;
  sodium: string;
  chloride: string;
  sulfate: string;
  bicarbonate: string;
  alkalinity: string;
  ph: string;
  sourceDocument: string;
  notes: string;
  create: string;
  edit: string;
  cancel: string;
  save: string;
  select: string;
  validation: string;
  invalidValues: string;
  staleSave: string;
  conflict: string;
  inProgress: string;
  idempotencyConflict: string;
  error: string;
  saved: string;
}

export function waterProfileText(): WaterProfileText {
  const locale = resolveLocale();
  const ui = (key: string): string => translate(`ui.water_profiles.${key}`, locale);
  const field = (key: string): string =>
    translate(`fields.water.${key}.label`, locale);
  return {
    title: ui('title'),
    source: ui('source'),
    target: ui('target'),
    loading: ui('loading'),
    loadError: ui('load_error'),
    empty: ui('empty'),
    retry: ui('retry'),
    denied: ui('denied'),
    readOnly: ui('read_only'),
    stale: ui('stale'),
    changeWorkspace: ui('change_workspace'),
    name: ui('name'),
    kind: ui('kind'),
    calcium: `${field('calcium_ppm')} (mg/L)`,
    magnesium: `${field('magnesium_ppm')} (mg/L)`,
    sodium: `${field('sodium_ppm')} (mg/L)`,
    chloride: `${field('chloride_ppm')} (mg/L)`,
    sulfate: `${field('sulfate_ppm')} (mg/L)`,
    bicarbonate: `${field('bicarbonate_ppm')} (mg/L)`,
    alkalinity: ui('alkalinity'),
    ph: ui('ph'),
    sourceDocument: ui('source_document'),
    notes: ui('notes'),
    create: ui('create'),
    edit: ui('edit'),
    cancel: ui('cancel'),
    save: ui('save'),
    select: ui('select'),
    validation: ui('validation'),
    invalidValues: ui('invalid_values'),
    staleSave: ui('stale_save'),
    conflict: ui('conflict'),
    inProgress: ui('in_progress'),
    idempotencyConflict: ui('idempotency_conflict'),
    error: ui('error'),
    saved: ui('saved'),
  };
}
