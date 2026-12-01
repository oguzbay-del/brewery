import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ApiError, StaleVersionError } from '../../api/errors';
import { StateView } from '../../kit';
import { useModuleAccess } from '../../modules/ModulesProvider';
import {
  createFermentationProfile,
  listFermentationProfiles,
  updateFermentationProfile,
  type FermentationProfile,
  type FermentationStep,
} from './api';
import { fermentationProfileText, type FermentationProfileText } from './text';
import './fermentation-profile.css';

type LoadState =
  | { workspaceId: string; kind: 'loading' }
  | { workspaceId: string; kind: 'error' }
  | { workspaceId: string; kind: 'denied' }
  | { workspaceId: string; kind: 'ready'; items: FermentationProfile[] };

interface EditorStep extends FermentationStep {
  clientId: string;
}

interface EditorState {
  workspaceId: string;
  profile: FermentationProfile | null;
  name: string;
  notes: string;
  steps: EditorStep[];
  idempotencyKey: string | null;
}

export interface FermentationProfileSelection {
  id: string;
  name: string;
  version: number;
}

export interface FermentationProfileEditorProps {
  workspaceId: string;
  selectedProfileId?: string | null;
  onSelect?: (profile: FermentationProfileSelection) => void;
}

function emptyStep(): EditorStep {
  return {
    clientId: crypto.randomUUID(),
    name: '',
    temp_c: 18,
    duration_min: 0,
    ramp_min: 0,
  };
}

function validDraft(editor: EditorState): boolean {
  if (editor.name.trim() === '' || editor.name.length > 200) return false;
  return editor.steps.every(
    (step) =>
      Number.isFinite(step.temp_c) &&
      Number.isFinite(step.duration_min) &&
      step.duration_min >= 0 &&
      Number.isFinite(step.ramp_min ?? 0) &&
      (step.ramp_min ?? 0) >= 0 &&
      (step.name?.length ?? 0) <= 200,
  );
}

