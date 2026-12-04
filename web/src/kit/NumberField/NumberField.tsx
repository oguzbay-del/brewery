import {
  FieldError,
  Group,
  Input,
  Label,
  NumberField as AriaNumberField,
  Text,
  type NumberFieldProps as AriaNumberFieldProps,
} from 'react-aria-components';
import './NumberField.css';

export interface NumberFieldProps extends Omit<
  AriaNumberFieldProps,
  'children' | 'className' | 'style'
> {
  label: string;
  /** Unit text from the server catalog. The client does not convert units. */
  unit?: string;
  description?: string;
  errorMessage?: string;
}

export function NumberField({
  label,
  unit,
  description,
  errorMessage,
  ...props
}: NumberFieldProps) {
  return (
    <AriaNumberField {...props} className="kit-number-field">
      <Label className="kit-number-field-label">{label}</Label>
      <Group className="kit-number-field-group">
        <Input className="kit-number-field-input" />
        {unit && <span className="kit-number-field-unit">{unit}</span>}
      </Group>
      {description && (
        <Text slot="description" className="kit-number-field-description">
          {description}
        </Text>
      )}
      <FieldError className="kit-number-field-error">{errorMessage}</FieldError>
    </AriaNumberField>
  );
}
