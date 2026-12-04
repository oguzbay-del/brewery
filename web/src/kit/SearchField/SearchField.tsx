import {
  Button as AriaButton,
  FieldError,
  Input,
  Label,
  SearchField as AriaSearchField,
  Text,
  type SearchFieldProps as AriaSearchFieldProps,
} from 'react-aria-components';
import './SearchField.css';

export interface SearchFieldProps extends Omit<
  AriaSearchFieldProps,
  'children' | 'className' | 'style'
> {
  label: string;
  /** Accessible name for the clear button. */
  clearLabel: string;
  description?: string;
  errorMessage?: string;
  placeholder?: string;
}

export function SearchField({
  clearLabel,
  description,
  errorMessage,
  label,
  placeholder,
  ...props
}: SearchFieldProps) {
  return (
    <AriaSearchField {...props} className="kit-search-field">
      <Label className="kit-search-field-label">{label}</Label>
      <div className="kit-search-field-control">
        <svg
          aria-hidden="true"
          focusable="false"
          className="kit-search-field-icon"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <Input className="kit-search-field-input" placeholder={placeholder} />
        <AriaButton className="kit-search-field-clear" aria-label={clearLabel}>
          <svg
            aria-hidden="true"
            focusable="false"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </AriaButton>
      </div>
      {description && (
        <Text slot="description" className="kit-search-field-description">
          {description}
        </Text>
      )}
      <FieldError className="kit-search-field-error">{errorMessage}</FieldError>
    </AriaSearchField>
  );
}
