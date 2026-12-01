import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';

import { StaleVersionError } from '../../api/errors';
import { Callout } from '../../kit';
import type { ModuleAccess } from '../../modules/ModulesProvider';
import { calculateRecipeDraft, createRecipe, newIdempotencyKey, updateRecipeDraft } from './api';
import type { NewRecipe, Recipe, RecipeLineSections, VersionInput } from './api';
import './recipeDraftEditor.css';

type VersionFieldKey =
  | 'kind'
  | 'style_id'
  | 'equipment_id'
  | 'batch_volume_l'
  | 'boil_volume_l'
  | 'boil_time_min'
  | 'efficiency_pct'
  | 'target_og_sg'
  | 'target_fg_sg'
  | 'target_ibu'
  | 'target_srm'
  | 'target_abv_pct'
  | 'target_co2_vols'
  | 'change_note';

type VersionFieldValues = Record<VersionFieldKey, string>;

const versionFieldKeys: readonly VersionFieldKey[] = [
  'kind',
  'style_id',
  'equipment_id',
  'batch_volume_l',
  'boil_volume_l',
  'boil_time_min',
  'efficiency_pct',
  'target_og_sg',
  'target_fg_sg',
  'target_ibu',
  'target_srm',
  'target_abv_pct',
  'target_co2_vols',
  'change_note',
];

const numberFieldKeys = new Set<VersionFieldKey>([
  'batch_volume_l',
  'boil_volume_l',
  'boil_time_min',
  'efficiency_pct',
  'target_og_sg',
  'target_fg_sg',
  'target_ibu',
  'target_srm',
  'target_abv_pct',
  'target_co2_vols',
]);

export interface RecipeDraftEditorLabels {
  createTitle: string;
  editTitle: string;
  recipeName: string;
  recipeNotes: string;
  folderId: string;
  tagIds: string;
  versionHeading: string;
  kind: string;
  styleId: string;
  equipmentId: string;
  batchVolume: string;
  boilVolume: string;
  boilTime: string;
  efficiency: string;
  targetOg: string;
  targetFg: string;
  targetIbu: string;
  targetSrm: string;
  targetAbv: string;
  targetCo2: string;
  changeNote: string;
  save: string;
  saving: string;
  saved: string;
  cancel: string;
  calculate: string;
  calculating: string;
  calculationComplete: string;
  nameRequired: string;
  nameTooLong: string;
  numberInvalid: string;
  validationFailed: string;
  saveFailed: string;
  permissionDenied: string;
  moduleReadOnly: string;
  moduleDisabled: string;
  accessUnknown: string;
  conflict: string;
  calculationFailed: string;
}

export type RecipeDraftEditorProps =
  | {
      mode: 'create';
      workspaceId: string;
      moduleAccess: ModuleAccess;
      permission: 'allowed' | 'denied' | 'unknown';
      labels: RecipeDraftEditorLabels;
      initialMetadata?: Partial<Pick<NewRecipe, 'folder_id' | 'notes' | 'tag_ids'>>;
      initialDraft?: VersionInput;
      renderLineSections?: (
        draft: VersionInput,
        onChange: (sections: RecipeLineSections) => void,
        disabled: boolean,
      ) => ReactNode;
      onCreated?: (recipe: Recipe) => void;
      onCancel?: () => void;
    }
  | {
      mode: 'edit';
      workspaceId: string;
      versionId: string;
      etag: string;
      initialDraft: VersionInput;
      moduleAccess: ModuleAccess;
      permission: 'allowed' | 'denied' | 'unknown';
      labels: RecipeDraftEditorLabels;
      renderLineSections?: (
        draft: VersionInput,
        onChange: (sections: RecipeLineSections) => void,
        disabled: boolean,
      ) => ReactNode;
      renderCalculation?: (result: unknown) => ReactNode;
      onSaved?: (draft: unknown, etag: string) => void;
      onCalculation?: (result: unknown) => void;
      onConflict?: (error: StaleVersionError) => void;
      onCancel?: () => void;
    };

function valueFor(draft: VersionInput | undefined, key: VersionFieldKey): string {
  const value = draft?.[key];
  return value === null || value === undefined ? '' : String(value);
}