function ProfileForm({
  editor,
  setEditor,
  strings,
  saving,
  stale,
  denied,
  saveError,
  canWrite,
  onSave,
  onReload,
  onCancel,
}: {
  editor: EditorState;
  setEditor: (editor: EditorState) => void;
  strings: FermentationProfileText;
  saving: boolean;
  stale: boolean;
  denied: boolean;
  saveError: boolean;
  canWrite: boolean;
  onSave: () => void;
  onReload: () => void;
  onCancel: () => void;
}) {
  const formId = useId();
  const nameInput = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const pendingMoveFocus = useRef<{ clientId: string; direction: 'up' | 'down' } | null>(null);
  const invalid = !validDraft(editor);

  useEffect(() => {
    nameInput.current?.focus();
  }, []);

  useLayoutEffect(() => {
    const pending = pendingMoveFocus.current;
    if (!pending) return;
    form.current
      ?.querySelector<HTMLButtonElement>(
        `[data-step-id="${pending.clientId}"][data-direction="${pending.direction}"]`,
      )
      ?.focus();
    pendingMoveFocus.current = null;
  }, [editor.steps]);

  function updateStep(index: number, patch: Partial<FermentationStep>): void {
    setEditor({
      ...editor,
      steps: editor.steps.map((step, candidate) =>
        candidate === index ? { ...step, ...patch } : step,
      ),
    });
  }

  function moveStep(index: number, direction: -1 | 1): void {
    const target = index + direction;
    if (target < 0 || target >= editor.steps.length) return;
    const steps = [...editor.steps];
    const [step] = steps.splice(index, 1);
    if (!step) return;
    steps.splice(target, 0, step);
    pendingMoveFocus.current = {
      clientId: step.clientId,
      direction:
        target === 0
          ? 'down'
          : target === editor.steps.length - 1
            ? 'up'
            : direction === -1
              ? 'up'
              : 'down',
    };
    setEditor({ ...editor, steps });
  }

  return (
    <form
      ref={form}
      className="fermentation-profile__editor"
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving && !invalid && canWrite && !stale && !denied) onSave();
      }}
    >
      <label htmlFor={`${formId}-name`}>{strings.profileName}</label>
      <input
        ref={nameInput}
        id={`${formId}-name`}
        value={editor.name}
        maxLength={200}
        required
        aria-invalid={editor.name.trim() === '' || editor.name.length > 200}
        aria-describedby={invalid ? `${formId}-validation` : undefined}
        disabled={saving || stale || denied}
        onChange={(event) => setEditor({ ...editor, name: event.target.value })}
      />
      <label htmlFor={`${formId}-notes`}>{strings.notes}</label>
      <textarea
        id={`${formId}-notes`}
        value={editor.notes}
        disabled={saving || stale || denied}
        onChange={(event) => setEditor({ ...editor, notes: event.target.value })}
      />
      <fieldset disabled={saving || stale || denied || !canWrite}>
        <legend>{strings.steps}</legend>
        <ol className="fermentation-profile__steps">
          {editor.steps.map((step, index) => (
            <li key={step.clientId}>
              <div className="fermentation-profile__fields">
                <label>
                  {strings.stepName}
                  <input
                    value={step.name ?? ''}
                    maxLength={200}
                    aria-invalid={(step.name?.length ?? 0) > 200}
                    onChange={(event) => updateStep(index, { name: event.target.value })}
                  />
                </label>
                <label>
                  {strings.temperature}
                  <input
                    type="number"
                    step="any"
                    value={Number.isFinite(step.temp_c) ? step.temp_c : ''}
                    required
                    aria-invalid={!Number.isFinite(step.temp_c)}
                    onChange={(event) => updateStep(index, { temp_c: event.target.valueAsNumber })}
                  />
                </label>
                <label>
                  {strings.duration}
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={Number.isFinite(step.duration_min) ? step.duration_min : ''}
                    required
                    aria-invalid={!Number.isFinite(step.duration_min) || step.duration_min < 0}
                    onChange={(event) =>
                      updateStep(index, { duration_min: event.target.valueAsNumber })
                    }
                  />
                </label>
                <label>
                  {strings.ramp}
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={Number.isFinite(step.ramp_min ?? 0) ? (step.ramp_min ?? 0) : ''}
                    aria-invalid={!Number.isFinite(step.ramp_min ?? 0) || (step.ramp_min ?? 0) < 0}
                    onChange={(event) =>
                      updateStep(index, { ramp_min: event.target.valueAsNumber })
                    }
                  />
                </label>
              </div>
              <div className="fermentation-profile__step-actions">
                <button
                  type="button"
                  aria-label={`${strings.moveUp} ${index + 1}`}
                  data-step-id={step.clientId}
                  data-direction="up"
                  disabled={index === 0}
                  onClick={() => moveStep(index, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`${strings.moveDown} ${index + 1}`}
                  data-step-id={step.clientId}
                  data-direction="down"
                  disabled={index === editor.steps.length - 1}
                  onClick={() => moveStep(index, 1)}
                >
                  ↓
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditor({
                      ...editor,
                      steps: editor.steps.filter((_, candidate) => candidate !== index),
                    })
                  }
                >
                  {strings.removeStep}
                </button>
              </div>
            </li>
          ))}
        </ol>
        <button
          type="button"
          onClick={() => setEditor({ ...editor, steps: [...editor.steps, emptyStep()] })}
        >
          {strings.addStep}
        </button>
      </fieldset>
      {invalid && (
        <p id={`${formId}-validation`} className="fermentation-profile__validation" role="status">
          {strings.invalid}
        </p>
      )}
      {!canWrite && <p role="status">{strings.writeUnavailable}</p>}
      {denied && <p role="alert">{strings.denied}</p>}
      {saveError && <p role="alert">{strings.saveError}</p>}
      {stale && (
        <div className="fermentation-profile__stale" role="alert">
          <p>{strings.stale}</p>
          <button type="button" disabled={saving} onClick={onReload}>
            {strings.reloadLatest}
          </button>
        </div>
      )}
      <div className="fermentation-profile__actions">
        <button type="submit" disabled={saving || invalid || stale || denied || !canWrite}>
          {saving ? strings.saving : saveError ? strings.retrySave : strings.save}
        </button>
        <button type="button" disabled={saving} onClick={onCancel}>
          {strings.cancel}
        </button>
      </div>
    </form>
  );
}

