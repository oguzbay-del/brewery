import { useEffect, useId, useState } from 'react';
import { formatNumber } from '../../../i18n/numbers';
import type { RecipeLineSections, VersionInput } from '../api';
import { searchIngredients, type Ingredient, type IngredientKind } from './api';
import type { LineEditorText } from './text';
import './recipeLineEditor.css';
import {
  FieldSet,
  Heading,
  Input,
  Label,
  Legend,
  List,
  ListItem,
  Option,
  SelectBox,
} from '../../../kit/Elements/Elements';
import { Button } from '../../../kit/Button/Button';

type SectionKey = 'fermentables' | 'hops' | 'yeasts' | 'miscs';
type Line = Record<string, unknown>;

interface FieldSpec {
  key: string;
  kind: 'text' | 'number' | 'select' | 'checkbox';
  label: (text: LineEditorText) => string;
  required?: boolean;
  options?: readonly string[];
  optionLabel?: (text: LineEditorText, value: string) => string;
}

interface SectionSpec {
  key: SectionKey;
  ingredientKind: IngredientKind;
  title: (text: LineEditorText) => string;
  /** The properties of the line in the API contract (`FermentableLine`, `HopLine`, ...). */
  lineKeys: readonly string[];
  /** The required amount of a new line. */
  amountKey: 'amount_kg' | 'amount' | null;
  /** Visible start values of a line that the user adds by hand. */
  defaults?: Line;
  fields: readonly FieldSpec[];
}

const usageLabel = (text: LineEditorText, value: string) => text.usages[value] ?? value;
const formLabel = (text: LineEditorText, value: string) => text.forms[value] ?? value;
const nameField: FieldSpec = { key: 'name', kind: 'text', label: (text) => text.name };

/** Sections, fields and options follow the line schemas of the API contract. */
export const SECTIONS: readonly SectionSpec[] = [
  {
    key: 'fermentables',
    ingredientKind: 'fermentable',
    title: (text) => text.fermentables,
    lineKeys: [
      'amount_kg',
      'color_srm',
      'grain_type',
      'ibu_l_per_kg',
      'id',
      'ingredient_id',
      'late_extract_min',
      'max_in_batch_pct',
      'name',
      'not_fermentable',
      'usage',
      'yield_pct',
    ],
    amountKey: 'amount_kg',
    // The server needs a grain type for a line that has no library ingredient.
    defaults: { grain_type: 'grain' },
    fields: [
      nameField,
      {
        key: 'grain_type',
        kind: 'select',
        label: (text) => text.grainType,
        required: true,
        options: [
          'grain',
          'extract',
          'sugar',
          'adjunct',
          'dry_extract',
          'fruit',
          'juice',
          'honey',
          'acid',
        ],
        optionLabel: (text, value) => text.grainTypes[value] ?? value,
      },
      { key: 'amount_kg', kind: 'number', label: (text) => text.amountKg, required: true },
      { key: 'yield_pct', kind: 'number', label: (text) => text.yieldPct },
      { key: 'color_srm', kind: 'number', label: (text) => text.colorSrm },
      {
        key: 'usage',
        kind: 'select',
        label: (text) => text.usage,
        options: [
          'mash',
          'steep',
          'boil',
          'whirlpool',
          'primary',
          'secondary',
          'tertiary',
          'bottling',
          'sparge',
        ],
        optionLabel: usageLabel,
      },
    ],
  },
  {
    key: 'hops',
    ingredientKind: 'hop',
    title: (text) => text.hops,
    lineKeys: [
      'alpha_pct',
      'amount_kg',
      'form',
      'id',
      'ingredient_id',
      'name',
      'time_min',
      'usage',
      'whirlpool_temp_c',
    ],
    amountKey: 'amount_kg',
    fields: [
      nameField,
      { key: 'amount_kg', kind: 'number', label: (text) => text.amountKg, required: true },
      { key: 'alpha_pct', kind: 'number', label: (text) => text.alphaPct },
      { key: 'time_min', kind: 'number', label: (text) => text.timeMin },
      {
        key: 'usage',
        kind: 'select',
        label: (text) => text.usage,
        options: ['boil', 'dry_hop', 'mash', 'first_wort', 'whirlpool'],
        optionLabel: usageLabel,
      },
      {
        key: 'form',
        kind: 'select',
        label: (text) => text.form,
        options: ['pellet', 'plug', 'leaf', 'co2_extract', 'isomerized_extract'],
        optionLabel: formLabel,
      },
    ],
  },
  {
    key: 'yeasts',
    ingredientKind: 'yeast',
    title: (text) => text.yeasts,
    lineKeys: [
      'add_to_secondary',
      'amount_kg',
      'cells_per_ml_billion',
      'dry_pitch_rate_g_per_hl',
      'form',
      'id',
      'ingredient_id',
      'max_attenuation_pct',
      'min_attenuation_pct',
      'name',
      'packs',
      'tolerance_abv_pct',
      'total_cells_billion',
      'use_packages',
      'viability_pct',
      'viable_cells_billion',
    ],
    amountKey: null,
    fields: [
      nameField,
      {
        key: 'form',
        kind: 'select',
        label: (text) => text.form,
        options: ['liquid', 'dry', 'slant', 'culture'],
        optionLabel: formLabel,
      },
      { key: 'packs', kind: 'number', label: (text) => text.packs },
      { key: 'amount_kg', kind: 'number', label: (text) => text.amountKg },
    ],
  },
  {
    key: 'miscs',
    ingredientKind: 'misc',
    title: (text) => text.miscs,
    lineKeys: ['amount', 'id', 'ingredient_id', 'is_liquid', 'name', 'time_min', 'usage'],
    amountKey: 'amount',
    fields: [
      nameField,
      { key: 'amount', kind: 'number', label: (text) => text.amount, required: true },
      { key: 'is_liquid', kind: 'checkbox', label: (text) => text.isLiquid },
      {
        key: 'usage',
        kind: 'select',
        label: (text) => text.usage,
        options: ['boil', 'mash', 'primary', 'secondary', 'bottling', 'sparge', 'whirlpool'],
        optionLabel: usageLabel,
      },
      { key: 'time_min', kind: 'number', label: (text) => text.timeMin },
    ],
  },
];

