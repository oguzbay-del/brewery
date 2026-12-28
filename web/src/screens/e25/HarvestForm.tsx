import { useRef, useState } from 'react';
import { newUuid } from '../../api/client';
import { ApiError } from '../../api/errors';
import { useLocale } from '../../i18n/locale';
import { useTranslate } from '../../i18n/useText';
import { Button, Callout, NumberField, SelectField, TextField } from '../../kit';
import { createYeastHarvest, type NewYeastHarvest, type YeastHarvest } from './api';
import type { YeastData } from './data';
import { Form, Heading, Input, Label } from '../../kit/Elements/Elements';

/** Select value of "let the server decide". */
const AUTO = 'auto';

export interface HarvestFormProps {
  workspaceId: string;
  data: YeastData;
  /** The batch of the link, if there is one. */
  batchId?: string;
  canWrite: boolean;
  /** Label of one harvest in the parent list. */
  harvestLabel: (harvest: YeastHarvest) => string;
  onSaved: () => void;
}

/** `YYYY-MM-DDTHH:mm` in local time, the value of a `datetime-local` input. */
function localNow(): string {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

/** Text key of the reason that the server gave. */
function errorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'ui.yeast.save_error';
  const [issue] = error.errors;
  if (issue?.code === 'business_only') return 'ui.yeast.business_body';
  if (issue?.code === 'invalid_state') return 'ui.yeast.error_stage';
  if (issue?.code === 'yeast_ambiguous') return 'ui.yeast.error_choose_yeast';
  if (issue?.field === '/harvested_at') return 'ui.yeast.error_time';
  if (issue?.field === '/strain_id') return 'ui.yeast.error_strain';
  if (issue?.field === '/parent_harvest_id') return 'ui.yeast.error_parent';
  return 'ui.yeast.save_error';
}

export function HarvestForm({
  workspaceId,
  data,
  batchId,
  canWrite,
  harvestLabel,
  onSaved,
}: HarvestFormProps) {
  const translate = useTranslate();
  const locale = useLocale();
  // The server refuses a planned or cancelled batch, so the list leaves them out.
  const batches = data.batches.filter(
    (batch) => batch.stage !== 'planned' && batch.stage !== 'cancelled',
  );
  const [batch, setBatch] = useState(batches.some((item) => item.id === batchId) ? batchId : '');
  const [strain, setStrain] = useState(AUTO);
  const [parent, setParent] = useState(AUTO);
  const [harvestedAt, setHarvestedAt] = useState(localNow);
  const [amount, setAmount] = useState(Number.NaN);
  const [generation, setGeneration] = useState(0);
  const [viability, setViability] = useState(Number.NaN);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'warning'; key: string } | null>(null);
  // A retry of the same harvest keeps its key, so the server records it one time.
  const intent = useRef({ signature: '', key: '' });

  if (!canWrite) return <p role="status">{translate('ui.yeast.read_only')}</p>;

  const parents = data.harvests.filter(
    (harvest) =>
      harvest.generation === generation && (strain === AUTO || harvest.strain_id === strain),
  );

  const submit = async () => {
    if (!batch || !harvestedAt || !(amount > 0)) {
      setMessage({ tone: 'warning', key: 'ui.yeast.required' });
      return;
    }
    const body: NewYeastHarvest = {
      harvested_at: new Date(harvestedAt).toISOString(),
      amount_ml: amount,
      source_generation: generation,
      viability_pct: Number.isNaN(viability) ? null : viability,
      notes: notes.trim() || null,
      strain_id: strain === AUTO ? null : strain,
      parent_harvest_id: parents.some((harvest) => harvest.id === parent) ? parent : null,
    };
    const signature = `${batch}:${JSON.stringify(body)}`;
    if (intent.current.signature !== signature) {
      intent.current = { signature, key: newUuid() };
    }
    setBusy(true);
    setMessage(null);
    try {
      await createYeastHarvest(workspaceId, batch, body, { idempotencyKey: intent.current.key });
      intent.current = { signature: '', key: '' };
      setAmount(Number.NaN);
      setViability(Number.NaN);
      setNotes('');
      setParent(AUTO);
      setMessage({ tone: 'success', key: 'ui.yeast.saved' });
      onSaved();
    } catch (error) {
      setMessage({ tone: 'warning', key: errorKey(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Form
      className="e25-harvest"
      noValidate
      aria-label={translate('ui.yeast.harvest')}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
    >
      <Heading level={2} className="e25-subtitle">
        {translate('ui.yeast.harvest')}
      </Heading>
      <SelectField
        label={translate('ui.yeast.batch')}
        placeholder={translate('ui.yeast.batch_placeholder')}
        value={batch || null}
        onChange={setBatch}
        options={batches.map((item) => ({ value: item.id, label: `${item.code} · ${item.name}` }))}
      />
      <SelectField
        label={translate('ui.yeast.strain')}
        value={strain}
        onChange={setStrain}
        options={[
          { value: AUTO, label: translate('ui.yeast.strain_auto') },
          ...data.yeasts.map((item) => ({ value: item.id, label: item.name })),
        ]}
      />
      <Label className="e25-datetime">
        {translate('ui.yeast.harvested_at')}
        <Input
          type="datetime-local"
          lang={locale}
          value={harvestedAt}
          onChange={(event) => setHarvestedAt(event.target.value)}
        />
      </Label>
      <NumberField
        label={translate('ui.yeast.amount')}
        unit="ml"
        minValue={0}
        value={amount}
        onChange={setAmount}
      />
      <NumberField
        label={translate('ui.yeast.source_generation')}
        minValue={0}
        step={1}
        value={generation}
        onChange={(value) => setGeneration(Number.isNaN(value) ? 0 : value)}
      />
      <SelectField
        label={translate('ui.yeast.parent')}
        value={parents.some((harvest) => harvest.id === parent) ? parent : AUTO}
        onChange={setParent}
        options={[
          { value: AUTO, label: translate('ui.yeast.parent_auto') },
          ...parents.map((harvest) => ({ value: harvest.id, label: harvestLabel(harvest) })),
        ]}
      />
      <NumberField
        label={translate('ui.yeast.viability')}
        minValue={0}
        maxValue={100}
        value={viability}
        onChange={setViability}
      />
      <TextField label={translate('ui.yeast.notes')} value={notes} onChange={setNotes} />
      {message && <Callout tone={message.tone} title={translate(message.key)} />}
      <Button type="submit" isDisabled={busy}>
        {translate('ui.yeast.harvest')}
      </Button>
    </Form>
  );
}
