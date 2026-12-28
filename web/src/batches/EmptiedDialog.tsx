import { useId, useRef, useState, type FormEvent } from 'react';
import { Dialog } from '../kit';
import type { StageActionText } from './text';
import './batches.css';
import { Form, Input, Label } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

interface Props {
  text: StageActionText;
  /** Value of the `datetime-local` field; empty sends no time. */
  value: string;
  fieldError: string | null;
  error: string | null;
  pending: boolean;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onClose: () => void;
}

/** Completes a batch with the time at which its tank was emptied (`emptied_at`). */
export default function EmptiedDialog(props: Props) {
  const { text, value, error, pending } = props;
  const input = useRef<HTMLInputElement>(null);
  const [invalid, setInvalid] = useState(false);
  const fieldError = invalid ? text.emptiedInvalid : props.fieldError;
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();

  function submit(event: FormEvent) {
    event.preventDefault();
    // A half-filled field has the value '', and that must not read as "no time".
    const bad =
      input.current?.validity.badInput === true ||
      (value !== '' && Number.isNaN(Date.parse(value)));
    setInvalid(bad);
    if (!bad) props.onSubmit();
  }

  return (
    <Dialog
      title={text.emptiedTitle}
      closeLabel={text.emptiedBack}
      isOpen
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
    >
      <Form className="batches__handoff-form" noValidate onSubmit={submit}>
        <Label htmlFor={inputId}>{text.emptiedLabel}</Label>
        <Input
          ref={input}
          id={inputId}
          type="datetime-local"
          value={value}
          readOnly={pending}
          aria-invalid={fieldError !== null}
          aria-describedby={fieldError === null ? hintId : `${errorId} ${hintId}`}
          onChange={(event) => {
            setInvalid(false);
            props.onChange(event.target.value);
          }}
        />
        {fieldError !== null && (
          <p id={errorId} role="alert">
            {fieldError}
          </p>
        )}
        <p id={hintId}>{text.emptiedHint}</p>
        <Button
          variant="secondary"
          type="button"
          onClick={() => {
            // React does not empty a half-filled field: its value is '' already.
            if (input.current) input.current.value = '';
            setInvalid(false);
            props.onChange('');
          }}
        >
          {text.emptiedClear}
        </Button>
        {error !== null && <p role="alert">{error}</p>}
        <Button variant="primary" type="submit" aria-disabled={pending}>
          {text.next.packaging}
        </Button>
      </Form>
    </Dialog>
  );
}