function pick(source: Record<string, unknown>, keys: readonly string[]): Line {
  const line: Line = {};
  for (const key of keys) {
    if (source[key] !== undefined) line[key] = source[key];
  }
  return line;
}

function linesOf(draft: VersionInput, spec: SectionSpec): Line[] {
  const raw = draft[spec.key] as unknown;
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is Record<string, unknown> => typeof item === 'object' && item !== null)
    .map((item) => pick(item, spec.lineKeys));
}

function blankLine(spec: SectionSpec): Line {
  return spec.amountKey ? { [spec.amountKey]: 0 } : {};
}

/** A new line from a library ingredient: the name, the id and the matching properties. */
export function lineFromIngredient(spec: SectionSpec, ingredient: Ingredient): Line {
  const detail = (ingredient.detail ?? {}) as Record<string, unknown>;
  const line: Line = {
    ...blankLine(spec),
    ...pick(
      detail,
      spec.lineKeys.filter((key) => key !== 'id' && key !== 'name'),
    ),
    name: ingredient.name,
    ingredient_id: ingredient.id,
  };
  const usageField = spec.fields.find((field) => field.key === 'usage');
  const defaultUsage = detail.default_usage;
  if (
    usageField &&
    line.usage === undefined &&
    typeof defaultUsage === 'string' &&
    usageField.options?.includes(defaultUsage)
  ) {
    line.usage = defaultUsage;
  }
  return line;
}

/** `''` is no value; a comma is a decimal separator; anything else that is not a number fails. */
function parseNumber(value: string): number | null | undefined {
  const trimmed = value.trim().replace(',', '.');
  if (trimmed === '') return null;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : undefined;
}

/** The full value with the decimal separator of the locale; `parseNumber` reads both separators. */
function fieldNumber(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? formatNumber(value, { useGrouping: false, maximumFractionDigits: 20 })
    : '';
}

