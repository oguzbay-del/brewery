import type { ReactNode } from 'react';
import './FieldGroup.css';

export interface FieldGroupProps {
  /** Group name. It is the accessible name of the group. */
  legend: string;
  description?: string;
  children: ReactNode;
  isDisabled?: boolean;
}

export function FieldGroup({ legend, description, children, isDisabled }: FieldGroupProps) {
  return (
    <fieldset className="kit-field-group" disabled={isDisabled}>
      <legend className="kit-field-group-legend">{legend}</legend>
      {description && <p className="kit-field-group-description">{description}</p>}
      <div className="kit-field-group-fields">{children}</div>
    </fieldset>
  );
}
