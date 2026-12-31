import {
  Fragment,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';

import { isForbidden, StaleVersionError } from '../../api/errors';
import { Callout } from '../../kit';
import type { ModuleAccess } from '../../modules/ModulesProvider';
import { calculateRecipeDraft } from './api';
import type { NewRecipe, Recipe, RecipeLineSections, VersionInput } from './api';
import { useRecipeSave, type RecipeCreateIntent } from './useRecipeSave';
import { ConflictDifferences, conflictRows, type ConflictRow } from './ConflictDifferences';
import { versionInputOf } from './versionInput';
import './recipeDraftEditor.css';
import {
  FieldSet,
  Form,
  Heading,
  Input,
  Label,
  Legend,
  Option,
  SelectBox,
  TextArea,
} from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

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
  reapplyChanges: string;
  discardChanges: string;
  calculationFailed: string;
}

export type RecipeKind = NonNullable<VersionInput['kind']>;

export interface RecipeKindOption {
  value: RecipeKind;
  label: string;
}

/** Named choices for the ID fields of a version. */
export type RecipeReferenceOptions = Record<
  'style_id' | 'equipment_id',
  readonly { value: string; label: string }[]
>;

export type { RecipeCreateIntent };

export type RecipeDraftEditorProps =
  | {
      mode: 'create';
      workspaceId: string;
      moduleAccess: ModuleAccess;
      permission: 'allowed' | 'denied' | 'unknown';
      labels: RecipeDraftEditorLabels;
      kindOptions: readonly RecipeKindOption[];
      initialMetadata?: Partial<Pick<NewRecipe, 'folder_id' | 'notes' | 'tag_ids'>>;
      initialDraft?: VersionInput;
      initialCreateIntent?: RecipeCreateIntent | null;
      onCreateIntentChange?: (intent: RecipeCreateIntent | null) => void;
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
      /** Without options the style and equipment fields take the plain ID. */
      referenceOptions?: RecipeReferenceOptions;
      noReferenceLabel?: string;
      moduleAccess: ModuleAccess;
      permission: 'allowed' | 'denied' | 'unknown';
      labels: RecipeDraftEditorLabels;
      kindOptions: readonly RecipeKindOption[];
      renderLineSections?: (
        draft: VersionInput,
        onChange: (sections: RecipeLineSections) => void,
        disabled: boolean,
      ) => ReactNode;
      renderCalculation?: (result: unknown) => ReactNode;
      /** Another user holds the edit session: the form is read-only. */
      lockedByOther?: boolean;
      onSaved?: (draft: unknown, etag: string) => void;
      onCalculation?: (result: unknown) => void;
      onConflict?: (error: StaleVersionError) => void;
      onCancel?: () => void;
    };

interface PendingRevision {
  etag: string;
  draft: VersionInput;
}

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
  if (isForbidden(error)) return labels.permissionDenied;
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const status = (error as { status?: unknown }).status;
    if (status === 412) return labels.conflict;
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
  const key = JSON.stringify([
    props.workspaceId,
    props.mode,
    props.mode === 'edit' ? props.versionId : null,
  ]);
  return <RecipeDraftEditorStateful key={key} props={props} />;
}