function NumberCell({
  label,
  value,
  required,
  disabled,
  invalidText,
  onValue,
}: {
  label: string;
  value: unknown;
  required: boolean;
  disabled: boolean;
  invalidText: string;
  onValue: (value: number | null) => void;
}) {
  const [text, setText] = useState(fieldNumber(value));
  const [last, setLast] = useState(value);
  const errorId = useId();
  if (value !== last) {
    setLast(value);
    if (parseNumber(text) !== value) setText(fieldNumber(value));
  }
  const parsed = parseNumber(text);
  const invalid = parsed === undefined || (required && parsed === null);
  return (
    <Label className="recipe-line-editor__cell">
      <span>{label}</span>
      <Input
        type="text"
        inputMode="decimal"
        autoComplete="off"
        value={text}
        disabled={disabled}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? errorId : undefined}
        onChange={(event) => {
          const next = event.target.value;
          setText(next);
          const number = parseNumber(next);
          if (number === undefined || (required && number === null)) return;
          onValue(number);
        }}
      />
      {invalid && (
        <small id={errorId} className="recipe-line-editor__error">
          {invalidText}
        </small>
      )}
    </Label>
  );
}

function LibrarySearch({
  workspaceId,
  spec,
  text,
  disabled,
  onPick,
}: {
  workspaceId: string;
  spec: SectionSpec;
  text: LineEditorText;
  disabled: boolean;
  onPick: (ingredient: Ingredient) => void;
}) {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState<{
    query: string;
    state: 'done' | 'failed';
    items: Ingredient[];
  } | null>(null);
  const trimmed = query.trim();
  const ready = trimmed.length >= 2;

  useEffect(() => {
    if (!ready || disabled) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchIngredients(workspaceId, spec.ingredientKind, trimmed, controller.signal).then(
        (page) => {
          if (!controller.signal.aborted) {
            setResult({ query: trimmed, state: 'done', items: page.items });
          }
        },
        () => {
          if (!controller.signal.aborted) setResult({ query: trimmed, state: 'failed', items: [] });
        },
      );
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [disabled, ready, spec.ingredientKind, trimmed, workspaceId]);

  const current = ready && result?.query === trimmed ? result : null;
  return (
    <div className="recipe-line-editor__search">
      <Label className="recipe-line-editor__cell">
        <span>{text.search}</span>
        <Input
          type="search"
          autoComplete="off"
          value={query}
          disabled={disabled}
          aria-label={`${text.search}: ${spec.title(text)}`}
          placeholder={text.searchHint}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            // Enter in the search box must not save the draft form.
            if (event.key === 'Enter') event.preventDefault();
          }}
        />
      </Label>
      {ready && !current && <p role="status">{text.searching}</p>}
      {current?.state === 'failed' && <p role="alert">{text.searchFailed}</p>}
      {current?.state === 'done' && current.items.length === 0 && (
        <p role="status">{text.noResults}</p>
      )}
      {current?.state === 'done' && current.items.length > 0 && (
        <List className="recipe-line-editor__results">
          {current.items.map((ingredient) => (
            <ListItem key={ingredient.id}>
              <Button
                variant="secondary"
                type="button"
                isDisabled={disabled}
                onClick={() => {
                  onPick(ingredient);
                  setQuery('');
                }}
              >
                {text.addFromLibrary(ingredient.name)}
              </Button>
            </ListItem>
          ))}
        </List>
      )}
    </div>
  );
}

export interface RecipeLineEditorProps {
  workspaceId: string;
  draft: VersionInput;
  disabled: boolean;
  text: LineEditorText;
  onChange: (sections: RecipeLineSections) => void;
}

/**
 * E02 ingredient lines (fermentables, hops, yeast, other) for `RecipeDraftEditor`'s
 * `renderLineSections`. It only edits the lines; the server calculates every derived value.
 */
