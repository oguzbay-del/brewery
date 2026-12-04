import {
  Button as AriaButton,
  ComboBox as AriaComboBox,
  FieldError,
  Input,
  Label,
  ListBox,
  ListBoxItem,
  Popover,
  Text,
  type ComboBoxProps as AriaComboBoxProps,
} from 'react-aria-components';
import './ComboBox.css';

export interface ComboBoxOption {
  label: string;
  value: string;
}

export interface ComboBoxProps extends Omit<
  AriaComboBoxProps<object>,
  | 'children'
  | 'className'
  | 'defaultItems'
  | 'defaultSelectedKey'
  | 'items'
  | 'onChange'
  | 'onSelectionChange'
  | 'selectedKey'
  | 'style'
> {
  description?: string;
  errorMessage?: string;
  label: string;
  /** Accessible name for the button that opens the list. */
  toggleLabel: string;
  /** Text shown when no option matches the typed value. */
  emptyLabel: string;
  onChange?: (value: string | null) => void;
  options: ComboBoxOption[];
  placeholder?: string;
  value?: string | null;
}

export function ComboBox({
  description,
  emptyLabel,
  errorMessage,
  label,
  onChange,
  options,
  placeholder,
  toggleLabel,
  value,
  ...props
}: ComboBoxProps) {
  return (
    <AriaComboBox
      {...props}
      className="kit-combo-box"
      allowsEmptyCollection
      defaultItems={options}
      selectedKey={value}
      onSelectionChange={(key) => {
        onChange?.(typeof key === 'string' ? key : null);
      }}
    >
      <Label className="kit-combo-box-label">{label}</Label>
      <div className="kit-combo-box-control">
        <Input className="kit-combo-box-input" placeholder={placeholder} />
        <AriaButton className="kit-combo-box-button" aria-label={toggleLabel}>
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
      </div>
      {description && (
        <Text slot="description" className="kit-combo-box-description">
          {description}
        </Text>
      )}
      <FieldError className="kit-combo-box-error">{errorMessage}</FieldError>
      <Popover className="kit-combo-box-popover" placement="bottom start">
        <ListBox
          className="kit-combo-box-list"
          renderEmptyState={() => <div className="kit-combo-box-empty">{emptyLabel}</div>}
        >
          {options.map((option) => (
            <ListBoxItem
              key={option.value}
              id={option.value}
              textValue={option.label}
              className="kit-combo-box-option"
            >
              {option.label}
            </ListBoxItem>
          ))}
        </ListBox>
      </Popover>
    </AriaComboBox>
  );
}
