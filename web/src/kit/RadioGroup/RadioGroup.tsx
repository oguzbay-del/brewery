import {
  FieldError,
  Label,
  Radio,
  RadioGroup as AriaRadioGroup,
  Text,
  type RadioGroupProps as AriaRadioGroupProps,
} from 'react-aria-components';
import './RadioGroup.css';

export interface RadioGroupOption {
  label: string;
  value: string;
  description?: string;
  isDisabled?: boolean;
}

export interface RadioGroupProps extends Omit<
  AriaRadioGroupProps,
  'children' | 'className' | 'style' | 'onChange'
> {
  label: string;
  options: RadioGroupOption[];
  onChange?: (value: string) => void;
  description?: string;
  errorMessage?: string;
}

export function RadioGroup({
  label,
  options,
  onChange,
  description,
  errorMessage,
  ...props
}: RadioGroupProps) {
  return (
    <AriaRadioGroup {...props} onChange={onChange} className="kit-radio-group">
      <Label className="kit-radio-group-label">{label}</Label>
      {description && (
        <Text slot="description" className="kit-radio-group-description">
          {description}
        </Text>
      )}
      <div className="kit-radio-group-items">
        {options.map((option) => (
          <Radio
            key={option.value}
            value={option.value}
            isDisabled={option.isDisabled}
            className="kit-radio"
          >
            <span className="kit-radio-dot" aria-hidden="true" />
            <span className="kit-radio-copy">
              <span className="kit-radio-label">{option.label}</span>
              {option.description && (
                <span className="kit-radio-description">{option.description}</span>
              )}
            </span>
          </Radio>
        ))}
      </div>
      <FieldError className="kit-radio-group-error">{errorMessage}</FieldError>
    </AriaRadioGroup>
  );
}
