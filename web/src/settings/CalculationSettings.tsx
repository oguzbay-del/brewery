import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../api/errors';
import { useLocale } from '../i18n/locale';
import { Button, FieldGroup, NumberField, SelectField, StateView } from '../kit';
import { Form, Heading } from '../kit/Elements/Elements';
import { useWorkspace } from '../workspace/useWorkspace';
import { calculationText, type CalculationText } from './calculationText';
import {
  getWorkspaceSettings,
  updateWorkspaceSettings,
  type SettingsValues,
  type UserSettingsRecord,
} from './userSettingsApi';
import './CalculationSettings.css';

type FieldKey = keyof CalculationText['fields'];
type Draft = Partial<Record<FieldKey, string | number | boolean | null>>;

type Field =
  | { key: FieldKey; kind: 'ibu' | 'flag' }
  | { key: FieldKey; kind: 'number'; unit: string; min?: number; max?: number };

/** The calculation keys, types and limits of the server (`SETTING_KEYS`). */
const GROUPS: { id: 'bitterness' | 'mash'; fields: Field[] }[] = [
  {
    id: 'bitterness',
    fields: [
      { key: 'ibu_equation', kind: 'ibu' },
      { key: 'hop_type_adj', kind: 'flag' },
      { key: 'hop_leaf_adj_pct', kind: 'number', unit: '%' },
      { key: 'hop_plug_adj_pct', kind: 'number', unit: '%' },
      { key: 'hop_pellet_adj_pct', kind: 'number', unit: '%' },
      { key: 'hop_first_wort_adj_pct', kind: 'number', unit: '%' },
      { key: 'hop_mash_adj_pct', kind: 'number', unit: '%' },
    ],
  },
  {
    id: 'mash',
    fields: [
      { key: 'mash_fg_adjust', kind: 'flag' },
      { key: 'mash_fg_adj_temp_c', kind: 'number', unit: '°C' },
      { key: 'mash_fg_adj_slope_pct_per_c', kind: 'number', unit: '%/°C' },
      { key: 'steep_efficiency_pct', kind: 'number', unit: '%', min: 0, max: 100 },
    ],
  },
];

/** The option of a `null` value. */
const DEFAULT = 'default';
/** The names of the models are the same in all languages. */
const IBU_OPTIONS = [
  { value: 'tinseth', label: 'Tinseth' },
  { value: 'rager', label: 'Rager' },
  { value: 'garetz', label: 'Garetz' },
];

type Load = { kind: 'loading' | 'error' | 'denied' } | ({ kind: 'ready' } & UserSettingsRecord);
type Notice =
  'saving' | 'saved' | 'saveError' | 'invalid' | 'saveDenied' | 'changedElsewhere' | null;

function saveNotice(status: number): Notice {
  if (status === 403) return 'saveDenied';
  return status === 422 ? 'invalid' : 'saveError';
}

/** The keys of the draft that differ from the server values. */
function changesOf(draft: Draft, settings: SettingsValues): Draft {
  return Object.fromEntries(
    Object.entries(draft).filter(([key, value]) => value !== (settings[key as FieldKey] ?? null)),
  );
}

