import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { resolveLocale } from '../../i18n/catalog';
import { ApiError } from '../../api/errors';
import { Button, StateView } from '../../kit';
import {
  createMashProfile,
  deleteMashProfile,
  listMashProfiles,
  updateMashProfile,
  type MashProfile,
  type MashProfileCreate,
  type MashStep,
} from './api';
import { YeastStarter, type YeastStarterLabels } from './YeastStarter';
import './mash.css';

export interface MashScreenLabels {
  title: string;
  profiles: string;
  newProfile: string;
  loading: string;
  empty: string;
  error: string;
  retry: string;
  loadMore: string;
  name: string;
  notes: string;
  biab: string;
  grainTemperature: string;
  spargeTemperature: string;
  targetPh: string;
  steps: string;
  addStep: string;
  removeStep: string;
  moveStepUp: string;
  moveStepDown: string;
  stepName: string;
  kind: string;
  kinds: Record<MashStep['kind'], string>;
  temperature: string;
  duration: string;
  ramp: string;
  infusionVolume: string;
  infusionTemperature: string;
  save: string;
  saving: string;
  delete: string;
  deleting: string;
  edit: string;
  cancel: string;
  readOnly: string;
  /** Shown when the selected profile has no steps. */
  emptySteps?: string;
  /** E13 yeast starter part. The section shows only when these labels are given. */
  starter?: YeastStarterLabels;
}

export interface MashScreenProps {
  workspaceId: string;
  canWrite: boolean;
  labels: MashScreenLabels;
  locale?: 'tr' | 'en';
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'ready'; profiles: MashProfile[]; nextCursor: string | null };

type Draft = {
  name: string;
  notes: string;
  biab: boolean;
  grain_temp_c: string;
  sparge_temp_c: string;
  target_ph: string;
  steps: Array<{
    name: string;
    kind: MashStep['kind'];
    temp_c: string;
    time_min: string;
    ramp_min: string;
    infusion_l: string;
    infusion_temp_c: string;
  }>;
};

type CreateIntent = {
  payload: MashProfileCreate;
  idempotencyKey: string;
};

// Only a 4xx answer proves the server did not store the create; other failures may have stored it.
function isConfirmedRejection(error: unknown): boolean {
  if (!(error instanceof ApiError)) return false;
  return error.status >= 400 && error.status < 500 && ![408, 409, 425, 429].includes(error.status);
}

const emptyStep = (): Draft['steps'][number] => ({
  name: '',
  kind: 'infusion',
  temp_c: '',
  time_min: '',
  ramp_min: '0',
  infusion_l: '',
  infusion_temp_c: '',
});

const emptyDraft = (): Draft => ({
  name: '',
  notes: '',
  biab: false,
  grain_temp_c: '',
  sparge_temp_c: '',
  target_ph: '',
  steps: [emptyStep()],
});

function numberOrNull(value: string): number | null {
  return value.trim() === '' ? null : Number(value);
}

function draftFromProfile(profile: MashProfile): Draft {
  return {
    name: profile.name ?? '',
    notes: profile.notes ?? '',
    biab: profile.biab ?? false,
    grain_temp_c: profile.grain_temp_c?.toString() ?? '',
    sparge_temp_c: profile.sparge_temp_c?.toString() ?? '',
    target_ph: profile.target_ph?.toString() ?? '',
    steps:
      profile.steps?.map((step) => ({
        name: step.name ?? '',
        kind: step.kind,
        temp_c: String(step.temp_c),
        time_min: String(step.time_min),
        ramp_min: String(step.ramp_min),
        infusion_l: step.infusion_l?.toString() ?? '',
        infusion_temp_c: step.infusion_temp_c?.toString() ?? '',
      })) ?? [],
  };
}

function payloadFromDraft(draft: Draft): MashProfileCreate {
  return {
    name: draft.name.trim(),
    notes: draft.notes.trim() || null,
    biab: draft.biab,
    grain_temp_c: numberOrNull(draft.grain_temp_c),
    sparge_temp_c: numberOrNull(draft.sparge_temp_c),
    target_ph: numberOrNull(draft.target_ph),
    steps: draft.steps.map((step) => ({
      name: step.name.trim() || undefined,
      kind: step.kind,
      temp_c: Number(step.temp_c),
      time_min: Number(step.time_min),
      ramp_min: Number(step.ramp_min),
      infusion_l: numberOrNull(step.infusion_l),
      infusion_temp_c: numberOrNull(step.infusion_temp_c),
    })),
  };
}

