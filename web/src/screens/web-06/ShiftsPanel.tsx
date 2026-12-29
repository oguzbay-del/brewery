import { useRef, useState } from 'react';
import { newUuid } from '../../api/client';
import { ApiError, StaleVersionError } from '../../api/errors';
import { resolveLocale } from '../../i18n/catalog';
import { Button, Checkbox, TextField } from '../../kit';
import { putShifts } from './api';
import type { Member, NotificationShiftInput, Role, ShiftList } from './api';
import { FormError, StaleNotice } from './ApiState';
import { errorAt, fieldErrors, memberLabel, writeError } from './onCall';
import type { FieldErrors } from './onCall';
import { web06Text } from './text';
import {
  FieldSet,
  Form,
  Heading,
  Input,
  Label,
  Legend,
  List,
  ListItem,
} from '../../kit/Elements/Elements';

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

const toDraft = (list: ShiftList): Draft[] =>
  list.shifts.map((shift) => ({ ...shift, key: shift.id }));

/** Shift id and rule name of each `shift_in_use` issue of a refused write. */
function shiftsInUse(cause: unknown): Map<string, string> {
  if (!(cause instanceof ApiError)) return new Map();
  return new Map(
    cause.errors
      .filter((issue) => issue.code === 'shift_in_use')
      .map((issue) => {
        const params = issue.params as { shift_id?: string; rule_name?: string } | undefined;
        return [params?.shift_id ?? '', params?.rule_name ?? ''];
      }),
  );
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
  const [stale, setStale] = useState(false);
  const [inUse, setInUse] = useState(new Map<string, string>());
  const attempt = useRef<{ body: string; key: string } | null>(null);
  const active = members.filter((member) => member.status === 'active');

  const edit = (next: Draft[] | null): void => {
    setDraft(next);
    // The server names a field by its position, so a change makes old errors wrong.
    setErrors({});
    setError(null);
    setSaved(false);
    if (!next) {
      setStale(false);
      setInUse(new Map());
    }
  };
  const change = (key: string, patch: Partial<Draft>): void =>
    edit(draft?.map((shift) => (shift.key === key ? { ...shift, ...patch } : shift)) ?? null);

  /** Puts the stored list in the draft; also drops a draft that lost against another write. */
  const open = (): void => {
    setEtag(list.etag);
    setStale(false);
    setInUse(new Map());
    edit(toDraft(list));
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

  /** Brings a removed shift back to its place, so its message shows beside it. */
  const restore = (used: Map<string, string>, from: Draft[]): void => {
    const next = [...from];
    list.shifts.forEach((shift, i) => {
      if (used.has(shift.id) && !next.some((other) => other.id === shift.id)) {
        next.splice(Math.min(i, next.length), 0, { ...shift, key: shift.id });
      }
    });
    setDraft(next);
    setInUse(used);
  };

  const write = async (version: string): Promise<void> => {
    if (!draft || busy) return;
    setEtag(version);
    setStale(false);
    setInUse(new Map());
    const body: NotificationShiftInput[] = draft.map((shift) => ({
      ...(shift.id ? { id: shift.id } : {}),
      name: shift.name,
      days: shift.days,
      start: shift.start,
      end: shift.end,
      timezone: shift.timezone,
      member_ids: shift.member_ids,
    }));
    const text = `${version} ${JSON.stringify(body)}`;
    // A retry of the same write keeps its key.
    if (attempt.current?.body !== text) attempt.current = { body: text, key: newUuid() };
    setBusy(true);
    setError(null);
    try {
      await putShifts(workspaceId, body, version, attempt.current.key);
      edit(null);
      setSaved(true);
      onChanged();
    } catch (cause) {
      const used = shiftsInUse(cause);
      if (cause instanceof StaleVersionError) {
        // The draft stays; the new list comes with the next read.
        setStale(true);
        onChanged();
      } else if (used.size > 0) {
        setErrors({});
        restore(used, draft);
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

  const save = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!stale) void write(etag);
  };

  const label = (id: string): string => {
    const member = members.find((item) => item.id === id);
    return member
      ? memberLabel(strings, member, roles, userId)
      : `${strings.member} ···${id.slice(-4)}`;
  };

  return (
    <section className="web06-panel" aria-labelledby="web06-shifts-heading">
      <Heading level={2} id="web06-shifts-heading">
        {strings.shifts}
      </Heading>
      <p className="web06-hint">{strings.shiftsHint}</p>
      {!draft && list.shifts.length === 0 && <p>{strings.shiftsEmpty}</p>}
      {!draft && list.shifts.length > 0 && (
        <List className="web06-list">
          {list.shifts.map((shift) => (
            <ListItem key={shift.id}>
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
            </ListItem>
          ))}
        </List>
      )}
      {editable && !draft && (
        <div className="web06-actions">
          <Button variant="secondary" onPress={open}>
            {strings.editShifts}
          </Button>
        </div>
      )}
      {editable && draft && (
        <Form className="web06-editor" aria-label={strings.editShifts} noValidate onSubmit={save}>
          {draft.map((shift, i) => (
            <ShiftFields
              key={shift.key}
              index={i}
              shift={shift}
              errors={errors}
              inUse={inUse.get(shift.id ?? '')}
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
          {stale && (
            <StaleNotice
              busy={busy}
              ready={list.etag !== etag}
              removed={list.shifts
                .filter((shift) => !draft.some((other) => other.id === shift.id))
                .map((shift) => shift.name)}
              onLoad={open}
              onSaveAgain={() => void write(list.etag)}
              onRetry={onChanged}
            />
          )}
          <div className="web06-actions">
            <Button
              variant="secondary"
              isDisabled={busy || draft.length >= MAX_SHIFTS}
              onPress={add}
            >
              {strings.addShift}
            </Button>
            <Button type="submit" variant="secondary" isDisabled={busy || stale}>
              {strings.saveShifts}
            </Button>
            <Button variant="secondary" isDisabled={busy} onPress={() => edit(null)}>
              {strings.cancel}
            </Button>
          </div>
        </Form>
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
  inUse,
  busy,
  memberOptions,
  onChange,
  onRemove,
}: {
  index: number;
  shift: Draft;
  errors: FieldErrors;
  /** Name of the alert rule whose escalation still uses this shift. */
  inUse?: string;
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
    <FieldSet className="web06-row" disabled={busy}>
      <Legend>
        {strings.shift} {index + 1}
      </Legend>
      {message('id')}
      {inUse !== undefined && (
        <FormError>{strings.shiftInUse.replace('{rule}', () => inUse)}</FormError>
      )}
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
            <Label htmlFor={`web06-shift-${shift.key}-${field}`}>
              {field === 'start' ? strings.shiftStart : strings.shiftEnd}
            </Label>
            <Input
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
      <FieldSet className="web06-checks" {...invalid('days')}>
        <Legend>{strings.shiftDays}</Legend>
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
      </FieldSet>
      <FieldSet className="web06-checks" {...invalid('member_ids')}>
        <Legend>{strings.shiftMembers}</Legend>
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
      </FieldSet>
      <div className="web06-actions">
        <Button variant="destructive" onPress={onRemove}>
          {strings.removeShift}
        </Button>
      </div>
    </FieldSet>
  );
}
