import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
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
import {
  Form,
  Heading,
  Input,
  Label,
  List,
  ListItem,
  Option,
  SelectBox,
  TextArea,
} from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

export interface WaterProfilesProps {
  workspaceId: string;
  canWrite: boolean;
  labels: WaterProfileText;
  sourceDocumentId?: string | null;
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
  sourceDocumentId,
  onSelect,
  onWorkspaceStale,
}: WaterProfilesProps) {
  const id = useId();
  const [load, setLoad] = useState<LoadState>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState<WaterProfile | 'create' | null>(null);
  const [writeDenied, setWriteDenied] = useState(false);
  const previousCanWrite = useRef(canWrite);

  useEffect(() => {
    const controller = new AbortController();
    const loadPages = async () => {
      try {
        const profiles = new Map<string, WaterProfile>();
        let cursor: string | null = null;
        while (!controller.signal.aborted) {
          const result = await listWaterProfiles(workspaceId, controller.signal, cursor);
          for (const profile of result.items) profiles.set(profile.id, profile);
          if (!result.next_cursor || result.next_cursor === cursor) break;
          cursor = result.next_cursor;
        }
        if (!controller.signal.aborted) {
          setLoad({ kind: 'ready', profiles: [...profiles.values()] });
        }
      } catch (error: unknown) {
        if (controller.signal.aborted) return;
        if (error instanceof ApiError) {
          if (error.status === 403) {
            setLoad({ kind: error.code === 'entitlement_required' ? 'readOnly' : 'denied' });
          } else if (error.status === 412) {
            setLoad({ kind: 'stale' });
          } else {
            setLoad({ kind: 'error' });
          }
        } else {
          setLoad({ kind: 'error' });
        }
      }
    };
    void loadPages();
    return () => controller.abort();
  }, [workspaceId, attempt]);

  function reload() {
    setEditing(null);
    setLoad({ kind: 'loading' });
    setAttempt((value) => value + 1);
  }

  useEffect(() => {
    if (!previousCanWrite.current && canWrite) {
      setWriteDenied(false);
    }
    previousCanWrite.current = canWrite;
  }, [canWrite]);

  return (
    <section className="water-profiles" aria-labelledby={`${id}-title`}>
      <Heading level={1} id={`${id}-title`}>
        {labels.title}
      </Heading>
      {load.kind === 'loading' && <StateView kind="loading" title={labels.loading} />}
      {load.kind === 'error' && (
        <StateView
          kind="error"
          title={labels.loadError}
          action={
            <Button variant="secondary" type="button" onClick={reload}>
              {labels.retry}
            </Button>
          }
        />
      )}
      {load.kind === 'stale' && (
        <Callout
          tone="warning"
          title={labels.stale}
          action={
            <>
              <Button variant="secondary" type="button" onClick={reload}>
                {labels.retry}
              </Button>
              <Button variant="secondary" type="button" onClick={onWorkspaceStale}>
                {labels.changeWorkspace}
              </Button>
            </>
          }
        />
      )}
      {(load.kind === 'denied' || load.kind === 'readOnly') && (
        <Callout tone="warning" title={load.kind === 'denied' ? labels.denied : labels.readOnly} />
      )}
      {load.kind === 'ready' && (
        <>
          {!canWrite && <Callout tone="warning" title={labels.readOnly} />}
          {writeDenied && <Callout tone="warning" title={labels.denied} />}
          {editing ? (
            <WaterProfileForm
              workspaceId={workspaceId}
              canWrite={canWrite}
              profile={editing === 'create' ? null : editing}
              sourceDocumentId={sourceDocumentId}
              labels={labels}
              onSaved={(profile) => {
                reload();
                onSelect(profile);
              }}
              onCancel={() => setEditing(null)}
              onStale={reload}
              onDenied={() => {
                setEditing(null);
                setWriteDenied(true);
              }}
            />
          ) : (
            <>
              {canWrite && !writeDenied && (
                <Button variant="secondary" type="button" onClick={() => setEditing('create')}>
                  {labels.create}
                </Button>
              )}
              {load.profiles.length === 0 ? (
                <StateView kind="empty" title={labels.empty} />
              ) : (
                <List className="water-profiles__list">
                  {load.profiles.map((profile) => (
                    <ListItem key={profile.id}>
                      <strong>{profile.name}</strong>
                      <span>{profile.kind === 'source' ? labels.source : labels.target}</span>
                      <Button variant="secondary" type="button" onClick={() => onSelect(profile)}>
                        {labels.select}
                      </Button>
                      {canWrite && !writeDenied && (
                        <Button
                          variant="secondary"
                          type="button"
                          onClick={() => setEditing(profile)}
                        >
                          {labels.edit}
                        </Button>
                      )}
                    </ListItem>
                  ))}
                </List>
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
  canWrite,
  profile,
  sourceDocumentId,
  labels,
  onSaved,
  onCancel,
  onStale,
  onDenied,
}: {
  workspaceId: string;
  canWrite: boolean;
  profile: WaterProfile | null;
  sourceDocumentId?: string | null;
  labels: WaterProfileText;
  onSaved: (profile: WaterProfile) => void;
  onCancel: () => void;
  onStale: () => void;
  onDenied: () => void;
}) {
  const id = useId();
  const mounted = useRef(true);
  const inFlight = useRef(false);
  const createIntent = useRef<{ key: string; body: WaterProfileCreate } | null>(null);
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
  const [notes, setNotes] = useState(profile?.notes ?? '');
  const [issues, setIssues] = useState<ApiFieldIssue[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [terminalWriteState, setTerminalWriteState] = useState<'denied' | 'stale' | null>(null);
  const terminalWriteRef = useRef<'denied' | 'stale' | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!canWrite) onCancel();
  }, [canWrite, onCancel]);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!canWrite || inFlight.current || terminalWriteRef.current) return;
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
    inFlight.current = true;
    setBusy(true);
    const optionalNumber = (field: (typeof numericFields)[number]): number | undefined =>
      typeof numbers[field] === 'number' ? numbers[field] : undefined;
    const hostSourceDocumentId = sourceDocumentId ?? profile?.source_document_id ?? null;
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
        source_document_id: hostSourceDocumentId,
        notes: notes.trim() || null,
      };
      promise = updateWaterProfile(workspaceId, profile.id, body, profile.version);
    } else {
      const body = Object.freeze({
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
        source_document_id: hostSourceDocumentId,
        notes: notes.trim() || null,
      } satisfies WaterProfileCreate) as WaterProfileCreate;
      const bodyKey = JSON.stringify(body);
      if (!createIntent.current || createIntent.current.key === '') {
        createIntent.current = {
          key: crypto.randomUUID(),
          body,
        };
      } else if (JSON.stringify(createIntent.current.body) !== bodyKey) {
        createIntent.current = {
          key: crypto.randomUUID(),
          body,
        };
      }
      promise = createWaterProfile(
        workspaceId,
        createIntent.current.body,
        createIntent.current.key,
      );
    }
    promise.then(
      (saved) => {
        inFlight.current = false;
        if (!mounted.current || !canWrite) return;
        if (!profile) createIntent.current = null;
        setBusy(false);
        onSaved(saved);
      },
      (caught: unknown) => {
        inFlight.current = false;
        if (!mounted.current || !canWrite) return;
        setBusy(false);
        if (caught instanceof StaleVersionError) {
          terminalWriteRef.current = 'stale';
          setTerminalWriteState('stale');
          setError(labels.staleSave);
          onStale();
        } else if (caught instanceof ApiError) {
          if (caught.status === 403) {
            terminalWriteRef.current = 'denied';
            setTerminalWriteState('denied');
            setError(labels.denied);
            onDenied();
          } else if (caught.status === 409) setError(labels.inProgress);
          else if (caught.errors.length) setIssues(caught.errors);
          else if (caught.status === 422) setError(labels.idempotencyConflict);
          else setError(labels.error);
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
        <Label htmlFor={inputId}>{label}</Label>
        <Input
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
    <Form className="water-profiles__form" onSubmit={submit}>
      <div>
        <Label htmlFor={`${id}-name`}>{labels.name}</Label>
        <Input
          id={`${id}-name`}
          value={name}
          maxLength={200}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <div>
        <Label htmlFor={`${id}-kind`}>{labels.kind}</Label>
        <SelectBox
          id={`${id}-kind`}
          value={kind}
          onChange={(event) => setKind(event.target.value as 'source' | 'target')}
        >
          <Option value="source">{labels.source}</Option>
          <Option value="target">{labels.target}</Option>
        </SelectBox>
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
        <Label htmlFor={`${id}-notes`}>{labels.notes}</Label>
        <TextArea
          id={`${id}-notes`}
          value={notes}
          onChange={(event) => setNotes(event.target.value)}
        />
      </div>
      {error && <Callout tone="warning" title={error} />}
      {issues.length > 0 && (
        <Callout tone="warning" title={labels.validation}>
          {issues.map((issue) => (
            <span key={`${issue.field}-${issue.code}`}>{labels.invalidValues}</span>
          ))}
        </Callout>
      )}
      <Button variant="primary" type="submit" isDisabled={busy || terminalWriteState !== null}>
        {busy ? labels.save : labels.save}
      </Button>
      <Button variant="secondary" type="button" onClick={onCancel}>
        {labels.cancel}
      </Button>
    </Form>
  );
}