function ProfileEditor({
  workspaceId,
  canWrite,
  labels,
  profile,
  onCreate,
  onSaved,
  onDeleted,
  onCancel,
}: {
  workspaceId: string;
  canWrite: boolean;
  labels: MashScreenLabels;
  profile: MashProfile | null;
  onCreate: (body: MashProfileCreate) => Promise<MashProfile>;
  onSaved: (profile: MashProfile) => void;
  onDeleted: (id: string) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [draft, setDraft] = useState<Draft>(() =>
    profile ? draftFromProfile(profile) : emptyDraft(),
  );
  const [status, setStatus] = useState<'idle' | 'saving' | 'deleting' | 'error'>('idle');
  const mutatingRef = useRef(false);

  function updateStep(index: number, patch: Partial<Draft['steps'][number]>) {
    setDraft((current) => ({
      ...current,
      steps: current.steps.map((step, position) =>
        position === index ? { ...step, ...patch } : step,
      ),
    }));
  }

  function moveStep(index: number, offset: -1 | 1) {
    const target = index + offset;
    setDraft((current) => {
      if (target < 0 || target >= current.steps.length) return current;
      const steps = [...current.steps];
      const [step] = steps.splice(index, 1);
      if (!step) return current;
      steps.splice(target, 0, step);
      return { ...current, steps };
    });
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || mutatingRef.current) return;
    mutatingRef.current = true;
    setStatus('saving');
    try {
      const body = payloadFromDraft(draft);
      const saved = profile
        ? await updateMashProfile(workspaceId, profile, body)
        : await onCreate(body);
      onSaved(saved);
    } catch {
      setStatus('error');
    } finally {
      mutatingRef.current = false;
    }
  }

  async function remove() {
    if (!profile || !canWrite || mutatingRef.current) return;
    mutatingRef.current = true;
    setStatus('deleting');
    try {
      await deleteMashProfile(workspaceId, profile);
      onDeleted(profile.id);
    } catch {
      setStatus('error');
    } finally {
      mutatingRef.current = false;
    }
  }

  return (
    <form className="mash-editor" onSubmit={(event) => void save(event)}>
      {!canWrite && <p className="mash-read-only">{labels.readOnly}</p>}
      <fieldset disabled={!canWrite || status === 'saving' || status === 'deleting'}>
        <div className="mash-editor__fields">
          <label>
            {labels.name}
            <input
              value={draft.name}
              required
              maxLength={200}
              onChange={(event) => setDraft({ ...draft, name: event.target.value })}
            />
          </label>
          <label className="mash-editor__biab">
            <input
              type="checkbox"
              checked={draft.biab}
              onChange={(event) => setDraft({ ...draft, biab: event.target.checked })}
            />
            {labels.biab}
          </label>
          <label>
            {labels.grainTemperature}
            <input
              type="number"
              step="any"
              value={draft.grain_temp_c}
              onChange={(event) => setDraft({ ...draft, grain_temp_c: event.target.value })}
            />
          </label>
          <label>
            {labels.spargeTemperature}
            <input
              type="number"
              step="any"
              value={draft.sparge_temp_c}
              onChange={(event) => setDraft({ ...draft, sparge_temp_c: event.target.value })}
            />
          </label>
          <label>
            {labels.targetPh}
            <input
              type="number"
              min="0"
              max="14"
              step="any"
              value={draft.target_ph}
              onChange={(event) => setDraft({ ...draft, target_ph: event.target.value })}
            />
          </label>
          <label className="mash-editor__wide">
            {labels.notes}
            <textarea
              value={draft.notes}
              onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
            />
          </label>
        </div>

        <section aria-labelledby={`${id}-steps`}>
          <h2 id={`${id}-steps`}>{labels.steps}</h2>
          <div className="mash-steps">
            {draft.steps.map((step, index) => (
              <fieldset className="mash-step" key={index}>
                <legend>{index + 1}</legend>
                <label>
                  {labels.stepName}
                  <input
                    maxLength={200}
                    value={step.name}
                    onChange={(event) => updateStep(index, { name: event.target.value })}
                  />
                </label>
                <label>
                  {labels.kind}
                  <select
                    value={step.kind}
                    onChange={(event) =>
                      updateStep(index, { kind: event.target.value as MashStep['kind'] })
                    }
                  >
                    {Object.entries(labels.kinds).map(([value, label]) => (
                      <option value={value} key={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {labels.temperature}
                  <input
                    type="number"
                    step="any"
                    required
                    value={step.temp_c}
                    onChange={(event) => updateStep(index, { temp_c: event.target.value })}
                  />
                </label>
                <label>
                  {labels.duration}
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={step.time_min}
                    onChange={(event) => updateStep(index, { time_min: event.target.value })}
                  />
                </label>
                <label>
                  {labels.ramp}
                  <input
                    type="number"
                    min="0"
                    step="any"
                    required
                    value={step.ramp_min}
                    onChange={(event) => updateStep(index, { ramp_min: event.target.value })}
                  />
                </label>
                <label>
                  {labels.infusionVolume}
                  <input
                    type="number"
                    min="0"
                    step="any"
                    value={step.infusion_l}
                    onChange={(event) => updateStep(index, { infusion_l: event.target.value })}
                  />
                </label>
                <label>
                  {labels.infusionTemperature}
                  <input
                    type="number"
                    step="any"
                    value={step.infusion_temp_c}
                    onChange={(event) => updateStep(index, { infusion_temp_c: event.target.value })}
                  />
                </label>
                <button
                  type="button"
                  disabled={draft.steps.length === 1}
                  onClick={() =>
                    setDraft({
                      ...draft,
                      steps: draft.steps.filter((_step, position) => position !== index),
                    })
                  }
                >
                  {labels.removeStep}
                </button>
                <button type="button" disabled={index === 0} onClick={() => moveStep(index, -1)}>
                  {labels.moveStepUp}
                </button>
                <button
                  type="button"
                  disabled={index === draft.steps.length - 1}
                  onClick={() => moveStep(index, 1)}
                >
                  {labels.moveStepDown}
                </button>
              </fieldset>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setDraft({ ...draft, steps: [...draft.steps, emptyStep()] })}
          >
            {labels.addStep}
          </button>
        </section>
      </fieldset>

      {status === 'error' && <p role="alert">{labels.error}</p>}
      <div className="mash-editor__actions">
        <button type="submit" disabled={!canWrite || status === 'saving' || status === 'deleting'}>
          {status === 'saving' ? labels.saving : labels.save}
        </button>
        {profile && (
          <button
            type="button"
            disabled={!canWrite || status === 'saving' || status === 'deleting'}
            onClick={() => void remove()}
          >
            {status === 'deleting' ? labels.deleting : labels.delete}
          </button>
        )}
        <button type="button" disabled={status !== 'idle' && status !== 'error'} onClick={onCancel}>
          {labels.cancel}
        </button>
      </div>
    </form>
  );
}

export function MashScreen(props: MashScreenProps) {
  return <MashScreenForWorkspace key={props.workspaceId} {...props} />;
}

function MashScreenForWorkspace({
  workspaceId,
  canWrite,
  labels,
  locale = resolveLocale(),
}: MashScreenProps) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [selected, setSelected] = useState<MashProfile | null>(null);
  const [editing, setEditing] = useState(false);
  const [reload, setReload] = useState(0);
  const [more, setMore] = useState<'idle' | 'loading' | 'error'>('idle');
  const moreController = useRef<AbortController | null>(null);
  // Held by the host, not the editor, so an unresolved create survives Cancel and reopen.
  const createIntent = useRef<CreateIntent | null>(null);
  const createInFlight = useRef(false);

  function createProfile(body: MashProfileCreate): Promise<MashProfile> {
    const pending = createIntent.current;
    if (createInFlight.current) {
      return Promise.reject(new Error('Mash create is already in flight'));
    }
    if (pending && JSON.stringify(pending.payload) !== JSON.stringify(body)) {
      return Promise.reject(
        new Error('Mash create outcome is unconfirmed; restore the sent values to retry'),
      );
    }
    const intent = pending ?? { payload: body, idempotencyKey: crypto.randomUUID() };
    createIntent.current = intent;
    createInFlight.current = true;
    return createMashProfile(workspaceId, intent.payload, intent.idempotencyKey).then(
      (saved) => {
        createIntent.current = null;
        createInFlight.current = false;
        return saved;
      },
      (error: unknown) => {
        if (isConfirmedRejection(error)) createIntent.current = null;
        createInFlight.current = false;
        throw error;
      },
    );
  }

  useEffect(() => {
    moreController.current?.abort();
    const controller = new AbortController();
    listMashProfiles(workspaceId, {}, controller.signal).then(
      (page) => {
        if (!controller.signal.aborted) {
          setState({ kind: 'ready', profiles: page.items, nextCursor: page.next_cursor });
        }
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      },
    );
    return () => {
      controller.abort();
      moreController.current?.abort();
    };
  }, [workspaceId, reload]);

  function loadMore() {
    if (state.kind !== 'ready' || !state.nextCursor || more === 'loading') return;
    const cursor = state.nextCursor;
    const request = new AbortController();
    moreController.current?.abort();
    moreController.current = request;
    setMore('loading');
    listMashProfiles(workspaceId, { cursor }, request.signal).then(
      (page) => {
        if (request.signal.aborted) return;
        setState((current) => {
          if (current.kind !== 'ready' || current.nextCursor !== cursor) return current;
          const profiles = new Map(current.profiles.map((profile) => [profile.id, profile]));
          for (const profile of page.items) {
            if (!profiles.has(profile.id)) profiles.set(profile.id, profile);
          }
          return {
            kind: 'ready',
            profiles: [...profiles.values()],
            nextCursor: page.next_cursor === cursor ? null : page.next_cursor,
          };
        });
        setMore('idle');
      },
      () => {
        if (!request.signal.aborted) setMore('error');
      },
    );
  }

  if (state.kind === 'error') {
    return (
      <StateView
        kind="error"
        title={labels.error}
        action={
          <Button
            variant="secondary"
            onPress={() => {
              setState({ kind: 'loading' });
              setReload((value) => value + 1);
            }}
          >
            {labels.retry}
          </Button>
        }
      />
    );
  }

  if (state.kind === 'loading') {
    return <StateView kind="loading" title={labels.loading} />;
  }

  // The unit names follow the locale. The values are the stored values, without conversion.
  const celsius = new Intl.NumberFormat(locale, { style: 'unit', unit: 'celsius' });
  const minutes = new Intl.NumberFormat(locale, { style: 'unit', unit: 'minute' });

  return (
    <section className="mash-screen" data-testid="mash-screen">
      <header className="mash-screen__header">
        <h1>{labels.title}</h1>
        <button
          type="button"
          disabled={!canWrite}
          onClick={() => {
            setSelected(null);
            setEditing(true);
          }}
        >
          {labels.newProfile}
        </button>
      </header>
      <div className="mash-screen__layout">
        <section className="mash-profile-list" aria-label={labels.profiles}>
          {state.profiles.length === 0 ? (
            <StateView kind="empty" title={labels.empty} />
          ) : (
            <ul>
              {state.profiles.map((profile) => (
                <li key={profile.id}>
                  <button
                    type="button"
                    aria-pressed={selected?.id === profile.id}
                    onClick={() => {
                      setSelected(profile);
                      setEditing(false);
                    }}
                  >
                    {profile.name ?? profile.id}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {state.nextCursor && (
            <button type="button" disabled={more === 'loading'} onClick={loadMore}>
              {more === 'error' ? labels.retry : labels.loadMore}
            </button>
          )}
          {more === 'loading' && <p role="status">{labels.loading}</p>}
          {more === 'error' && <p role="alert">{labels.error}</p>}
        </section>
        <section aria-label={labels.edit}>
          {editing ? (
            <ProfileEditor
              workspaceId={workspaceId}
              canWrite={canWrite}
              labels={labels}
              profile={selected}
              onCreate={createProfile}
              onSaved={(saved) => {
                setState((current) =>
                  current.kind === 'ready'
                    ? {
                        ...current,
                        profiles: [
                          saved,
                          ...current.profiles.filter((item) => item.id !== saved.id),
                        ],
                      }
                    : current,
                );
                setSelected(saved);
                setEditing(false);
              }}
              onDeleted={(id) => {
                setState((current) =>
                  current.kind === 'ready'
                    ? {
                        ...current,
                        profiles: current.profiles.filter((item) => item.id !== id),
                      }
                    : current,
                );
                setSelected(null);
                setEditing(false);
              }}
              onCancel={() => setEditing(false)}
            />
          ) : selected ? (
            <div className="mash-profile-detail">
              <h2>{selected.name ?? selected.id}</h2>
              {selected.notes && <p>{selected.notes}</p>}
              {(selected.steps ?? []).length === 0 && labels.emptySteps && (
                <p>{labels.emptySteps}</p>
              )}
              <ol>
                {(selected.steps ?? []).map((step, index) => (
                  <li key={index}>
                    <strong>{step.name ?? `${index + 1}`}</strong>
                    <span>
                      {labels.kinds[step.kind]} · {celsius.format(step.temp_c)} ·{' '}
                      {minutes.format(step.time_min)}
                    </span>
                  </li>
                ))}
              </ol>
              <button type="button" disabled={!canWrite} onClick={() => setEditing(true)}>
                {labels.edit}
              </button>
            </div>
          ) : (
            <StateView kind="empty" title={labels.empty} />
          )}
        </section>
      </div>
      {labels.starter && (
        <YeastStarter workspaceId={workspaceId} labels={labels.starter} locale={locale} />
      )}
    </section>
  );
}
