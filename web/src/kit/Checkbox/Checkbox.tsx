import {
  Checkbox as AriaCheckbox,
  type CheckboxProps as AriaCheckboxProps,
} from 'react-aria-components';
import type { ReactNode } from 'react';
import './Checkbox.css';

export interface CheckboxProps extends Omit<AriaCheckboxProps, 'children' | 'className' | 'style'> {
  label: string;
  description?: ReactNode;
}

export function Checkbox({ label, description, ...props }: CheckboxProps) {
  return (
    <AriaCheckbox {...props} className="kit-checkbox">
      <span className="kit-checkbox-box" aria-hidden="true">
        <svg
          viewBox="0 0 18 18"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path className="kit-checkbox-check" d="m4 9.5 3.5 3.5L14 5.5" />
          <path className="kit-checkbox-dash" d="M4.5 9h9" />
        </svg>
      </span>
      <span className="kit-checkbox-copy">
        <span className="kit-checkbox-label">{label}</span>
        {description && <span className="kit-checkbox-description">{description}</span>}
      </span>
    </AriaCheckbox>
  );
}