export default function FermentationProfileEditor({
  workspaceId,
  selectedProfileId = null,
  onSelect,
}: FermentationProfileEditorProps) {
  const strings = fermentationProfileText();
  const access = useModuleAccess('core');
  const [load, setLoad] = useState<LoadState>({ workspaceId, kind: 'loading' });
  const [reload, setReload] = useState(0);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [savingRequest, setSavingRequest] = useState<{
    workspaceId: string;
    controller: AbortController;
  } | null>(null);
  const [staleWorkspace, setStaleWorkspace] = useState<string | null>(null);
  const [deniedWorkspace, setDeniedWorkspace] = useState<string | null>(null);
  const [savedWorkspace, setSavedWorkspace] = useState<string | null>(null);
  const [saveErrorWorkspace, setSaveErrorWorkspace] = useState<string | null>(null);
  const activeWorkspace = useRef(workspaceId);
  const saveController = useRef<AbortController | null>(null);
  const writeReasonId = useId();

  useLayoutEffect(() => {
    activeWorkspace.current = workspaceId;
    saveController.current?.abort();
    saveController.current = null;
  }, [workspaceId]);

  useEffect(() => {
    const controller = new AbortController();
    listFermentationProfiles(workspaceId, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) {
          setLoad({ workspaceId, kind: 'ready', items: result.items });
        }
      },
      (cause: unknown) => {
        if (controller.signal.aborted) return;
        setLoad(
          cause instanceof ApiError && cause.status === 403
            ? { workspaceId, kind: 'denied' }
            : { workspaceId, kind: 'error' },
        );
      },
    );
    return () => controller.abort();
  }, [workspaceId, reload]);

  useEffect(() => () => saveController.current?.abort(), []);

  const current: LoadState =
    load.workspaceId === workspaceId ? load : { workspaceId, kind: 'loading' };
  const currentEditor = editor?.workspaceId === workspaceId ? editor : null;
  const stale = staleWorkspace === workspaceId;
  const denied = deniedWorkspace === workspaceId;
  const saving = savingRequest?.workspaceId === workspaceId;
  const saveError = saveErrorWorkspace === workspaceId;
  const canWrite = access === 'on' && !denied;
  const openEditor = useCallback(
    (profile: FermentationProfile | null) => {
      setSavedWorkspace(null);
      setStaleWorkspace(null);
      setSaveErrorWorkspace(null);
      setEditor(
        profile
          ? {
              workspaceId,
              profile,
              name: profile.name ?? '',
              notes: profile.notes ?? '',
              steps: (profile.steps ?? []).map((step) => ({
                ...step,
                clientId: crypto.randomUUID(),
              })),
              idempotencyKey: null,
            }
          : {
              workspaceId,
              profile: null,
              name: '',
              notes: '',
              steps: [emptyStep()],
              idempotencyKey: crypto.randomUUID(),
            },
      );
    },
    [workspaceId],
  );

  const updateEditor = useCallback((next: EditorState) => {
    setEditor(
      next.profile
        ? next
        : {
            ...next,
            idempotencyKey: crypto.randomUUID(),
          },
    );
  }, []);

  function reloadProfiles(): void {
    setEditor(null);
    setStaleWorkspace(null);
    setSaveErrorWorkspace(null);
    setLoad({ workspaceId, kind: 'loading' });
    setReload((value) => value + 1);
  }

  async function save(): Promise<void> {
    if (!currentEditor || !validDraft(currentEditor) || !canWrite || stale || saving) return;
    const targetWorkspace = workspaceId;
    const controller = new AbortController();
    saveController.current?.abort();
    saveController.current = controller;
    setSavingRequest({ workspaceId: targetWorkspace, controller });
    setSavedWorkspace(null);
    setSaveErrorWorkspace(null);
    const steps = currentEditor.steps.map((step) => ({
      name: step.name?.trim() || undefined,
      temp_c: step.temp_c,
      duration_min: step.duration_min,
      ramp_min: step.ramp_min ?? 0,
    }));
    try {
      const result = currentEditor.profile
        ? await updateFermentationProfile(
            targetWorkspace,
            currentEditor.profile.id,
            {
              name: currentEditor.name.trim(),
              notes: currentEditor.notes.trim() || null,
              steps,
            },
            currentEditor.profile.version,
            controller.signal,
          )
        : await createFermentationProfile(
            targetWorkspace,
            {
              name: currentEditor.name.trim(),
              notes: currentEditor.notes.trim() || null,
              steps,
            },
            currentEditor.idempotencyKey ?? crypto.randomUUID(),
            controller.signal,
          );
      if (activeWorkspace.current !== targetWorkspace) return;
      setEditor(null);
      setSavedWorkspace(targetWorkspace);
      setReload((value) => value + 1);
      onSelect?.({
        id: result.id,
        name: result.name ?? currentEditor.name.trim(),
        version: result.version,
      });
    } catch (cause) {
      if (controller.signal.aborted || activeWorkspace.current !== targetWorkspace) return;
      if (cause instanceof StaleVersionError) setStaleWorkspace(targetWorkspace);
      else if (cause instanceof ApiError && cause.status === 403)
        setDeniedWorkspace(targetWorkspace);
      else setSaveErrorWorkspace(targetWorkspace);
    } finally {
      setSavingRequest((current) => (current?.controller === controller ? null : current));
      if (saveController.current === controller) {
        saveController.current = null;
      }
    }
  }

  return (
    <section className="fermentation-profile" data-state={current.kind}>
      <header>
        <h1>{strings.title}</h1>
        <p>{strings.subtitle}</p>
      </header>
      {savedWorkspace === workspaceId && <p role="status">{strings.saved}</p>}
      {current.kind === 'loading' && <StateView kind="loading" title={strings.loading} />}
      {current.kind === 'error' && (
        <StateView
          kind="error"
          title={strings.error}
          action={
            <button type="button" onClick={reloadProfiles}>
              {strings.retry}
            </button>
          }
        />
      )}
      {current.kind === 'denied' && <StateView kind="error" title={strings.readDenied} />}
      {current.kind === 'ready' && (
        <>
          <div className="fermentation-profile__toolbar">
            <button
              type="button"
              disabled={!canWrite}
              aria-describedby={!canWrite ? writeReasonId : undefined}
              onClick={() => openEditor(null)}
            >
              {strings.create}
            </button>
            {!canWrite && <span id={writeReasonId}>{strings.writeUnavailable}</span>}
          </div>
          {current.items.length === 0 ? (
            <StateView kind="empty" title={strings.empty} />
          ) : (
            <ul className="fermentation-profile__list">
              {current.items.map((profile) => {
                const selected = profile.id === selectedProfileId;
                return (
                  <li key={profile.id} aria-current={selected ? 'true' : undefined}>
                    <div>
                      <strong>{profile.name ?? profile.id}</strong>
                      {profile.notes && <p>{profile.notes}</p>}
                    </div>
                    <div className="fermentation-profile__row-actions">
                      <button
                        type="button"
                        disabled={!onSelect}
                        onClick={() =>
                          onSelect?.({
                            id: profile.id,
                            name: profile.name ?? profile.id,
                            version: profile.version,
                          })
                        }
                      >
                        {selected ? strings.selected : strings.select}
                      </button>
                      <button
                        type="button"
                        disabled={!canWrite}
                        onClick={() => openEditor(profile)}
                      >
                        {strings.edit}
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {currentEditor && (
            <ProfileForm
              editor={currentEditor}
              setEditor={updateEditor}
              strings={strings}
              saving={saving}
              stale={stale}
              denied={denied}
              saveError={saveError}
              canWrite={canWrite}
              onSave={() => void save()}
              onReload={reloadProfiles}
              onCancel={() => setEditor(null)}
            />
          )}
        </>
      )}
    </section>
  );
}
