import { useState } from 'react';
import { Button, TextField } from '../../kit';
import { Form, Heading } from '../../kit/Elements/Elements';
import type { E21RouteText } from './text';

/** Asks why a target range changes while a batch has a result outside it. */
export function SpecReasonForm({
  text,
  batches,
  isSaving,
  onSave,
  onCancel,
}: {
  text: E21RouteText;
  /** Codes of the batches with a failed result. */
  batches: string[];
  isSaving: boolean;
  onSave: (reason: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');
  return (
    <Form
      className="e21-lab-form"
      aria-labelledby="e21-spec-reason"
      onSubmit={(event) => {
        event.preventDefault();
        if (reason.trim() !== '') onSave(reason.trim());
      }}
    >
      <Heading level={2} id="e21-spec-reason">
        {text.specReasonTitle}
      </Heading>
      <p>{text.specReasonHint.replace('{batches}', batches.join(', '))}</p>
      <TextField
        label={text.specReason}
        value={reason}
        onChange={setReason}
        maxLength={2000}
        isDisabled={isSaving}
        autoFocus
      />
      <div className="e21-actions">
        <Button type="submit" isDisabled={isSaving || reason.trim() === ''}>
          {text.specReasonSave}
        </Button>
        <Button variant="secondary" isDisabled={isSaving} onPress={onCancel}>
          {text.specCancel}
        </Button>
      </div>
    </Form>
  );
}
