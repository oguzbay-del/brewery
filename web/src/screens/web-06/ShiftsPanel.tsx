import { useRef, useState } from 'react';
import { newUuid } from '../../api/client';
import { StaleVersionError } from '../../api/errors';
import { resolveLocale } from '../../i18n/catalog';
import { Button, Checkbox, TextField } from '../../kit';
import { putShifts } from './api';
import type { Member, NotificationShiftInput, Role, ShiftList } from './api';
import { FormError } from './ApiState';
import { errorAt, fieldErrors, memberLabel, writeError } from './onCall';
import type { FieldErrors } from './onCall';
import { web06Text } from './text';

const MAX_SHIFTS = 20;
/** Monday first; the API counts from 0 (Sunday). */
const WEEK = [1, 2, 3, 4, 5, 6, 0];

type Draft = NotificationShiftInput & { key: string };

/** 2023-01-01 is a Sunday. */
function dayName(day: number): string {
  return new Intl.DateTimeFormat(resolveLocale(), { weekday: 'short', timeZone: 'UTC' }).format(
    Date.UTC(2023, 0, 1 + day),
  );
}

export interface ShiftsPanelProps {
  workspaceId: string;
  list: ShiftList;
  members: Member[];
  roles: Role[];
  userId?: string;
  timezone: string;
  editable: boolean;
  onChanged: () => void;
}

