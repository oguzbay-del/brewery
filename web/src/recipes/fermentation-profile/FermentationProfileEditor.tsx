import { useCallback, useEffect, useId, useRef, useState } from 'react';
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
  | { workspaceId: string; kind: 'ready'; items: FermentationProfile[] };

interface EditorState {
  workspaceId: string;
  profile: FermentationProfile | null;
  name: string;
  notes: string;
  steps: FermentationStep[];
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

function emptyStep(): FermentationStep {
  return { name: '', temp_c: 18, duration_min: 0, ramp_min: 0 };
}

function validDraft(editor: EditorState): boolean {
  if (editor.name.trim() === '') return false;
  return editor.steps.every(
    (step) =>
      Number.isFinite(step.temp_c) &&
      Number.isFinite(step.duration_min) &&
      step.duration_min >= 0 &&
      Number.isFinite(step.ramp_min ?? 0) &&
      (step.ramp_min ?? 0) >= 0,
  );
}

function ProfileForm({
  editor,
  setEditor,
  strings,
  saving,
  stale,
  denied,
  canWrite,
  onSave,
  onCancel,
}: {
  editor: EditorState;
  setEditor: (editor: EditorState) => void;
  strings: FermentationProfileText;
  saving: boolean;
  stale: boolean;
  denied: boolean;
  canWrite: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const formId = useId();
  const invalid = !validDraft(editor);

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
    setEditor({ ...editor, steps });
  }

  return (
    <form
      className="fermentation-profile__editor"
      onSubmit={(event) => {
        event.preventDefault();
        if (!saving && !invalid && canWrite && !stale && !denied) onSave();
      }}
    >
      <label htmlFor={`${formId}-name`}>{strings.profileName}</label>
      <input
        id={`${formId}-name`}
        value={editor.name}
        maxLength={100}
        required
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
            <li key={`${index}:${step.name ?? ''}`}>
              <div className="fermentation-profile__fields">
                <label>
                  {strings.stepName}
                  <input
                    value={step.name ?? ''}
                    maxLength={200}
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
                  disabled={index === 0}
                  onClick={() => moveStep(index, -1)}
                >
                  ↑
                </button>
                <button
                  type="button"
                  aria-label={`${strings.moveDown} ${index + 1}`}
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
      {invalid && <p className="fermentation-profile__validation">{strings.invalid}</p>}
      {!canWrite && <p role="status">{strings.writeUnavailable}</p>}
      {denied && <p role="alert">{strings.denied}</p>}
      <div className="fermentation-profile__actions">
        <button type="submit" disabled={saving || invalid || stale || denied || !canWrite}>
          {saving ? strings.saving : strings.save}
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
  const [savingWorkspace, setSavingWorkspace] = useState<string | null>(null);
  const [staleWorkspace, setStaleWorkspace] = useState<string | null>(null);
  const [deniedWorkspace, setDeniedWorkspace] = useState<string | null>(null);
  const [savedWorkspace, setSavedWorkspace] = useState<string | null>(null);
  const activeWorkspace = useRef(workspaceId);

  useEffect(() => {
    activeWorkspace.current = workspaceId;
    const controller = new AbortController();
    listFermentationProfiles(workspaceId, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) {
          setLoad({ workspaceId, kind: 'ready', items: result.items });
        }
      },
      () => {
        if (!controller.signal.aborted) setLoad({ workspaceId, kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, reload]);

  const current: LoadState =
    load.workspaceId === workspaceId ? load : { workspaceId, kind: 'loading' };
  const currentEditor = editor?.workspaceId === workspaceId ? editor : null;
  const stale = staleWorkspace === workspaceId;
  const denied = deniedWorkspace === workspaceId;
  const saving = savingWorkspace === workspaceId;
  const canWrite = access === 'on' && !denied;
  const openEditor = useCallback(
    (profile: FermentationProfile | null) => {
      setSavedWorkspace(null);
      setStaleWorkspace(null);
      setEditor(
        profile
          ? {
              workspaceId,
              profile,
              name: profile.name ?? '',
              notes: profile.notes ?? '',
              steps: (profile.steps ?? []).map((step) => ({ ...step })),
            }
          : {
              workspaceId,
              profile: null,
              name: '',
              notes: '',
              steps: [emptyStep()],
            },
      );
    },
    [workspaceId],
  );

  async function save(): Promise<void> {
    if (!currentEditor || !validDraft(currentEditor) || !canWrite || stale || saving) return;
    const targetWorkspace = workspaceId;
    setSavingWorkspace(targetWorkspace);
    setSavedWorkspace(null);
    const steps = currentEditor.steps.map((step) => ({
      ...step,
      name: step.name?.trim() || undefined,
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
          )
        : await createFermentationProfile(targetWorkspace, {
            name: currentEditor.name.trim(),
            notes: currentEditor.notes.trim() || null,
            steps,
          });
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
      if (activeWorkspace.current !== targetWorkspace) return;
      if (cause instanceof StaleVersionError) setStaleWorkspace(targetWorkspace);
      else if (cause instanceof ApiError && cause.status === 403)
        setDeniedWorkspace(targetWorkspace);
      else setLoad({ workspaceId: targetWorkspace, kind: 'error' });
    } finally {
      if (activeWorkspace.current === targetWorkspace) setSavingWorkspace(null);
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
            <button type="button" onClick={() => setReload((value) => value + 1)}>
              {strings.retry}
            </button>
          }
        />
      )}
      {current.kind === 'ready' && (
        <>
          <div className="fermentation-profile__toolbar">
            <button
              type="button"
              disabled={!canWrite}
              aria-describedby={!canWrite ? 'fermentation-profile-write-reason' : undefined}
              onClick={() => openEditor(null)}
            >
              {strings.create}
            </button>
            {!canWrite && (
              <span id="fermentation-profile-write-reason">{strings.writeUnavailable}</span>
            )}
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
          {stale && <p role="alert">{strings.stale}</p>}
          {currentEditor && (
            <ProfileForm
              editor={currentEditor}
              setEditor={setEditor}
              strings={strings}
              saving={saving}
              stale={stale}
              denied={denied}
              canWrite={canWrite}
              onSave={() => void save()}
              onCancel={() => setEditor(null)}
            />
          )}
        </>
      )}
    </section>
  );
}
