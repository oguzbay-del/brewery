import { ToggleButton, ToggleButtonGroup } from 'react-aria-components';
import './SegmentedControl.css';

export interface SegmentedControlOption {
  value: string;
  label: string;
  isDisabled?: boolean;
}

export interface SegmentedControlProps {
  /** Accessible name of the group. */
  label: string;
  /** 2 to 5 segments. */
  options: SegmentedControlOption[];
  value: string;
  onChange: (value: string) => void;
  isDisabled?: boolean;
}

export function SegmentedControl({
  label,
  options,
  value,
  onChange,
  isDisabled,
}: SegmentedControlProps) {
  return (
    <ToggleButtonGroup
      className="kit-segmented"
      aria-label={label}
      selectionMode="single"
      disallowEmptySelection
      isDisabled={isDisabled}
      selectedKeys={[value]}
      onSelectionChange={(keys) => {
        const next = [...keys][0];
        if (next !== undefined && String(next) !== value) onChange(String(next));
      }}
    >
      {options.map((option) => (
        <ToggleButton
          key={option.value}
          id={option.value}
          isDisabled={option.isDisabled}
          className="kit-segment"
        >
          {option.label}
        </ToggleButton>
      ))}
    </ToggleButtonGroup>
  );
}
