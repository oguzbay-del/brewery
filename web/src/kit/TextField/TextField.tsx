import {
  FieldError,
  Input,
  Label,
  Text,
  TextField as AriaTextField,
  type TextFieldProps as AriaTextFieldProps,
} from 'react-aria-components';
import './TextField.css';

export interface TextFieldProps extends Omit<
  AriaTextFieldProps,
  'children' | 'className' | 'style'
> {
  label: string;
  description?: string;
  errorMessage?: string;
  placeholder?: string;
}

export function TextField({
  label,
  description,
  errorMessage,
  placeholder,
  ...props
}: TextFieldProps) {
  return (
    <AriaTextField {...props} className="kit-text-field">
      <Label className="kit-text-field-label">{label}</Label>
      <Input className="kit-text-field-input" placeholder={placeholder} />
      {description && (
        <Text slot="description" className="kit-text-field-description">
          {description}
        </Text>
      )}
      <FieldError className="kit-text-field-error">{errorMessage}</FieldError>
    </AriaTextField>
  );
}
