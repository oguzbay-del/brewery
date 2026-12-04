import { useId, type ReactNode } from 'react';
import './FormField.css';

export interface FormFieldProps {
  label: string;
  description?: string;
  errorMessage?: string;
  /** The control. It receives generated ids to link itself to the label, description and error. */
  children: (ids: { labelId: string; descriptionId?: string; errorId?: string }) => ReactNode;
}

/** Wraps a label, a description and an error message around a control. */
export function FormField({ label, description, errorMessage, children }: FormFieldProps) {
  const base = useId();
  const labelId = `${base}-label`;
  const descriptionId = description ? `${base}-description` : undefined;
  const errorId = errorMessage ? `${base}-error` : undefined;

  return (
    <div className="kit-form-field" role="group" aria-labelledby={labelId}>
      <span id={labelId} className="kit-form-field-label">
        {label}
      </span>
      {children({ labelId, descriptionId, errorId })}
      {description && (
        <span id={descriptionId} className="kit-form-field-description">
          {description}
        </span>
      )}
      {errorMessage && (
        <span id={errorId} role="alert" className="kit-form-field-error">
          {errorMessage}
        </span>
      )}
    </div>
  );
}
