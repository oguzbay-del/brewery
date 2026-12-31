import { newUuid } from '../../api/client';
import { useTranslate } from '../../i18n/useText';
import { Button, SelectField, TextField } from '../../kit';
import { FieldSet, Legend } from '../../kit/Elements/Elements';
import { CIP_STEP_KINDS, CIP_STEPS_MAX, stepValid, type CipStepRow } from './cipSteps';

/** E22: the single steps of a CIP run (`CipRunBody.steps`). The steps are optional. */
export function CipStepsField({
  rows,
  onChange,
  showErrors,
  runStart,
  runEnd,
}: {
  rows: CipStepRow[];
  onChange: (rows: CipStepRow[]) => void;
  showErrors: boolean;
  runStart: string;
  runEnd: string;
}) {
  const translate = useTranslate();
  const set = (id: string, patch: Partial<CipStepRow>) =>
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  return (
    <>
      {rows.map((row, index) => (
        <FieldSet key={row.id} className="e22-cip-step">
          <Legend>{translate('ui.cip.step_number', { number: index + 1 })}</Legend>
          <SelectField
            label={translate('ui.cip.step')}
            options={CIP_STEP_KINDS.map((kind) => ({
              value: kind,
              label: translate(`ui.cip.step_${kind}`),
            }))}
            value={row.kind || null}
            onChange={(kind) => set(row.id, { kind })}
          />
          <TextField
            label={translate('ui.cip.started_at')}
            type="datetime-local"
            value={row.startedAt}
            onChange={(startedAt) => set(row.id, { startedAt })}
          />
          <TextField
            label={translate('ui.cip.ended_at')}
            type="datetime-local"
            value={row.endedAt}
            onChange={(endedAt) => set(row.id, { endedAt })}
          />
          <TextField
            label={translate('ui.cip.temperature_short')}
            value={row.temperature}
            onChange={(temperature) => set(row.id, { temperature })}
          />
          <TextField
            label={translate('ui.cip.concentration_short')}
            value={row.concentration}
            onChange={(concentration) => set(row.id, { concentration })}
          />
          {showErrors && !stepValid(row, runStart, runEnd) && (
            <p role="alert">{translate('ui.cip.step_invalid')}</p>
          )}
          <Button
            variant="secondary"
            size="sm"
            type="button"
            onPress={() => onChange(rows.filter((other) => other.id !== row.id))}
          >
            {translate('ui.cip.step_remove', { number: index + 1 })}
          </Button>
        </FieldSet>
      ))}
      <Button
        variant="secondary"
        size="sm"
        type="button"
        isDisabled={rows.length >= CIP_STEPS_MAX}
        onPress={() =>
          onChange([
            ...rows,
            {
              id: newUuid(),
              kind: '',
              // The next step starts where the one before it ends.
              startedAt: rows[rows.length - 1]?.endedAt ?? runStart,
              endedAt: '',
              temperature: '',
              concentration: '',
            },
          ])
        }
      >
        {translate('ui.cip.step_add')}
      </Button>
    </>
  );
}
