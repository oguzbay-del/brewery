import { useId, type FormEvent } from 'react';
import { Dialog } from '../kit';
import type { StageActionText } from './text';
import './batches.css';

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
  const { text, value, fieldError, error, pending } = props;
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();

  function submit(event: FormEvent) {
    event.preventDefault();
    props.onSubmit();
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
      <form className="batches__handoff-form" noValidate onSubmit={submit}>
        <label htmlFor={inputId}>{text.emptiedLabel}</label>
        <input
          id={inputId}
          type="datetime-local"
          value={value}
          readOnly={pending}
          aria-invalid={fieldError !== null}
          aria-describedby={fieldError === null ? hintId : `${errorId} ${hintId}`}
          onChange={(event) => props.onChange(event.target.value)}
        />
        {fieldError !== null && (
          <p id={errorId} role="alert">
            {fieldError}
          </p>
        )}
        <p id={hintId}>{text.emptiedHint}</p>
        <button type="button" onClick={() => props.onChange('')}>
          {text.emptiedClear}
        </button>
        {error !== null && <p role="alert">{error}</p>}
        <button type="submit" aria-disabled={pending}>
          {text.next.packaging}
        </button>
      </form>
    </Dialog>
  );
}