function CalculationForm({ workspaceId, canManage }: { workspaceId: string; canManage: boolean }) {
  const text = calculationText(useLocale());
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [draft, setDraft] = useState<Draft>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [attempt, setAttempt] = useState(0);
  const saving = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    getWorkspaceSettings(workspaceId, controller.signal).then(
      (record) => {
        if (controller.signal.aborted) return;
        setDraft({});
        setLoad({ kind: 'ready', ...record });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const denied = error instanceof ApiError && error.status === 403;
        setLoad({ kind: denied ? 'denied' : 'error' });
      },
    );
    return () => controller.abort();
  }, [attempt, workspaceId]);

  // A late answer of a previous workspace must not change this form.
  useEffect(() => () => saving.current?.abort(), []);

  function reload(): void {
    setLoad({ kind: 'loading' });
    setAttempt((value) => value + 1);
  }

  if (load.kind === 'loading') return <StateView kind="loading" title={text.loading} />;
  if (load.kind === 'denied') return <StateView kind="error" title={text.denied} />;
  if (load.kind !== 'ready') {
    return (
      <StateView
        kind="error"
        title={text.loadError}
        action={
          <Button variant="secondary" onPress={reload}>
            {text.retry}
          </Button>
        }
      />
    );
  }

  const { settings, etag } = load;
  const changes = changesOf(draft, settings);
  const isDisabled = !canManage || notice === 'saving';

  function change(key: FieldKey, value: string | number | boolean | null): void {
    setNotice(null);
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function save(): void {
    if (isDisabled || Object.keys(changes).length === 0) return;
    const controller = new AbortController();
    saving.current = controller;
    setNotice('saving');
    updateWorkspaceSettings(workspaceId, changes as SettingsValues, etag, controller.signal).then(
      (record) => {
        if (controller.signal.aborted) return;
        setDraft({});
        setLoad({ kind: 'ready', ...record });
        setNotice('saved');
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const status = error instanceof ApiError ? error.status : 0;
        if (status === 412) {
          setNotice('changedElsewhere');
          reload();
          return;
        }
        setNotice(saveNotice(status));
      },
    );
  }

  function control(field: Field) {
    const { key } = field;
    const label = text.fields[key];
    const value = key in draft ? draft[key] : settings[key];
    if (field.kind === 'number') {
      return (
        <NumberField
          key={key}
          label={label}
          unit={field.unit}
          minValue={field.min}
          maxValue={field.max}
          formatOptions={{ maximumFractionDigits: 3, useGrouping: false }}
          value={typeof value === 'number' ? value : Number.NaN}
          isDisabled={isDisabled}
          onChange={(next) => change(key, Number.isNaN(next) ? null : next)}
        />
      );
    }
    const options =
      field.kind === 'ibu'
        ? IBU_OPTIONS
        : [
            { value: 'true', label: text.on },
            { value: 'false', label: text.off },
          ];
    return (
      <SelectField
        key={key}
        label={label}
        value={value === null || value === undefined ? DEFAULT : String(value)}
        isDisabled={isDisabled}
        options={[{ value: DEFAULT, label: text.default }, ...options]}
        onChange={(next) => {
          if (next === DEFAULT) change(key, null);
          else change(key, field.kind === 'flag' ? next === 'true' : next);
        }}
      />
    );
  }

  const failed = notice === 'saveError' || notice === 'invalid' || notice === 'saveDenied';
  return (
    <Form
      className="calculation-settings__form"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <p>{canManage ? text.emptyHint : text.readOnly}</p>
      {GROUPS.map((group) => (
        <FieldGroup key={group.id} legend={text[group.id]}>
          {group.fields.map(control)}
        </FieldGroup>
      ))}
      {notice && <p role={failed ? 'alert' : 'status'}>{text[notice]}</p>}
      {canManage && (
        <div>
          <Button
            type="submit"
            variant="secondary"
            isDisabled={isDisabled || Object.keys(changes).length === 0}
          >
            {text.save}
          </Button>
        </div>
      )}
    </Form>
  );
}

/** Settings > Calculation (E08): the calculation values of the workspace. No formula is here. */
export function CalculationSettings() {
  const workspace = useWorkspace();
  const text = calculationText(useLocale());
  // `ModulesList` above shows the workspace states; this section needs a workspace.
  if (workspace.status !== 'ready') return null;
  return (
    <section className="calculation-settings" aria-labelledby="calculation-settings-heading">
      <Heading level={2} id="calculation-settings-heading">
        {text.title}
      </Heading>
      <p>{text.description}</p>
      <CalculationForm
        key={workspace.workspaceId}
        workspaceId={workspace.workspaceId}
        // Unknown permissions: the interface hides nothing, and the server still checks.
        canManage={workspace.permissions?.includes('workspace.manage') ?? true}
      />
    </section>
  );
}
