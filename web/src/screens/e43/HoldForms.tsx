import { useState } from 'react';
import { useTranslate } from '../../i18n/useText';
import { Button, RadioGroup, SelectField, TextField } from '../../kit';
import { Form, Heading } from '../../kit/Elements/Elements';
import type { DeviationDecision, NewBatchDeviation } from './api';

const SEVERITIES = ['info', 'minor', 'major', 'critical'] as const;

interface FormProps<Body> {
  busy: boolean;
  onSubmit: (body: Body) => void;
  onCancel: () => void;
}

/** The form that opens a manual deviation and puts the batch on hold. */
export function NewDeviationForm({ busy, onSubmit, onCancel }: FormProps<NewBatchDeviation>) {
  const t = useTranslate();
  const [description, setDescription] = useState('');
  const [severity, setSeverity] = useState<string>('minor');
  const [touched, setTouched] = useState(false);
  const invalid = touched && description.trim() === '';

  return (
    <Form
      className="e43-hold-form"
      noValidate
      aria-labelledby="e43-new-title"
      onSubmit={(event) => {
        event.preventDefault();
        setTouched(true);
        if (busy || description.trim() === '') return;
        onSubmit({ description: description.trim(), severity });
      }}
    >
      <Heading level={2} id="e43-new-title">
        {t('ui.e43.new_title')}
      </Heading>
      <p>{t('ui.e43.new_hint')}</p>
      <TextField
        label={t('ui.e43.new_description')}
        errorMessage={invalid ? t('ui.e43.new_description_required') : undefined}
        isInvalid={invalid}
        value={description}
        onChange={setDescription}
        maxLength={4000}
        isDisabled={busy}
        autoFocus
      />
      <SelectField
        label={t('ui.e43.severity')}
        value={severity}
        onChange={setSeverity}
        isDisabled={busy}
        options={SEVERITIES.map((value) => ({ value, label: t(`ui.e43.severity_${value}`) }))}
      />
      <div className="e43-hold-form__actions">
        <Button type="submit" isDisabled={busy}>
          {t('ui.e43.new_submit')}
        </Button>
        <Button variant="secondary" isDisabled={busy} onPress={onCancel}>
          {t('ui.e43.cancel')}
        </Button>
      </div>
    </Form>
  );
}

/** The decision that ends the hold of the batch. */
export function DecisionForm({
  record,
  busy,
  onSubmit,
  onCancel,
}: FormProps<DeviationDecision> & { record: string }) {
  const t = useTranslate();
  const [decision, setDecision] = useState('return');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const invalid = touched && note.trim() === '';

  return (
    <Form
      className="e43-hold-form"
      noValidate
      aria-labelledby="e43-decision-title"
      onSubmit={(event) => {
        event.preventDefault();
        setTouched(true);
        if (busy || note.trim() === '') return;
        onSubmit({ decision, note: note.trim() });
      }}
    >
      <Heading level={2} id="e43-decision-title">
        {t('ui.e43.decision_title', { record })}
      </Heading>
      <RadioGroup
        label={t('ui.e43.decision_label')}
        value={decision}
        onChange={setDecision}
        isDisabled={busy}
        options={[
          {
            value: 'return',
            label: t('ui.e43.decision_return'),
            description: t('ui.e43.decision_return_hint'),
          },
          {
            value: 'dispose',
            label: t('ui.e43.decision_dispose'),
            description: t('ui.e43.decision_dispose_hint'),
          },
        ]}
      />
      <TextField
        label={t('ui.e43.decision_note')}
        errorMessage={invalid ? t('ui.e43.decision_note_required') : undefined}
        isInvalid={invalid}
        value={note}
        onChange={setNote}
        maxLength={4000}
        isDisabled={busy}
        autoFocus
      />
      <div className="e43-hold-form__actions">
        <Button type="submit" isDisabled={busy}>
          {t('ui.e43.decision_save')}
        </Button>
        <Button variant="secondary" isDisabled={busy} onPress={onCancel}>
          {t('ui.e43.cancel')}
        </Button>
      </div>
    </Form>
  );
}