function fieldLabel(key: VersionFieldKey, labels: RecipeDraftEditorLabels): string {
  switch (key) {
    case 'kind':
      return labels.kind;
    case 'style_id':
      return labels.styleId;
    case 'equipment_id':
      return labels.equipmentId;
    case 'batch_volume_l':
      return labels.batchVolume;
    case 'boil_volume_l':
      return labels.boilVolume;
    case 'boil_time_min':
      return labels.boilTime;
    case 'efficiency_pct':
      return labels.efficiency;
    case 'target_og_sg':
      return labels.targetOg;
    case 'target_fg_sg':
      return labels.targetFg;
    case 'target_ibu':
      return labels.targetIbu;
    case 'target_srm':
      return labels.targetSrm;
    case 'target_abv_pct':
      return labels.targetAbv;
    case 'target_co2_vols':
      return labels.targetCo2;
    case 'change_note':
      return labels.changeNote;
  }
}

function isWritable(
  moduleAccess: ModuleAccess,
  permission: 'allowed' | 'denied' | 'unknown',
): boolean {
  return moduleAccess === 'on' && permission === 'allowed';
}

function blockedMessage(
  moduleAccess: ModuleAccess,
  permission: 'allowed' | 'denied' | 'unknown',
  labels: RecipeDraftEditorLabels,
): string | null {
  if (moduleAccess === 'read_only') return labels.moduleReadOnly;
  if (moduleAccess === 'off') return labels.moduleDisabled;
  if (moduleAccess === 'loading' || moduleAccess === 'unknown' || permission === 'unknown') {
    return labels.accessUnknown;
  }
  if (permission === 'denied') return labels.permissionDenied;
  return null;
}

function errorMessage(error: unknown, labels: RecipeDraftEditorLabels): string {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    if (status === 412) return labels.conflict;
    if (status === 403) return labels.permissionDenied;
    if (status === 422) return labels.validationFailed;
  }
  return labels.saveFailed;
}