function RecipeDraftEditorStateful({ props }: { props: RecipeDraftEditorProps }) {
  const { labels, mode, workspaceId, moduleAccess, permission, renderLineSections, kindOptions } =
    props;
  const initialCreateIntent = props.mode === 'create' ? (props.initialCreateIntent ?? null) : null;
  const initialPayload =
    initialCreateIntent?.payload ??
    (props.mode === 'create'
      ? {
          name: '',
          folder_id: props.initialMetadata?.folder_id,
          notes: props.initialMetadata?.notes,
          tag_ids: props.initialMetadata?.tag_ids,
          version: props.initialDraft,
        }
      : null);
  const [name, setName] = useState(initialPayload?.name ?? '');
  const [notes, setNotes] = useState(initialPayload?.notes ?? '');
  const [folderId, setFolderId] = useState(initialPayload?.folder_id ?? '');
  const [tagIds, setTagIds] = useState((initialPayload?.tag_ids ?? []).join(', '));
  const [fieldValues, setFieldValues] = useState<VersionFieldValues>(
    () =>
      Object.fromEntries(
        versionFieldKeys.map((key) => [
          key,
          valueFor(
            initialPayload?.version ?? (props.mode === 'edit' ? props.initialDraft : undefined),
            key,
          ),
        ]),
      ) as VersionFieldValues,
  );
  const [dirtyFields, setDirtyFields] = useState<Set<VersionFieldKey>>(() => new Set());
  const [dirtySections, setDirtySections] = useState<RecipeLineSections>({});
  const [savedDraft, setSavedDraft] = useState(
    props.mode === 'edit' ? props.initialDraft : undefined,
  );
  const [currentEtag, setCurrentEtag] = useState(props.mode === 'edit' ? props.etag : '');
  const [pendingState, setPendingState] = useState<{
    operation: 'save' | 'calculate';
    contextKey: string;
  } | null>(null);
  const [feedback, setFeedback] = useState<{
    tone: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [calculation, setCalculation] = useState<unknown>(null);
  const [numberError, setNumberError] = useState<VersionFieldKey | null>(null);
  const { createIntent, created, saveNewRecipe, saveDraftChanges } = useRecipeSave({
    workspaceId,
    initialCreateIntent,
    onCreateIntentChange: props.mode === 'create' ? props.onCreateIntentChange : undefined,
  });
  const [deniedAccess, setDeniedAccess] = useState<{
    moduleAccess: ModuleAccess;
    permission: 'allowed' | 'denied' | 'unknown';
  } | null>(null);
  const [revisionConflict, setRevisionConflict] = useState(false);
  const [pendingRevision, setPendingRevision] = useState<PendingRevision | null>(null);
  const [differences, setDifferences] = useState<ConflictRow[]>([]);
  /** A new number resets the state of the line sections after "discard". */
  const [linesRevision, setLinesRevision] = useState(0);
  const [receivedEtag, setReceivedEtag] = useState(props.mode === 'edit' ? props.etag : null);
  const accessKey = JSON.stringify([moduleAccess, permission]);
  const [receivedAccessKey, setReceivedAccessKey] = useState(accessKey);
  const controllerRef = useRef<AbortController | null>(null);
  const operationContextRef = useRef<string | null>(null);

  const contextKey = JSON.stringify([
    workspaceId,
    mode,
    props.mode === 'edit' ? props.versionId : null,
    props.mode === 'edit' ? props.etag : null,
    moduleAccess,
    permission,
  ]);
  const pending = pendingState?.contextKey === contextKey ? pendingState.operation : null;
  const serverPermissionDenied =
    deniedAccess?.moduleAccess === moduleAccess && deniedAccess.permission === permission;
  const locked = props.mode === 'edit' && props.lockedByOther === true;
  const writable = isWritable(moduleAccess, permission) && !serverPermissionDenied && !locked;
  const readAvailable = moduleAccess === 'on' || moduleAccess === 'read_only';
  const blocked = serverPermissionDenied
    ? labels.permissionDenied
    : blockedMessage(moduleAccess, permission, labels);
  const dirty = dirtyFields.size > 0 || Object.keys(dirtySections).length > 0;
  const incomingEtag = props.mode === 'edit' ? props.etag : null;
  const applyRevision = useCallback((revision: PendingRevision): void => {
    setCurrentEtag(revision.etag);
    setSavedDraft(revision.draft);
    setFieldValues(
      Object.fromEntries(
        versionFieldKeys.map((key) => [key, valueFor(revision.draft, key)]),
      ) as VersionFieldValues,
    );
    setDirtyFields(new Set());
    setDirtySections({});
    setPendingRevision(null);
    setRevisionConflict(false);
    setCalculation(null);
    setDifferences([]);
    setLinesRevision((value) => value + 1);
  }, []);

  useLayoutEffect(
    () => () => {
      controllerRef.current?.abort();
    },
    [],
  );

  if (receivedAccessKey !== accessKey) {
    setReceivedAccessKey(accessKey);
    setDeniedAccess(null);
    setPendingState(null);
  }

  if (props.mode === 'edit' && receivedEtag !== props.etag) {
    setReceivedEtag(props.etag);
    setPendingState(null);
    const revision = { etag: props.etag, draft: props.initialDraft };
    if (dirty) {
      setPendingRevision(revision);
      setRevisionConflict(true);
    } else {
      applyRevision(revision);
    }
  }

  useLayoutEffect(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    operationContextRef.current = null;
  }, [moduleAccess, permission]);

  useLayoutEffect(() => {
    if (incomingEtag === null) return;
    controllerRef.current?.abort();
    controllerRef.current = null;
    operationContextRef.current = null;
  }, [incomingEtag]);

  function isCurrentOperation(controller: AbortController, operationContext: string): boolean {
    return (
      !controller.signal.aborted &&
      controllerRef.current === controller &&
      operationContextRef.current === operationContext
    );
  }

  function cancel(): void {
    controllerRef.current?.abort();
    controllerRef.current = null;
    operationContextRef.current = null;
    setPendingState(null);
    props.onCancel?.();
  }

  function reconcileRevision(action: 'reapply' | 'discard'): void {
    if (!pendingRevision || !writable || pending || controllerRef.current) return;
    if (action === 'discard') {
      applyRevision(pendingRevision);
      setFeedback(null);
      return;
    }
    setCurrentEtag(pendingRevision.etag);
    setSavedDraft(pendingRevision.draft);
    setPendingRevision(null);
    setRevisionConflict(false);
    setDifferences([]);
    setFeedback(null);
  }

  function changeField(key: VersionFieldKey, value: string): void {
    if (mode === 'create' && createIntent) return;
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
    if (!writable || pending || controllerRef.current || created || revisionConflict) return;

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
    operationContextRef.current = contextKey;
    setPendingState({ operation: 'save', contextKey });
    setFeedback(null);

    try {
      const operation = {
        signal: controller.signal,
        isCurrent: () => isCurrentOperation(controller, contextKey),
      };
      if (mode === 'create') {
        await saveNewRecipe(operation, {
          buildPayload: () => ({
            name: name.trim(),
            folder_id: folderId.trim() || null,
            notes: notes.trim() || null,
            tag_ids: tagIds
              .split(',')
              .map((tagId) => tagId.trim())
              .filter(Boolean),
            version: { ...props.initialDraft, ...versionChanges },
          }),
          onSuccess: (recipe) => {
            setFeedback({ tone: 'success', text: labels.saved });
            props.onCreated?.(recipe);
          },
        });
      } else if (Object.keys(versionChanges).length > 0) {
        await saveDraftChanges(operation, {
          versionId: props.versionId,
          etag: currentEtag,
          patch: versionChanges,
          onSuccess: (result) => {
            setSavedDraft({ ...savedDraft, ...versionChanges });
            setCurrentEtag(result.etag);
            setDirtyFields(new Set());
            setDirtySections({});
            setFeedback({ tone: 'success', text: labels.saved });
            props.onSaved?.(result.body, result.etag);
          },
        });
      }
    } catch (error) {
      if (isCurrentOperation(controller, contextKey)) {
        if (isForbidden(error)) setDeniedAccess({ moduleAccess, permission });
        if (error instanceof StaleVersionError && mode === 'edit') {
          setRevisionConflict(true);
          // The 412 body holds the current draft. It gives the differences and the new ETag.
          if (typeof error.current['version'] === 'number') {
            setPendingRevision({
              etag: `"${error.current['version']}"`,
              draft: versionInputOf(error.current),
            });
            setDifferences(conflictRows(error.current, buildVersionChanges() ?? {}));
          }
          props.onConflict?.(error);
        }
        setFeedback({ tone: 'error', text: errorMessage(error, labels) });
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        operationContextRef.current = null;
        setPendingState(null);
      }
    }
  }

  async function calculate(): Promise<void> {
    if (
      mode !== 'edit' ||
      !readAvailable ||
      pending ||
      controllerRef.current ||
      dirty ||
      revisionConflict
    )
      return;
    const controller = new AbortController();
    controllerRef.current = controller;
    operationContextRef.current = contextKey;
    setPendingState({ operation: 'calculate', contextKey });
    setFeedback(null);
    try {
      const result = await calculateRecipeDraft(workspaceId, props.versionId, controller.signal);
      if (!isCurrentOperation(controller, contextKey)) return;
      setCalculation(result);
      props.onCalculation?.(result);
      setFeedback({ tone: 'success', text: labels.calculationComplete });
    } catch (error) {
      if (isCurrentOperation(controller, contextKey)) {
        if (isForbidden(error)) setDeniedAccess({ moduleAccess, permission });
        const message = isForbidden(error) ? labels.permissionDenied : labels.calculationFailed;
        setFeedback({ tone: 'error', text: message });
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
        operationContextRef.current = null;
        setPendingState(null);
      }
    }
  }

  const referenceOptions = props.mode === 'edit' ? props.referenceOptions : undefined;
  const noReferenceLabel = (props.mode === 'edit' && props.noReferenceLabel) || '–';

  function referenceSelect(key: 'style_id' | 'equipment_id', options: RecipeReferenceOptions) {
    const value = fieldValues[key];
    const choices = options[key];
    return (
      <SelectBox
        name={key}
        value={value}
        onChange={(event) => changeField(key, event.target.value)}
      >
        <Option value="">{noReferenceLabel}</Option>
        {/* A stored record that is no longer in the list must not disappear from the draft. */}
        {value !== '' && !choices.some((option) => option.value === value) && (
          <Option value={value}>{value}</Option>
        )}
        {choices.map((option) => (
          <Option key={option.value} value={option.value}>
            {option.label}
          </Option>
        ))}
      </SelectBox>
    );
  }

  function labelOf(key: string): string | null {
    return versionFieldKeys.includes(key as VersionFieldKey)
      ? fieldLabel(key as VersionFieldKey, labels)
      : null;
  }

  const title = mode === 'create' ? labels.createTitle : labels.editTitle;
  const fieldsDisabled =
    !writable || pending !== null || created || (mode === 'create' && createIntent !== null);
  const saveDisabled =
    !writable || pending !== null || created || revisionConflict || (mode === 'edit' && !dirty);
  const calculateDisabled =
    mode !== 'edit' || !readAvailable || pending !== null || dirty || revisionConflict;
  const canReconcile =
    mode === 'edit' && pendingRevision !== null && pendingRevision.etag !== currentEtag;

  return (
    <section className="recipe-draft-editor" aria-labelledby="recipe-draft-editor-title">
      <header className="recipe-draft-editor__header">
        <Heading level={1} id="recipe-draft-editor-title">
          {title}
        </Heading>
      </header>

      {blocked && (
        <Callout tone="warning" title={blocked}>
          {null}
        </Callout>
      )}
      {feedback &&
        !revisionConflict &&
        !(serverPermissionDenied && feedback.text === labels.permissionDenied) && (
          <Callout tone={feedback.tone} title={feedback.text}>
            {null}
          </Callout>
        )}
      {revisionConflict && mode === 'edit' && (
        <Callout
          tone="warning"
          title={labels.conflict}
          action={
            <div className="recipe-draft-editor__actions">
              <Button
                variant="secondary"
                type="button"
                isDisabled={!canReconcile || pending !== null || !writable}
                onClick={() => reconcileRevision('reapply')}
              >
                {labels.reapplyChanges}
              </Button>
              <Button
                variant="secondary"
                type="button"
                isDisabled={!canReconcile || pending !== null || !writable}
                onClick={() => reconcileRevision('discard')}
              >
                {labels.discardChanges}
              </Button>
            </div>
          }
        >
          {differences.length > 0 && (
            <ConflictDifferences rows={differences} fieldLabel={(key) => labelOf(key)} />
          )}
        </Callout>
      )}

      <Form className="recipe-draft-editor__form" onSubmit={(event) => void submit(event)}>
        {mode === 'create' && (
          <div className="recipe-draft-editor__fields">
            <Label className="recipe-draft-editor__field recipe-draft-editor__field--wide">
              <span>{labels.recipeName}</span>
              <Input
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
            </Label>
            <Label className="recipe-draft-editor__field recipe-draft-editor__field--wide">
              <span>{labels.recipeNotes}</span>
              <TextArea
                name="notes"
                value={notes}
                disabled={fieldsDisabled}
                onChange={(event) => setNotes(event.target.value)}
              />
            </Label>
            <Label className="recipe-draft-editor__field">
              <span>{labels.folderId}</span>
              <Input
                name="folder_id"
                value={folderId}
                disabled={fieldsDisabled}
                onChange={(event) => setFolderId(event.target.value)}
              />
            </Label>
            <Label className="recipe-draft-editor__field">
              <span>{labels.tagIds}</span>
              <Input
                name="tag_ids"
                value={tagIds}
                disabled={fieldsDisabled}
                onChange={(event) => setTagIds(event.target.value)}
              />
            </Label>
          </div>
        )}

        <FieldSet className="recipe-draft-editor__fieldset" disabled={fieldsDisabled}>
          <Legend>{labels.versionHeading}</Legend>
          <div className="recipe-draft-editor__fields">
            {versionFieldKeys.map((key) => (
              <Label className="recipe-draft-editor__field" key={key}>
                <span>{fieldLabel(key, labels)}</span>
                {key === 'kind' ? (
                  <SelectBox
                    name={key}
                    value={fieldValues[key]}
                    onChange={(event) => changeField(key, event.target.value)}
                  >
                    {fieldValues[key] === '' && <Option value="">{labels.kind}</Option>}
                    {kindOptions.map((option) => (
                      <Option key={option.value} value={option.value}>
                        {option.label}
                      </Option>
                    ))}
                  </SelectBox>
                ) : (key === 'style_id' || key === 'equipment_id') && referenceOptions ? (
                  referenceSelect(key, referenceOptions)
                ) : (
                  <Input
                    autoComplete="off"
                    aria-invalid={numberError === key || undefined}
                    inputMode={numberFieldKeys.has(key) ? 'decimal' : undefined}
                    name={key}
                    type="text"
                    value={fieldValues[key]}
                    onChange={(event) => changeField(key, event.target.value)}
                  />
                )}
              </Label>
            ))}
          </div>
          <Fragment key={linesRevision}>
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
          </Fragment>
        </FieldSet>

        <div className="recipe-draft-editor__actions">
          <Button variant="primary" type="submit" isDisabled={saveDisabled}>
            {pending === 'save' ? labels.saving : labels.save}
          </Button>
          {mode === 'edit' && (
            <Button
              variant="secondary"
              type="button"
              isDisabled={calculateDisabled}
              onClick={() => void calculate()}
            >
              {pending === 'calculate' ? labels.calculating : labels.calculate}
            </Button>
          )}
          <Button variant="secondary" type="button" onClick={cancel}>
            {labels.cancel}
          </Button>
        </div>
      </Form>

      {mode === 'edit' && calculation !== null && props.renderCalculation?.(calculation)}
    </section>
  );
}
