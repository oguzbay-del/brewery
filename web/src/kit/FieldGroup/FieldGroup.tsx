import { useId, type ReactNode } from 'react';
import { Text } from 'react-aria-components';
import './FieldGroup.css';

export interface FieldGroupProps {
  /** Group name. It is the accessible name of the group. */
  legend: string;
  description?: string;
  children: ReactNode;
  isDisabled?: boolean;
}

export function FieldGroup({ legend, description, children, isDisabled }: FieldGroupProps) {
  const descriptionId = useId();
  return (
    <fieldset
      className="kit-field-group"
      disabled={isDisabled}
      aria-describedby={description ? descriptionId : undefined}
    >
      <legend className="kit-field-group-legend">{legend}</legend>
      {description && (
        <Text elementType="p" id={descriptionId} className="kit-field-group-description">
          {description}
        </Text>
      )}
      <div className="kit-field-group-fields">{children}</div>
    </fieldset>
  );
}