function parseFieldValue(key: VersionFieldKey, value: string): string | number | null | undefined {
  if (numberFieldKeys.has(key)) {
    if (value.trim() === '') return null;
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return value.trim() === '' ? null : value;
}

export function RecipeDraftEditor(props: RecipeDraftEditorProps) {
  const { labels, mode, workspaceId, moduleAccess, permission, renderLineSections } = props;
  const [name, setName] = useState('');
  const [notes, setNotes] = useState(
    props.mode === 'create' ? (props.initialMetadata?.notes ?? '') : '',
  );
  const [folderId, setFolderId] = useState(
    props.mode === 'create' ? (props.initialMetadata?.folder_id ?? '') : '',
  );
  const [tagIds, setTagIds] = useState(
    props.mode === 'create' ? (props.initialMetadata?.tag_ids ?? []).join(', ') : '',
  );
  const [fieldValues, setFieldValues] = useState<VersionFieldValues>(
    () =>
      Object.fromEntries(
        versionFieldKeys.map((key) => [key, valueFor(props.initialDraft, key)]),
      ) as VersionFieldValues,
  );
  const [dirtyFields, setDirtyFields] = useState<Set<VersionFieldKey>>(() => new Set());
  const [dirtySections, setDirtySections] = useState<RecipeLineSections>({});
  const [savedDraft, setSavedDraft] = useState(
    props.mode === 'edit' ? props.initialDraft : undefined,
  );
  const [currentEtag, setCurrentEtag] = useState(props.mode === 'edit' ? props.etag : '');
  const [pending, setPending] = useState<'save' | 'calculate' | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [calculation, setCalculation] = useState<unknown>(null);
  const [numberError, setNumberError] = useState<VersionFieldKey | null>(null);
  const [created, setCreated] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const createKeyRef = useRef<{ fingerprint: string; key: string } | null>(null);

  const writable = isWritable(moduleAccess, permission);
  const readAvailable = moduleAccess === 'on' || moduleAccess === 'read_only';
  const blocked = blockedMessage(moduleAccess, permission, labels);
  const dirty = dirtyFields.size > 0 || Object.keys(dirtySections).length > 0;

  useEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  function cancel(): void {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setPending(null);
    props.onCancel?.();
  }

  function changeField(key: VersionFieldKey, value: string): void {
    setFieldValues((current) => ({ ...current, [key]: value }));
    const parsed = parseFieldValue(key, value);
    const baseline = mode === 'edit' ? savedDraft : props.initialDraft;
    setDirtyFields((current) => {
      const next = new Set(current);
      if (parsed === undefined || parsed !== (baseline?.[key] ?? null)) {
        next.add(key);
      } else {
        next.delete(key);
      }
      return next;
    });
    setNumberError((current) => (current === key ? null : current));
    setFeedback(null);
    setCalculation(null);
  }

  function buildVersionChanges(): VersionInput | null {
    const changes: Partial<Record<VersionFieldKey, string | number | null>> = {};
    for (const key of dirtyFields) {
      const parsed = parseFieldValue(key, fieldValues[key]);
      if (parsed === undefined) {
        setNumberError(key);
        return null;
      }
      changes[key] = parsed;
    }
    return { ...changes, ...dirtySections } as VersionInput;
  }

  async function submit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!writable || pending || created) return;

    if (mode === 'create') {
      if (!name.trim()) {
        setFeedback({ tone: 'warning', text: labels.nameRequired });
        return;
      }
      if (Array.from(name.trim()).length > 200) {
        setFeedback({ tone: 'warning', text: labels.nameTooLong });
        return;
      }
    }

    const versionChanges = buildVersionChanges();
    if (!versionChanges) {
      setFeedback({ tone: 'warning', text: labels.numberInvalid });
      return;
    }

    const controller = new AbortController();
    controllerRef.current = controller;
    setPending('save');
    setFeedback(null);

    try {
      if (mode === 'create') {
        const version = { ...props.initialDraft, ...versionChanges };
        const payload: NewRecipe = {
          name: name.trim(),
          folder_id: folderId.trim() || null,
          notes: notes.trim() || null,
          tag_ids: tagIds
            .split(',')
            .map((tagId) => tagId.trim())
            .filter(Boolean),
          version,
        };
        const fingerprint = JSON.stringify(payload);
        if (createKeyRef.current?.fingerprint !== fingerprint) {
          createKeyRef.current = { fingerprint, key: newIdempotencyKey() };
        }
        const recipe = await createRecipe(
          workspaceId,
          payload,
          createKeyRef.current.key,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        createKeyRef.current = null;
        setCreated(true);
        setFeedback({ tone: 'success', text: labels.saved });
        props.onCreated?.(recipe);
      } else {
        const patch = { ...versionChanges, ...dirtySections } as VersionInput;
        if (!Object.keys(patch).length) {
          setPending(null);
          return;
        }
        const result = await updateRecipeDraft(
          workspaceId,
          props.versionId,
          patch,
          currentEtag,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        const nextDraft = { ...savedDraft, ...patch };
        setSavedDraft(nextDraft);
        setCurrentEtag(result.etag);
        setDirtyFields(new Set());
        setDirtySections({});
        setFeedback({ tone: 'success', text: labels.saved });
        props.onSaved?.(result.body, result.etag);
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        if (error instanceof StaleVersionError && mode === 'edit') {
          props.onConflict?.(error);
        }
        setFeedback({ tone: 'error', text: errorMessage(error, labels) });
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setPending(null);
      }
    }
  }

  async function calculate(): Promise<void> {
    if (mode !== 'edit' || !readAvailable || pending || dirty) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setPending('calculate');
    setFeedback(null);
    try {
      const result = await calculateRecipeDraft(workspaceId, props.versionId, controller.signal);
      if (controller.signal.aborted) return;
      setCalculation(result);
      props.onCalculation?.(result);
      setFeedback({ tone: 'success', text: labels.calculationComplete });
    } catch (error) {
      if (!controller.signal.aborted) {
        const message =
          typeof error === 'object' && error !== null && 'status' in error
            ? (error as { status?: unknown }).status === 403
              ? labels.permissionDenied
              : labels.calculationFailed
            : labels.calculationFailed;
        setFeedback({ tone: 'error', text: message });
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        setPending(null);
      }
    }
  }

  const title = mode === 'create' ? labels.createTitle : labels.editTitle;
  const fieldsDisabled = !writable || pending !== null || created;
  const saveDisabled = fieldsDisabled || (mode === 'edit' && !dirty);
  const calculateDisabled = mode !== 'edit' || !readAvailable || pending !== null || dirty;

  return (
    <section className="recipe-draft-editor" aria-labelledby="recipe-draft-editor-title">
      <header className="recipe-draft-editor__header">
        <h1 id="recipe-draft-editor-title">{title}</h1>
      </header>

      {blocked && (
        <Callout tone="warning" title={blocked}>
          {null}
        </Callout>
      )}
      {feedback && (
        <Callout tone={feedback.tone} title={feedback.text}>
          {null}
        </Callout>
      )}

      <form className="recipe-draft-editor__form" onSubmit={(event) => void submit(event)}>
        {mode === 'create' && (
          <div className="recipe-draft-editor__fields">
            <label className="recipe-draft-editor__field recipe-draft-editor__field--wide">
              <span>{labels.recipeName}</span>
              <input
                autoComplete="off"
                name="name"
                required
                value={name}
                disabled={fieldsDisabled}
                onInvalid={(event) => {
                  event.preventDefault();
                  setFeedback({ tone: 'warning', text: labels.nameRequired });
                }}
                onChange={(event) => {
                  setName(event.target.value);
                  setFeedback(null);
                }}
              />
            </label>
            <label className="recipe-draft-editor__field recipe-draft-editor__field--wide">
              <span>{labels.recipeNotes}</span>
              <textarea
                name="notes"
                value={notes}
                disabled={fieldsDisabled}
                onChange={(event) => setNotes(event.target.value)}
              />
            </label>
            <label className="recipe-draft-editor__field">
              <span>{labels.folderId}</span>
              <input
                name="folder_id"
                value={folderId}
                disabled={fieldsDisabled}
                onChange={(event) => setFolderId(event.target.value)}
              />
            </label>
            <label className="recipe-draft-editor__field">
              <span>{labels.tagIds}</span>
              <input
                name="tag_ids"
                value={tagIds}
                disabled={fieldsDisabled}
                onChange={(event) => setTagIds(event.target.value)}
              />
            </label>
          </div>
        )}

        <fieldset className="recipe-draft-editor__fieldset" disabled={fieldsDisabled}>
          <legend>{labels.versionHeading}</legend>
          <div className="recipe-draft-editor__fields">
            {versionFieldKeys.map((key) => (
              <label className="recipe-draft-editor__field" key={key}>
                <span>{fieldLabel(key, labels)}</span>
                <input
                  autoComplete="off"
                  aria-invalid={numberError === key || undefined}
                  inputMode={numberFieldKeys.has(key) ? 'decimal' : undefined}
                  name={key}
                  type="text"
                  value={fieldValues[key]}
                  onChange={(event) => changeField(key, event.target.value)}
                />
              </label>
            ))}
          </div>
          {renderLineSections?.(
            {
              ...(mode === 'edit' ? savedDraft : props.initialDraft),
              ...dirtySections,
            },
            (sections) => {
              const definedSections = Object.fromEntries(
                Object.entries(sections).filter(([, value]) => value !== undefined),
              ) as RecipeLineSections;
              setDirtySections((current) => ({ ...current, ...definedSections }));
              setFeedback(null);
              setCalculation(null);
            },
            fieldsDisabled,
          )}
        </fieldset>

        <div className="recipe-draft-editor__actions">
          <button type="submit" disabled={saveDisabled}>
            {pending === 'save' ? labels.saving : labels.save}
          </button>
          {mode === 'edit' && (
            <button type="button" disabled={calculateDisabled} onClick={() => void calculate()}>
              {pending === 'calculate' ? labels.calculating : labels.calculate}
            </button>
          )}
          <button type="button" onClick={cancel}>
            {labels.cancel}
          </button>
        </div>
      </form>

      {mode === 'edit' && calculation !== null && props.renderCalculation?.(calculation)}
    </section>
  );
}
