/**
 * Reads calculation method data and returns one flat view model.
 *
 * The reader is defensive on purpose. It accepts the shapes that already
 * exist in `src/data/methods.ts` and `src/data/methods.tr.ts`, and it
 * supports more than one key spelling for each field.
 * It adds no new claims. It only re-reads data that is already in the repo.
 */

import * as enMethodModule from './methods';
import * as trMethodModule from './methods.tr';

export type MethodVariableRow = {
  symbol: string;
  name: string;
  unit: string;
  note: string;
};

export type MethodSource = {
  label: string;
  href: string;
  note: string;
};

export interface MethodView {
  id: string;
  title: string;
  intro: string;
  formulaLines: string[];
  variables: MethodVariableRow[];
  steps: string[];
  sources: MethodSource[];
}

/** A method record from a data file, in any known shape. */
export type MethodInput = Record<string, unknown>;

type Dict = Record<string, unknown>;

const TEXT_KEYS = ['tr', 'en', 'label', 'text', 'title', 'name', 'value'];
const LIST_KEYS = ['lines', 'items', 'values', 'list'];
const ID_KEYS = ['slug', 'id', 'key'];
const MARKER_KEYS = [
  'citations',
  'formula',
  'formulaLines',
  'formulas',
  'math',
  'variables',
  'inputs',
  'rows',
  'fields',
  'steps',
  'process',
  'sources',
  'references',
  'refs',
];

function asDict(value: unknown): Dict | null {
  if (typeof value === 'object' && value !== null) return value as Dict;
  return null;
}

function asList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value as unknown[];
  const dict = asDict(value);
  if (dict) {
    for (const key of LIST_KEYS) {
      const found = dict[key];
      if (Array.isArray(found)) return found as unknown[];
    }
  }
  return [];
}

function pick(dict: Dict, keys: readonly string[]): unknown {
  for (const key of keys) {
    const found = dict[key];
    if (found !== undefined && found !== null) return found;
  }
  return undefined;
}

function text(value: unknown): string {
  if (typeof value === 'string') return value.replace(/\s+/g, ' ').trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  const dict = asDict(value);
  if (dict) {
    for (const key of TEXT_KEYS) {
      const found = dict[key];
      if (typeof found === 'string' && found.trim()) return found.replace(/\s+/g, ' ').trim();
      if (typeof found === 'number') return String(found);
    }
  }
  return '';
}

