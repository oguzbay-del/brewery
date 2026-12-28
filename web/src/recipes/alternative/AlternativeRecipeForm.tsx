import { useId, useRef, useState, type FormEvent } from 'react';
import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { ApiError } from '../../api/errors';
import { Callout, StateView } from '../../kit';
import { createRecipe, newIdempotencyKey } from '../draft/api';
import './alternative-recipe.css';
import { Form, Heading, Input, Label, Option, SelectBox } from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

const kinds = ['mead', 'cider', 'seltzer'] as const;

type AlternativeKind = (typeof kinds)[number];
type Recipe = components['schemas']['Recipe'];

export interface AlternativeRecipeLabels {
  title: string;
  description: string;
  name: string;
  kind: string;
  kinds: Record<AlternativeKind, string>;
  batchVolume: string;
  efficiency: string;
  targetGravity: string;
  create: string;
  creating: string;
  invalidForm: string;
  denied: string;
  readOnly: string;
  error: string;
  created: string;
}

export interface AlternativeRecipeFormProps {
  workspaceId: string;
  canWrite: boolean;
  labels: AlternativeRecipeLabels;
  onCreated: (recipe: Recipe) => void;
}

interface CreateIntent {
  signature: string;
  idempotencyKey: string;
}

function positiveNumber(value: string): number | null {
  if (value.trim() === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export function AlternativeRecipeForm({
  workspaceId,
  canWrite,
  labels,
  onCreated,
}: AlternativeRecipeFormProps) {
  const id = useId();
  const intent = useRef<CreateIntent | null>(null);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AlternativeKind>('mead');
  const [batchVolume, setBatchVolume] = useState('');
  const [efficiency, setEfficiency] = useState('');
  const [targetGravity, setTargetGravity] = useState('');
  const [state, setState] = useState<
    'idle' | 'invalid' | 'submitting' | 'error' | 'denied' | 'created'
  >('idle');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canWrite || state === 'submitting') return;

    const volume = positiveNumber(batchVolume);
    const efficiencyValue = positiveNumber(efficiency);
    const gravity = targetGravity.trim() === '' ? undefined : positiveNumber(targetGravity);
    if (
      name.trim() === '' ||
      volume === null ||
      efficiencyValue === null ||
      efficiencyValue > 100 ||
      gravity === null
    ) {
      setState('invalid');
      return;
    }

    const version = {
      kind,
      batch_volume_l: volume,
      efficiency_pct: efficiencyValue,
      ...(gravity === undefined ? {} : { target_og_sg: gravity }),
    };
    const signature = JSON.stringify([workspaceId, name.trim(), version]);
    try {
      if (intent.current?.signature !== signature) {
        intent.current = { signature, idempotencyKey: newIdempotencyKey() };
      }
    } catch {
      setState('error');
      return;
    }

    setState('submitting');
    try {
      const recipe = await createRecipe(
        workspaceId,
        { name: name.trim(), version },
        intent.current.idempotencyKey,
      );
      intent.current = null;
      setState('created');
      setName('');
      onCreated(recipe);
    } catch (error: unknown) {
      setState(error instanceof ApiError && error.status === 403 ? 'denied' : 'error');
    }
  }

  return (
    <section className="alternative-recipe" aria-labelledby={`${id}-title`}>
      <header>
        <Heading level={1} id={`${id}-title`}>
          {labels.title}
        </Heading>
        <p>{labels.description}</p>
      </header>
      {!canWrite && <Callout tone="warning" title={labels.readOnly} />}
      {state === 'invalid' && <StateView kind="error" title={labels.invalidForm} />}
      {state === 'denied' && <Callout tone="warning" title={labels.denied} />}
      {state === 'error' && <StateView kind="error" title={labels.error} />}
      {state === 'created' && <p role="status">{labels.created}</p>}
      <Form
        onSubmit={submit}
        onChange={() => {
          setState((current) =>
            current === 'created' || current === 'invalid' ? 'idle' : current,
          );
        }}
      >
        <Label htmlFor={`${id}-name`}>{labels.name}</Label>
        <Input
          id={`${id}-name`}
          value={name}
          maxLength={200}
          disabled={!canWrite || state === 'submitting'}
          onChange={(event) => setName(event.target.value)}
        />
        <Label htmlFor={`${id}-kind`}>{labels.kind}</Label>
        <SelectBox
          id={`${id}-kind`}
          value={kind}
          disabled={!canWrite || state === 'submitting'}
          onChange={(event) => setKind(event.target.value as AlternativeKind)}
        >
          {kinds.map((value) => (
            <Option key={value} value={value}>
              {labels.kinds[value]}
            </Option>
          ))}
        </SelectBox>
        <Label htmlFor={`${id}-volume`}>{labels.batchVolume}</Label>
        <Input
          id={`${id}-volume`}
          type="number"
          min="0"
          step="any"
          inputMode="decimal"
          value={batchVolume}
          disabled={!canWrite || state === 'submitting'}
          onChange={(event) => setBatchVolume(event.target.value)}
        />
        <Label htmlFor={`${id}-efficiency`}>{labels.efficiency}</Label>
        <Input
          id={`${id}-efficiency`}
          type="number"
          min="0"
          max="100"
          step="any"
          value={efficiency}
          disabled={!canWrite || state === 'submitting'}
          onChange={(event) => setEfficiency(event.target.value)}
        />
        <Label htmlFor={`${id}-gravity`}>{labels.targetGravity}</Label>
        <Input
          id={`${id}-gravity`}
          type="number"
          min="0"
          step="0.001"
          inputMode="decimal"
          value={targetGravity}
          disabled={!canWrite || state === 'submitting'}
          onChange={(event) => setTargetGravity(event.target.value)}
        />
        <Button variant="primary" type="submit" isDisabled={!canWrite || state === 'submitting'}>
          {state === 'submitting' ? labels.creating : labels.create}
        </Button>
      </Form>
    </section>
  );
}
