import {
  Button as AriaButton,
  Calendar,
  CalendarCell,
  CalendarGrid,
  DateInput,
  DatePicker as AriaDatePicker,
  DateSegment,
  Dialog,
  FieldError,
  Heading,
  Label,
  Popover,
  Text,
  type DatePickerProps as AriaDatePickerProps,
  type DateValue,
} from 'react-aria-components';
import './DatePicker.css';

export interface DatePickerProps extends Omit<
  AriaDatePickerProps<DateValue>,
  'children' | 'className' | 'style'
> {
  label: string;
  /** Accessible name for the button that opens the calendar. */
  openLabel: string;
  /** Accessible name for the previous month button. */
  previousLabel: string;
  /** Accessible name for the next month button. */
  nextLabel: string;
  description?: string;
  errorMessage?: string;
}

function Chevron({ direction }: { direction: 'previous' | 'next' }) {
  return (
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
      <path d={direction === 'previous' ? 'm15 6-6 6 6 6' : 'm9 6 6 6-6 6'} />
    </svg>
  );
}

export function DatePicker({
  description,
  errorMessage,
  label,
  nextLabel,
  openLabel,
  previousLabel,
  ...props
}: DatePickerProps) {
  return (
    <AriaDatePicker {...props} className="kit-date-picker">
      <Label className="kit-date-picker-label">{label}</Label>
      <div className="kit-date-picker-control">
        <DateInput className="kit-date-picker-input">
          {(segment) => <DateSegment segment={segment} className="kit-date-picker-segment" />}
        </DateInput>
        <AriaButton className="kit-date-picker-button" aria-label={openLabel}>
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
            <rect x="4" y="5" width="16" height="15" rx="2" />
            <path d="M4 10h16M9 3v4M15 3v4" />
          </svg>
        </AriaButton>
      </div>
      {description && (
        <Text slot="description" className="kit-date-picker-description">
          {description}
        </Text>
      )}
      <FieldError className="kit-date-picker-error">{errorMessage}</FieldError>
      <Popover className="kit-date-picker-popover" placement="bottom start">
        <Dialog className="kit-date-picker-dialog">
          <Calendar className="kit-date-picker-calendar">
            <header className="kit-date-picker-calendar-header">
              <AriaButton
                slot="previous"
                className="kit-date-picker-nav"
                aria-label={previousLabel}
              >
                <Chevron direction="previous" />
              </AriaButton>
              <Heading className="kit-date-picker-heading" />
              <AriaButton slot="next" className="kit-date-picker-nav" aria-label={nextLabel}>
                <Chevron direction="next" />
              </AriaButton>
            </header>
            <CalendarGrid className="kit-date-picker-grid">
              {(date) => <CalendarCell date={date} className="kit-date-picker-cell" />}
            </CalendarGrid>
          </Calendar>
        </Dialog>
      </Popover>
    </AriaDatePicker>
  );
}
