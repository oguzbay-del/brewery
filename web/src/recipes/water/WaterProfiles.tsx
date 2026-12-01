import { useEffect, useId, useState, type FormEvent } from 'react';
import { ApiError, StaleVersionError, type ApiFieldIssue } from '../../api/errors';
import { Callout, StateView } from '../../kit';
import {
  createWaterProfile,
  listWaterProfiles,
  updateWaterProfile,
  type WaterProfile,
  type WaterProfileCreate,
  type WaterProfilePatch,
} from './api';
import type { WaterProfileText } from './text';
import './water.css';

export interface WaterProfilesProps {
  workspaceId: string;
  canWrite: boolean;
  labels: WaterProfileText;
  onSelect: (profile: WaterProfile) => void;
  onWorkspaceStale: () => void;
}

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; profiles: WaterProfile[] }
  | { kind: 'error' | 'denied' | 'readOnly' | 'stale' };

const numericFields = [
  'calcium_mg_l',
  'magnesium_mg_l',
  'sodium_mg_l',
  'chloride_mg_l',
  'sulfate_mg_l',
  'bicarbonate_mg_l',
  'alkalinity_mg_l',
  'ph',
] as const;

export default function WaterProfiles(props: WaterProfilesProps) {
  return <WaterProfilesInstance key={props.workspaceId} {...props} />;
}