function textList(value: unknown): string[] {
  if (typeof value === 'string') {
    return value
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  }
  return asList(value)
    .map((item) => text(item))
    .filter((item) => item.length > 0);
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const SYMBOL_KEYS = ['symbol', 'key', 'variable', 'code'];
const NAME_KEYS = ['name', 'label', 'title'];
const UNIT_KEYS = ['unit', 'units'];
const NOTE_KEYS = ['note', 'notes', 'description', 'comment'];
const LINK_KEYS = ['href', 'url', 'link'];

function variableRow(item: unknown): MethodVariableRow | null {
  if (Array.isArray(item)) {
    const cells = item.map((cell) => text(cell));
    const [symbol = '', name = '', unit = '', note = ''] = cells;
    if (!symbol && !name) return null;
    return { symbol, name, unit, note };
  }

  const dict = asDict(item);
  if (!dict) {
    const single = text(item);
    return single ? { symbol: '', name: single, unit: '', note: '' } : null;
  }

  const symbol = text(pick(dict, SYMBOL_KEYS));
  const name = text(pick(dict, NAME_KEYS));
  if (!symbol && !name) return null;

  return {
    symbol,
    name,
    unit: text(pick(dict, UNIT_KEYS)),
    note: text(pick(dict, NOTE_KEYS)),
  };
}

function sourceItem(item: unknown): MethodSource | null {
  if (typeof item === 'string') {
    const label = item.replace(/\s+/g, ' ').trim();
    return label ? { label, href: '', note: '' } : null;
  }

  const dict = asDict(item);
  if (!dict) return null;

  const href = text(pick(dict, LINK_KEYS));
  const label = text(pick(dict, [...NAME_KEYS, ...TEXT_KEYS]));
  if (!label && !href) return null;

  return {
    label: label || href,
    href,
    note: text(pick(dict, NOTE_KEYS)),
  };
}

/** Turn any known method shape into one view model. Empty fields stay empty. */
export function toMethodView(input: MethodInput | null | undefined): MethodView {
  const dict: Dict = asDict(input) ?? {};

  const title = text(pick(dict, ['title', 'name', 'label']));
  const rawId = text(pick(dict, ['id', 'slug']));
  const formula = pick(dict, ['formulaLines', 'formula', 'formulas', 'math', 'lines']);
  const rawVariables = pick(dict, ['variables', 'inputs', 'rows', 'fields']);
  const rawSources = pick(dict, ['sources', 'references', 'refs', 'citations']);

  return {
    id: slugify(rawId || title),
    title,
    intro: text(pick(dict, ['intro', 'summary', 'description', 'lead', 'text'])),
    formulaLines: textList(formula),
    variables: asList(rawVariables)
      .map((item) => variableRow(item))
      .filter((row): row is MethodVariableRow => row !== null),
    steps: textList(pick(dict, ['steps', 'process', 'order', 'how', 'procedure'])),
    sources: asList(rawSources)
      .map((item) => sourceItem(item))
      .filter((row): row is MethodSource => row !== null),
  };
}

const MAX_DEPTH = 3;

function looksLikeSlug(value: string): boolean {
  return value.length > 0 && value.length <= 80 && /^[a-z0-9][a-z0-9._-]*$/i.test(value);
}

function hasMarker(dict: Dict): boolean {
  return MARKER_KEYS.some((key) => dict[key] !== undefined);
}

function collect(value: unknown, depth: number, out: MethodInput[], seen: Set<object>): void {
  if (depth > MAX_DEPTH) return;
  if (typeof value !== 'object' || value === null) return;
  if (seen.has(value)) return;
  seen.add(value);

  const dict = value as Dict;
  const id = ID_KEYS.map((key) => text(dict[key])).find((found) => found.length > 0) ?? '';

  if (looksLikeSlug(id) && hasMarker(dict)) out.push(dict);

  for (const key of Object.keys(dict)) {
    const child = dict[key];
    if (Array.isArray(child)) {
      child.forEach((item) => collect(item, depth + 1, out, seen));
    } else {
      collect(child, depth + 1, out, seen);
    }
  }
}

/**
 * Find the method records in one language file.
 * The order in the data file is kept. Duplicates by id are dropped.
 */
export function methodRecords(lang: 'en' | 'tr' = 'en'): MethodInput[] {
  const module: unknown = lang === 'tr' ? trMethodModule : enMethodModule;
  const found: MethodInput[] = [];
  collect(module, 0, found, new Set<object>());

  const unique = new Map<string, MethodInput>();
  found.forEach((record) => {
    const view = toMethodView(record);
    const key = view.id || slugify(view.title);
    if (key.length === 0) return;
    if (!unique.has(key)) unique.set(key, record);
  });

  return Array.from(unique.values());
}

/** Collect the section ids a method page can link to in its index. */
export function methodIndexIds(view: MethodView): string[] {
  const ids: string[] = [];
  if (view.formulaLines.length > 0) ids.push(`${view.id}-formula`);
  if (view.variables.length > 0) ids.push(`${view.id}-variables`);
  if (view.steps.length > 0) ids.push(`${view.id}-steps`);
  if (view.sources.length > 0) ids.push(`${view.id}-sources`);
  return ids;
}

/** One entry of a table of contents. Same shape as the `TocItem` type. */
export interface MethodTocEntry {
  id: string;
  label: string;
}

/**
 * Method records that are safe to render.
 * A record needs an id and a title, so a page never shows an empty heading
 * and a table of contents entry never points at a missing section.
 */
export function methodViews(lang: 'en' | 'tr' = 'en'): MethodView[] {
  return methodRecords(lang)
    .map((record) => toMethodView(record))
    .filter((view) => view.id.length > 0 && view.title.length > 0);
}

/**
 * Table of contents entries for the method H2 headings of one language.
 * Pages pass this list to `TableOfContents`, so ids and labels cannot
 * drift away from the ids that `MethodReference` renders.
 */
export function methodTocEntries(lang: 'en' | 'tr' = 'en'): MethodTocEntry[] {
  return methodViews(lang).map((view) => ({ id: view.id, label: view.title }));
}
