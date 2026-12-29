import {
  Button as AriaButton,
  FieldError,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Select as AriaSelect,
  SelectValue,
  type SelectProps as AriaSelectProps,
} from 'react-aria-components';
import { translate } from '../../i18n/catalog';
import { useLocale } from '../../i18n/locale';
import './SelectField.css';

export interface SelectFieldOption {
  label: string;
  /** The language of the label, when it is not the page language (WCAG 3.1.2). */
  lang?: string;
  value: string;
}

export interface SelectFieldProps extends Omit<
  AriaSelectProps<object>,
  | 'children'
  | 'className'
  | 'defaultSelectedKey'
  | 'onChange'
  | 'onSelectionChange'
  | 'selectedKey'
  | 'style'
> {
  errorMessage?: string;
  label: string;
  onChange?: (value: string) => void;
  options: SelectFieldOption[];
  placeholder?: string;
  value?: string | null;
}

export function SelectField({
  errorMessage,
  label,
  onChange,
  options,
  placeholder,
  value,
  ...props
}: SelectFieldProps) {
  const locale = useLocale();
  return (
    <AriaSelect
      {...props}
      className="kit-select"
      placeholder={placeholder ?? translate('ui.select.placeholder', locale)}
      selectedKey={value}
      onSelectionChange={(key) => {
        if (typeof key === 'string') onChange?.(key);
      }}
    >
      <Label className="kit-select-label">{label}</Label>
      <AriaButton className="kit-select-trigger">
        <SelectValue className="kit-select-value" />
        <svg
          aria-hidden="true"
          focusable="false"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="m7 10 5 5 5-5" />
        </svg>
      </AriaButton>
      <FieldError className="kit-select-error">{errorMessage}</FieldError>
      <Popover className="kit-select-popover" placement="bottom start">
        <ListBox className="kit-select-list">
          {options.map((option) => (
            <ListBoxItem
              key={option.value}
              id={option.value}
              textValue={option.label}
              className="kit-select-option"
            >
              {option.lang ? <span lang={option.lang}>{option.label}</span> : option.label}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </AriaSelect>
  );
}