function WaterProfilesInstance({
  workspaceId,
  canWrite,
  labels,
  onSelect,
  onWorkspaceStale,
}: WaterProfilesProps) {
  const id = useId();
  const [load, setLoad] = useState<LoadState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<WaterProfile | 'create' | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    listWaterProfiles(workspaceId, controller.signal).then(
      (result) => {
        if (!controller.signal.aborted) setLoad({ kind: 'ready', profiles: result.items });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError) {
          if (error.status === 403) {
            setLoad({ kind: String(error.code) === 'module_read_only' ? 'readOnly' : 'denied' });
          } else if (error.status === 409 || error.status === 412) {
            setLoad({ kind: 'stale' });
          } else {
            setLoad({ kind: 'error' });
          }
        } else {
          setLoad({ kind: 'error' });
        }
      },
    );
    return () => controller.abort();
  }, [workspaceId, attempt]);

  function reload() {
    setEditing(null);
    setLoad({ kind: 'loading' });
    setAttempt((value) => value + 1);
  }

  return (
    <section className="water-profiles" aria-labelledby={`${id}-title`}>
      <h1 id={`${id}-title`}>{labels.title}</h1>
      {load.kind === 'loading' && <StateView kind="loading" title={labels.loading} />}
      {load.kind === 'error' && (
        <StateView
          kind="error"
          title={labels.loadError}
          action={
            <button type="button" onClick={reload}>
              {labels.retry}
            </button>
          }
        />
      )}
      {load.kind === 'stale' && (
        <Callout
          tone="warning"
          title={labels.stale}
          action={
            <button type="button" onClick={onWorkspaceStale}>
              {labels.changeWorkspace}
            </button>
          }
        />
      )}
      {(load.kind === 'denied' || load.kind === 'readOnly') && (
        <Callout tone="warning" title={load.kind === 'denied' ? labels.denied : labels.readOnly} />
      )}
      {load.kind === 'ready' && (
        <>
          {!canWrite && <Callout tone="warning" title={labels.readOnly} />}
          {editing ? (
            <WaterProfileForm
              workspaceId={workspaceId}
              profile={editing === 'create' ? null : editing}
              labels={labels}
              onSaved={(profile) => {
                reload();
                onSelect(profile);
              }}
              onCancel={() => setEditing(null)}
            />
          ) : (
            <>
              {canWrite && (
                <button type="button" onClick={() => setEditing('create')}>
                  {labels.create}
                </button>
              )}
              {load.profiles.length === 0 ? (
                <StateView kind="empty" title={labels.empty} />
              ) : (
                <ul className="water-profiles__list">
                  {load.profiles.map((profile) => (
                    <li key={profile.id}>
                      <strong>{profile.name}</strong>
                      <span>{profile.kind === 'source' ? labels.source : labels.target}</span>
                      <button type="button" onClick={() => onSelect(profile)}>
                        {labels.select}
                      </button>
                      {canWrite && (
                        <button type="button" onClick={() => setEditing(profile)}>
                          {labels.edit}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

function fieldValue(profile: WaterProfile | null, field: (typeof numericFields)[number]): string {
  const value = profile?.[field];
  return typeof value === 'number' ? String(value) : '';
}

function parseOptionalNumber(value: string): number | null | undefined {
  if (value.trim() === '') return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function WaterProfileForm({
  workspaceId,
  profile,
  labels,
  onSaved,
  onCancel,
}: {
  workspaceId: string;
  profile: WaterProfile | null;
  labels: WaterProfileText;
  onSaved: (profile: WaterProfile) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [name, setName] = useState(profile?.name ?? '');
  const [kind, setKind] = useState<'source' | 'target'>(profile?.kind ?? 'source');
  const [calcium, setCalcium] = useState(fieldValue(profile, 'calcium_mg_l'));
  const [magnesium, setMagnesium] = useState(fieldValue(profile, 'magnesium_mg_l'));
  const [sodium, setSodium] = useState(fieldValue(profile, 'sodium_mg_l'));
  const [chloride, setChloride] = useState(fieldValue(profile, 'chloride_mg_l'));
  const [sulfate, setSulfate] = useState(fieldValue(profile, 'sulfate_mg_l'));
  const [bicarbonate, setBicarbonate] = useState(fieldValue(profile, 'bicarbonate_mg_l'));
  const [alkalinity, setAlkalinity] = useState(fieldValue(profile, 'alkalinity_mg_l'));
  const [ph, setPh] = useState(fieldValue(profile, 'ph'));
  const [sourceDocument, setSourceDocument] = useState(profile?.source_document_id ?? '');
  const [notes, setNotes] = useState(profile?.notes ?? '');
  const [issues, setIssues] = useState<ApiFieldIssue[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function submit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setIssues([]);
    if (!name.trim()) {
      setError(labels.invalidValues);
      return;
    }
    const numbers: Record<string, number | null | undefined> = {
      calcium_mg_l: parseOptionalNumber(calcium),
      magnesium_mg_l: parseOptionalNumber(magnesium),
      sodium_mg_l: parseOptionalNumber(sodium),
      chloride_mg_l: parseOptionalNumber(chloride),
      sulfate_mg_l: parseOptionalNumber(sulfate),
      bicarbonate_mg_l: parseOptionalNumber(bicarbonate),
      alkalinity_mg_l: parseOptionalNumber(alkalinity),
      ph: parseOptionalNumber(ph),
    };
    if (Object.values(numbers).some((value) => value === null)) {
      setError(labels.invalidValues);
      return;
    }
    if (typeof numbers.ph === 'number' && (numbers.ph < 0 || numbers.ph > 14)) {
      setError(labels.invalidValues);
      return;
    }
    if (
      numericFields.some(
        (field) => field !== 'ph' && typeof numbers[field] === 'number' && numbers[field]! < 0,
      )
    ) {
      setError(labels.invalidValues);
      return;
    }
    setBusy(true);
    const optionalNumber = (field: (typeof numericFields)[number]): number | undefined =>
      typeof numbers[field] === 'number' ? numbers[field] : undefined;
    let promise: Promise<WaterProfile>;
    if (profile) {
      const body: WaterProfilePatch = {
        name: name.trim(),
        kind,
        calcium_mg_l: optionalNumber('calcium_mg_l'),
        magnesium_mg_l: optionalNumber('magnesium_mg_l'),
        sodium_mg_l: optionalNumber('sodium_mg_l'),
        chloride_mg_l: optionalNumber('chloride_mg_l'),
        sulfate_mg_l: optionalNumber('sulfate_mg_l'),
        bicarbonate_mg_l: optionalNumber('bicarbonate_mg_l'),
        alkalinity_mg_l: alkalinity.trim() === '' ? null : optionalNumber('alkalinity_mg_l'),
        ph: ph.trim() === '' ? null : optionalNumber('ph'),
        source_document_id: sourceDocument.trim() || null,
        notes: notes.trim() || null,
      };
      promise = updateWaterProfile(workspaceId, profile.id, body, profile.version);
    } else {
      const body: WaterProfileCreate = {
        name: name.trim(),
        kind,
        calcium_mg_l: optionalNumber('calcium_mg_l'),
        magnesium_mg_l: optionalNumber('magnesium_mg_l'),
        sodium_mg_l: optionalNumber('sodium_mg_l'),
        chloride_mg_l: optionalNumber('chloride_mg_l'),
        sulfate_mg_l: optionalNumber('sulfate_mg_l'),
        bicarbonate_mg_l: optionalNumber('bicarbonate_mg_l'),
        alkalinity_mg_l: optionalNumber('alkalinity_mg_l'),
        ph: optionalNumber('ph'),
        source_document_id: sourceDocument.trim() || null,
        notes: notes.trim() || null,
      };
      promise = createWaterProfile(workspaceId, body);
    }
    promise.then(
      (saved) => {
        setBusy(false);
        onSaved(saved);
      },
      (caught: unknown) => {
        setBusy(false);
        if (caught instanceof StaleVersionError) {
          setError(labels.staleSave);
        } else if (caught instanceof ApiError) {
          if (caught.status === 403) setError(labels.denied);
          else if (caught.status === 409) setError(labels.conflict);
          else if (caught.errors.length) setIssues(caught.errors);
          else setError(caught.problem?.title ?? labels.error);
        } else {
          setError(labels.error);
        }
      },
    );
  }

  function numberInput(
    field: (typeof numericFields)[number],
    label: string,
    value: string,
    setValue: (value: string) => void,
  ) {
    const inputId = `${id}-${field}`;
    return (
      <div>
        <label htmlFor={inputId}>{label}</label>
        <input
          id={inputId}
          type="number"
          step="any"
          min="0"
          max={field === 'ph' ? '14' : undefined}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </div>
    );
  }

  return (
    <form className="water-profiles__form" onSubmit={submit}>
      <div>
        <label htmlFor={`${id}-name`}>{labels.name}</label>
        <input
          id={`${id}-name`}
          value={name}
          maxLength={200}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div>
        <label htmlFor={`${id}-kind`}>{labels.kind}</label>
        <select
          id={`${id}-kind`}
          value={kind}
          onChange={(event) => setKind(event.target.value as 'source' | 'target')}
        >
          <option value="source">{labels.source}</option>
          <option value="target">{labels.target}</option>
        </select>
      </div>
      {numberInput('calcium_mg_l', labels.calcium, calcium, setCalcium)}
      {numberInput('magnesium_mg_l', labels.magnesium, magnesium, setMagnesium)}
      {numberInput('sodium_mg_l', labels.sodium, sodium, setSodium)}
      {numberInput('chloride_mg_l', labels.chloride, chloride, setChloride)}
      {numberInput('sulfate_mg_l', labels.sulfate, sulfate, setSulfate)}
      {numberInput('bicarbonate_mg_l', labels.bicarbonate, bicarbonate, setBicarbonate)}
      {numberInput('alkalinity_mg_l', labels.alkalinity, alkalinity, setAlkalinity)}
      {numberInput('ph', labels.ph, ph, setPh)}
      <div>
        <label htmlFor={`${id}-document`}>{labels.sourceDocument}</label>
        <input
          id={`${id}-document`}
          value={sourceDocument}
          onChange={(event) => setSourceDocument(event.target.value)}
        />
      </div>
      <div>
        <label htmlFor={`${id}-notes`}>{labels.notes}</label>
        <textarea
          id={`${id}-notes`}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </div>
      {error && <Callout tone="warning" title={error} />}
      {issues.length > 0 && (
        <Callout tone="warning" title={labels.validation}>
          {issues.map((issue) => (
            <span key={`${issue.field}-${issue.code}`}>
              {issue.field}: {issue.code}
            </span>
          ))}
        </Callout>
      )}
      <button type="submit" disabled={busy}>
        {busy ? labels.save : labels.save}
      </button>
      <button type="button" onClick={onCancel}>
        {labels.cancel}
      </button>
    </form>
  );
}
