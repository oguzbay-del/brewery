import { useId } from 'react';
import { useTranslate } from '../i18n/useText';
import { Label, TextArea, TextLink } from '../kit/Elements/Elements';
import {
  CHECKLIST_HISTORY_HASH,
  CHECKLIST_TASKS_HASH,
  CHECKLIST_TEMPLATES_HASH,
  INSTRUCTIONS_HASH,
} from '../shell/screenLinks';

const LINKS = [
  [CHECKLIST_TEMPLATES_HASH, 'ui.checklists.title_templates'],
  [INSTRUCTIONS_HASH, 'ui.checklists.instructions'],
  [CHECKLIST_TASKS_HASH, 'ui.checklists.tasks_title'],
  [CHECKLIST_HISTORY_HASH, 'ui.checklists.history'],
] as const;

/** The links between the checklist screens: the sidebar has one entry for all of them. */
export function ChecklistLinks({ current }: { current: string }) {
  const t = useTranslate();
  return LINKS.filter(([hash]) => hash !== current).map(([hash, label]) => (
    <TextLink key={hash} href={hash}>
      {t(label)}
    </TextLink>
  ));
}

/** A text with more than one line. */
export function AreaField({
  label,
  value,
  onChange,
  maxLength,
  rows,
  isRequired,
  isInvalid,
  description,
  errorMessage,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  maxLength: number;
  rows: number;
  isRequired?: boolean;
  isInvalid?: boolean;
  description?: string;
  errorMessage?: string;
  validationBehavior?: 'aria';
}) {
  const id = useId();
  const note = isInvalid ? errorMessage : description;
  return (
    <div className="trade-area">
      <Label htmlFor={id}>{label}</Label>
      <TextArea
        id={id}
        rows={rows}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={maxLength}
        required={isRequired}
        aria-invalid={isInvalid || undefined}
        aria-describedby={note ? `${id}-note` : undefined}
      />
      {note && (
        <p id={`${id}-note`} className="trade-muted" role={isInvalid ? 'alert' : undefined}>
          {note}
        </p>
      )}
    </div>
  );
}
