import { Switch as AriaSwitch, type SwitchProps as AriaSwitchProps } from 'react-aria-components';
import type { ReactNode } from 'react';
import './Toggle.css';

export interface ToggleProps extends Omit<AriaSwitchProps, 'children' | 'className' | 'style'> {
  label: string;
  description?: ReactNode;
}

export function Toggle({ label, description, ...props }: ToggleProps) {
  return (
    <AriaSwitch {...props} className="kit-toggle">
      <span className="kit-toggle-copy">
        <span className="kit-toggle-label">{label}</span>
        {description && <span className="kit-toggle-description">{description}</span>}
      </span>
      <span className="kit-toggle-track" aria-hidden="true">
        <span className="kit-toggle-thumb" />
      </span>
    </AriaSwitch>
  );
}