export function RecipeLineEditor({
  workspaceId,
  draft,
  disabled,
  text,
  onChange,
}: RecipeLineEditorProps) {
  return (
    <section className="recipe-line-editor" aria-label={text.heading}>
      <Heading level={2}>{text.heading}</Heading>
      {SECTIONS.map((spec) => {
        const lines = linesOf(draft, spec);
        const title = spec.title(text);
        const emit = (next: Line[]) =>
          onChange({ [spec.key]: next } as unknown as RecipeLineSections);
        const update = (index: number, key: string, value: unknown) =>
          emit(
            lines.map((line, position) => {
              if (position !== index) return line;
              const changed = { ...line };
              if (value === null || value === undefined || value === '') delete changed[key];
              else changed[key] = value;
              return changed;
            }),
          );
        return (
          <FieldSet key={spec.key} className="recipe-line-editor__section">
            <Legend>{title}</Legend>
            {lines.length === 0 && <p className="recipe-line-editor__empty">{text.noLines}</p>}
            {lines.map((line, index) => (
              <div
                key={`${spec.key}-${index}`}
                className="recipe-line-editor__line"
                role="group"
                aria-label={text.lineLabel(title, index + 1)}
              >
                {spec.fields.map((field) => {
                  const label = field.label(text);
                  const value = line[field.key];
                  if (field.kind === 'number') {
                    return (
                      <NumberCell
                        key={field.key}
                        label={label}
                        value={value}
                        required={field.required === true}
                        disabled={disabled}
                        invalidText={text.numberInvalid}
                        onValue={(number) => update(index, field.key, number)}
                      />
                    );
                  }
                  if (field.kind === 'checkbox') {
                    return (
                      <Label key={field.key} className="recipe-line-editor__check">
                        <Input
                          type="checkbox"
                          checked={value === true}
                          disabled={disabled}
                          onChange={(event) => update(index, field.key, event.target.checked)}
                        />
                        <span>{label}</span>
                      </Label>
                    );
                  }
                  if (field.kind === 'select') {
                    return (
                      <Label key={field.key} className="recipe-line-editor__cell">
                        <span>{label}</span>
                        <SelectBox
                          value={typeof value === 'string' ? value : ''}
                          disabled={disabled}
                          onChange={(event) => update(index, field.key, event.target.value)}
                        >
                          {field.required !== true ? (
                            <Option value="">{text.defaultOption}</Option>
                          ) : (
                            !value && (
                              <Option value="" disabled>
                                {text.chooseOption}
                              </Option>
                            )
                          )}
                          {field.options?.map((option) => (
                            <Option key={option} value={option}>
                              {field.optionLabel?.(text, option) ?? option}
                            </Option>
                          ))}
                        </SelectBox>
                      </Label>
                    );
                  }
                  return (
                    <Label key={field.key} className="recipe-line-editor__cell">
                      <span>{label}</span>
                      <Input
                        type="text"
                        autoComplete="off"
                        value={typeof value === 'string' ? value : ''}
                        disabled={disabled}
                        onChange={(event) => update(index, field.key, event.target.value)}
                      />
                    </Label>
                  );
                })}
                <Button
                  variant="secondary"
                  type="button"
                  className="recipe-line-editor__remove"
                  isDisabled={disabled}
                  aria-label={`${text.removeLine}: ${text.lineLabel(title, index + 1)}`}
                  onClick={() => emit(lines.filter((_, position) => position !== index))}
                >
                  {text.removeLine}
                </Button>
              </div>
            ))}
            <div className="recipe-line-editor__tools">
              <Button
                variant="secondary"
                type="button"
                isDisabled={disabled}
                aria-label={`${text.addLine}: ${title}`}
                onClick={() => emit([...lines, { ...blankLine(spec), ...spec.defaults }])}
              >
                {text.addLine}
              </Button>
              <LibrarySearch
                workspaceId={workspaceId}
                spec={spec}
                text={text}
                disabled={disabled}
                onPick={(ingredient) => emit([...lines, lineFromIngredient(spec, ingredient)])}
              />
            </div>
          </FieldSet>
        );
      })}
    </section>
  );
}