export function ShiftsPanel({
  workspaceId,
  list,
  members,
  roles,
  userId,
  timezone,
  editable,
  onChanged,
}: ShiftsPanelProps) {
  const strings = web06Text();
  const [draft, setDraft] = useState<Draft[] | null>(null);
  const [etag, setEtag] = useState(list.etag);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const active = members.filter((member) => member.status === 'active');

  const edit = (next: Draft[] | null): void => {
    setDraft(next);
    // The server names a field by its position, so a change makes old errors wrong.
    setErrors({});
    setError(null);
    setSaved(false);
  };
  const change = (key: string, patch: Partial<Draft>): void =>
    edit(draft?.map((shift) => (shift.key === key ? { ...shift, ...patch } : shift)) ?? null);

  const open = (): void => {
    setEtag(list.etag);
    edit(list.shifts.map((shift) => ({ ...shift, key: shift.id })));
  };

  const add = (): void => {
    if (!draft) return;
    edit([
      ...draft,
      {
        key: newUuid(),
        name: '',
        days: [...WEEK],
        start: '',
        end: '',
        timezone,
        member_ids: [],
      },
    ]);
  };

  const save = async (event: React.FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (!draft || busy) return;
    const body: NotificationShiftInput[] = draft.map((shift) => ({
      ...(shift.id ? { id: shift.id } : {}),
      name: shift.name,
      days: shift.days,
      start: shift.start,
      end: shift.end,
      timezone: shift.timezone,
      member_ids: shift.member_ids,
    }));
    const text = `${etag} ${JSON.stringify(body)}`;
    // A retry of the same write keeps its key.
    if (attempt.current?.body !== text) attempt.current = { body: text, key: newUuid() };
    setBusy(true);
    setError(null);
    try {
      await putShifts(workspaceId, body, etag, attempt.current.key);
      edit(null);
      setSaved(true);
      onChanged();
    } catch (cause) {
      if (cause instanceof StaleVersionError) {
        edit(null);
        setError(strings.changedElsewhere);
        onChanged();
      } else {
        const found = fieldErrors(strings, cause);
        setErrors(found);
        // A pointer of a shift shows beside its field.
        if (!Object.keys(found).some((field) => /^\/shifts\/\d+\//.test(field))) {
          setError(writeError(strings, cause));
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const label = (id: string): string => {
    const member = members.find((item) => item.id === id);
    return member
      ? memberLabel(strings, member, roles, userId)
      : `${strings.member} ···${id.slice(-4)}`;
  };

  return (
    <section className="web06-panel" aria-labelledby="web06-shifts-heading">
      <h2 id="web06-shifts-heading">{strings.shifts}</h2>
      <p className="web06-hint">{strings.shiftsHint}</p>
      {!draft && list.shifts.length === 0 && <p>{strings.shiftsEmpty}</p>}
      {!draft && list.shifts.length > 0 && (
        <ul className="web06-list">
          {list.shifts.map((shift) => (
            <li key={shift.id}>
              <strong>{shift.name}</strong>
              <span>
                {shift.start}–{shift.end} ({shift.timezone}) ·{' '}
                {WEEK.filter((day) => shift.days.includes(day))
                  .map(dayName)
                  .join(', ')}
              </span>
              <span>
                {members.length > 0
                  ? shift.member_ids.map(label).join(', ')
                  : `${shift.member_ids.length} ${strings.memberCount}`}
              </span>
            </li>
          ))}
        </ul>
      )}
      {editable && !draft && (
        <div className="web06-actions">
          <Button variant="secondary" onPress={open}>
            {strings.editShifts}
          </Button>
        </div>
      )}
      {editable && draft && (
        <form className="web06-editor" aria-label={strings.editShifts} noValidate onSubmit={save}>
          {draft.map((shift, i) => (
            <ShiftFields
              key={shift.key}
              index={i}
              shift={shift}
              errors={errors}
              busy={busy}
              // A stored member that is not in the list stays visible, so it can be removed.
              memberOptions={[
                ...active.map((member) => member.id),
                ...shift.member_ids.filter((id) => !active.some((member) => member.id === id)),
              ].map((id) => ({ id, label: label(id) }))}
              onChange={(patch) => change(shift.key, patch)}
              onRemove={() => edit(draft.filter((other) => other.key !== shift.key))}
            />
          ))}
          <div className="web06-actions">
            <Button
              variant="secondary"
              isDisabled={busy || draft.length >= MAX_SHIFTS}
              onPress={add}
            >
              {strings.addShift}
            </Button>
            <Button type="submit" variant="primary" isDisabled={busy}>
              {strings.saveShifts}
            </Button>
            <Button variant="secondary" isDisabled={busy} onPress={() => edit(null)}>
              {strings.cancel}
            </Button>
          </div>
        </form>
      )}
      {error && <FormError>{error}</FormError>}
      {saved && <p role="status">{strings.saved}</p>}
    </section>
  );
}

function ShiftFields({
  index,
  shift,
  errors,
  busy,
  memberOptions,
  onChange,
  onRemove,
}: {
  index: number;
  shift: Draft;
  errors: FieldErrors;
  busy: boolean;
  memberOptions: { id: string; label: string }[];
  onChange: (patch: Partial<Draft>) => void;
  onRemove: () => void;
}) {
  const strings = web06Text();
  const at = (field: string) => errorAt(errors, `/shifts/${index}/${field}`);
  const errorId = (field: string) => `web06-shift-${shift.key}-${field}-error`;
  const message = (field: string) =>
    at(field) && (
      <span id={errorId(field)} className="web06-error" role="alert">
        {at(field)}
      </span>
    );
  const invalid = (field: string) =>
    at(field) ? { 'aria-invalid': true, 'aria-describedby': errorId(field) } : {};

  return (
    <fieldset className="web06-row" disabled={busy}>
      <legend>
        {strings.shift} {index + 1}
      </legend>
      {message('id')}
      <div className="web06-fields">
        <TextField
          label={strings.shiftName}
          value={shift.name}
          validationBehavior="aria"
          isInvalid={at('name') !== undefined}
          errorMessage={at('name')}
          onChange={(name) => onChange({ name })}
        />
        {(['start', 'end'] as const).map((field) => (
          <div key={field} className="web06-field">
            <label htmlFor={`web06-shift-${shift.key}-${field}`}>
              {field === 'start' ? strings.shiftStart : strings.shiftEnd}
            </label>
            <input
              id={`web06-shift-${shift.key}-${field}`}
              type="time"
              value={shift[field]}
              {...invalid(field)}
              onChange={(event) => onChange({ [field]: event.target.value })}
            />
            {message(field)}
          </div>
        ))}
        <TextField
          label={strings.timezone}
          value={shift.timezone}
          validationBehavior="aria"
          isInvalid={at('timezone') !== undefined}
          errorMessage={at('timezone')}
          onChange={(timezone) => onChange({ timezone })}
        />
      </div>
      <fieldset className="web06-checks" {...invalid('days')}>
        <legend>{strings.shiftDays}</legend>
        {WEEK.map((day) => (
          <Checkbox
            key={day}
            label={dayName(day)}
            isSelected={shift.days.includes(day)}
            onChange={(on) =>
              onChange({
                days: on ? [...shift.days, day] : shift.days.filter((other) => other !== day),
              })
            }
          />
        ))}
        {message('days')}
      </fieldset>
      <fieldset className="web06-checks" {...invalid('member_ids')}>
        <legend>{strings.shiftMembers}</legend>
        {memberOptions.map((member) => (
          <Checkbox
            key={member.id}
            label={member.label}
            isSelected={shift.member_ids.includes(member.id)}
            onChange={(on) =>
              onChange({
                member_ids: on
                  ? [...shift.member_ids, member.id]
                  : shift.member_ids.filter((other) => other !== member.id),
              })
            }
          />
        ))}
        {message('member_ids')}
      </fieldset>
      <div className="web06-actions">
        <Button variant="destructive" onPress={onRemove}>
          {strings.removeShift}
        </Button>
      </div>
    </fieldset>
  );
}
