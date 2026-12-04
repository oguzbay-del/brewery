import { useId, type ReactNode } from 'react';
import { Label, Text } from 'react-aria-components';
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
      <Label elementType="span" id={labelId} className="kit-form-field-label">
        {label}
      </Label>
      {children({ labelId, descriptionId, errorId })}
      {description && (
        <Text elementType="span" id={descriptionId} className="kit-form-field-description">
          {description}
        </Text>
      )}
      {errorMessage && (
        <Text elementType="span" id={errorId} role="alert" className="kit-form-field-error">
          {errorMessage}
        </Text>
      )}
    </div>
  );
}
