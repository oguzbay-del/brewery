import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ApiError } from '../../api/errors';
import { E27Screen, type E27ScreenState, type E27Step } from './E27Screen';
import {
  createFermentationProfile,
  getFermentationProfile,
  updateFermentationProfile,
  type FermentationProfile,
  type FermentationProfilePatch,
  type FermentationStep,
} from './api';
import { e27Text } from './text';
import { Button } from '../../kit/Button/Button';

export interface E27RouteProps {
  workspaceId: string;
  /** Omit to create a profile. */
  profileId?: string;
  /** Permission `settings.equipment`. Without it the form is read only. */
  canWrite?: boolean;
  onSaved?: (profile: FermentationProfile) => void;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; profile: FermentationProfile | null }
  | { kind: 'failed'; status: number | null };

interface DraftStep extends E27Step {
  rampMin?: number;
}

function toDraft(steps: FermentationStep[], nextId: () => string): DraftStep[] {
  return steps.map((step) => ({
    id: nextId(),
    name: step.name ?? '',
    temperature: step.temp_c,
    durationMin: step.duration_min,
    rampMin: step.ramp_min,
  }));
}

function toWire(steps: DraftStep[]): FermentationStep[] {
  return steps.map((step) => ({
    name: step.name,
    temp_c: step.temperature as number,
    duration_min: step.durationMin as number,
    ...(step.rampMin === undefined ? {} : { ramp_min: step.rampMin }),
  }));
}

export function E27Route(props: E27RouteProps) {
  return <E27Editor key={JSON.stringify([props.workspaceId, props.profileId])} {...props} />;
}

function E27Editor({ workspaceId, profileId, canWrite = true, onSaved }: E27RouteProps) {
  const text = e27Text();
  const counter = useRef(0);
  const nextId = useCallback(() => `step-${(counter.current += 1)}`, []);
  const [load, setLoad] = useState<Load>(
    profileId ? { kind: 'loading' } : { kind: 'ready', profile: null },
  );
  const [attempt, setAttempt] = useState(0);
  const [name, setName] = useState('');
  const [steps, setSteps] = useState<DraftStep[]>([]);
  const [nameError, setNameError] = useState<string>();
  const [formError, setFormError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [isSaving, setIsSaving] = useState(false);
  const idempotencyKey = useRef<string>(crypto.randomUUID());

  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    if (!profileId) return;
    const controller = new AbortController();
    getFermentationProfile(workspaceId, profileId, controller.signal)
      .then((profile) => {
        if (controller.signal.aborted) return;
        setName(profile.name ?? '');
        setSteps(toDraft(profile.steps ?? [], nextId));
        setLoad({ kind: 'ready', profile });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      });
    return () => controller.abort();
  }, [workspaceId, profileId, attempt, nextId]);

  const retry = useCallback(() => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const onSave = useCallback(() => {
    setNotice(undefined);
    setFormError(undefined);
    setNameError(undefined);
    const trimmed = name.trim();
    if (!trimmed) {
      setNameError(text.nameRequired);
      return;
    }
    if (steps.some((step) => step.temperature === null || step.durationMin === null)) {
      setFormError(text.stepIncomplete);
      return;
    }
    const current = load.kind === 'ready' ? load.profile : null;
    // After a create the route has no `profileId` prop; the new profile is the update target.
    const targetId = profileId ?? current?.id;
    setIsSaving(true);
    let request: Promise<FermentationProfile>;
    if (targetId && current) {
      const patch: FermentationProfilePatch = {};
      if (trimmed !== (current.name ?? '')) patch.name = trimmed;
      const wire = toWire(steps);
      if (JSON.stringify(wire) !== JSON.stringify(current.steps ?? [])) patch.steps = wire;
      if (Object.keys(patch).length === 0) {
        setIsSaving(false);
        setNotice(text.saved);
        return;
      }
      request = updateFermentationProfile(workspaceId, targetId, patch, current.version);
    } else {
      request = createFermentationProfile(
        workspaceId,
        { name: trimmed, steps: toWire(steps) },
        idempotencyKey.current,
      );
    }
    request
      .then((saved) => {
        if (!mounted.current) return;
        setLoad({ kind: 'ready', profile: saved });
        setNotice(text.saved);
        idempotencyKey.current = crypto.randomUUID();
        onSaved?.(saved);
      })
      .catch((error: unknown) => {
        if (!mounted.current) return;
        const status = error instanceof ApiError ? error.status : null;
        if (status === 403) setFormError(text.saveForbidden);
        else if (status === 409 || status === 412) setFormError(text.conflict);
        else if (error instanceof ApiError && error.errors.some((issue) => issue.field === '/name'))
          setNameError(text.nameRequired);
        else setFormError(text.saveError);
      })
      .finally(() => {
        if (mounted.current) setIsSaving(false);
      });
  }, [name, steps, load, profileId, workspaceId, onSaved, text]);

  let state: E27ScreenState | undefined;
  if (load.kind === 'loading') state = { kind: 'loading', title: text.loading };
  else if (load.kind === 'failed') {
    state =
      load.status === 403
        ? { kind: 'forbidden', title: text.forbiddenTitle }
        : {
            kind: 'error',
            title: text.errorTitle,
            action: (
              <Button variant="secondary" type="button" onClick={retry}>
                {text.retry}
              </Button>
            ),
          };
  }

  return (
    <E27Screen
      title={profileId ? text.editTitle : text.createTitle}
      description={text.description}
      state={state}
      nameLabel={text.name}
      name={name}
      onNameChange={(value) => {
        setName(value);
        setNameError(undefined);
      }}
      nameError={nameError}
      stepsLegend={text.steps}
      stepNameLabel={text.stepName}
      temperatureLabel={text.temperature}
      temperatureUnit={text.temperatureUnit}
      durationLabel={text.duration}
      durationUnit={text.durationUnit}
      steps={steps}
      onStepChange={(id, patch) =>
        setSteps((list) => list.map((step) => (step.id === id ? { ...step, ...patch } : step)))
      }
      addStepLabel={text.addStep}
      onAddStep={() =>
        setSteps((list) => [
          ...list,
          { id: nextId(), name: '', temperature: null, durationMin: null },
        ])
      }
      removeStepLabel={() => text.removeStep}
      onRemoveStep={(id) => setSteps((list) => list.filter((step) => step.id !== id))}
      saveLabel={text.save}
      onSave={onSave}
      isSaving={isSaving}
      formError={formError}
      notice={notice}
      isReadOnly={!canWrite}
    />
  );
}
