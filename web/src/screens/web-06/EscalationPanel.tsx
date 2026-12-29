import { useState } from 'react';
import { StaleVersionError } from '../../api/errors';
import { newUuid } from '../../api/client';
import { AlarmMark, Button, NumberField, SelectField } from '../../kit';
import type { SelectFieldOption } from '../../kit';
import { putEscalation } from './api';
import type { AlertRule, EscalationStep, Member, NotificationShift, Role } from './api';
import { FormError, StaleNotice } from './ApiState';
import { errorAt, fieldErrors, memberLabel, writeError } from './onCall';
import type { FieldErrors, Strings } from './onCall';
import { web06Text } from './text';
import { FieldSet, Form, Heading, Legend, List, ListItem } from '../../kit/Elements/Elements';

const MAX_STEPS = 5;

type Target = EscalationStep['notify'];
type Draft = {
  key: string;
  minutes: number;
  notify: Target;
  targetId: string;
  channel: EscalationStep['channel'];
};

export interface EscalationPanelProps {
  workspaceId: string;
  rules: AlertRule[];
  shifts: NotificationShift[];
  members: Member[];
  roles: Role[];
  userId?: string;
  editable: boolean;
  /** The user manages the workspace but cannot change alert rules. */
  recordNeeded?: boolean;
  onChanged: () => void;
}

type Targets = Record<Target, SelectFieldOption[]>;

function targetOptions(
  strings: Strings,
  { shifts, members, roles, userId }: EscalationPanelProps,
): Targets {
  return {
    user: members
      .filter((member) => member.status === 'active')
      .map((member) => ({
        value: member.user_id,
        label: memberLabel(strings, member, roles, userId),
      })),
    // The server takes the template of a role as the target.
    role: roles.flatMap((role) =>
      role.template_key ? [{ value: role.template_key, label: role.name }] : [],
    ),
    group: shifts.map((shift) => ({ value: shift.id, label: shift.name })),
  };
}

function targetName(strings: Strings, targets: Targets, step: EscalationStep): string {
  const found = targets[step.notify].find((option) => option.value === step.target_id);
  if (found) return found.label;
  if (step.notify === 'role') return `${strings.targetRole}: ${step.target_id}`;
  const kind = step.notify === 'user' ? strings.targetUser : strings.targetGroup;
  return `${kind} ···${step.target_id.slice(-4)}`;
}

function byTime<T extends { minutes: number }>(steps: T[]): T[] {
  return [...steps].sort((a, b) => a.minutes - b.minutes);
}

export function EscalationPanel(props: EscalationPanelProps) {
  const { rules, editable } = props;
  const strings = web06Text();
  const targets = targetOptions(strings, props);
  return (
    <section className="web06-panel" aria-labelledby="web06-escalation-heading">
      <Heading level={2} id="web06-escalation-heading">
        {strings.escalation}
      </Heading>
      <p className="web06-hint">{strings.escalationHint}</p>
      {props.recordNeeded && <p className="web06-hint">{strings.recordNeeded}</p>}
      {rules.length === 0 ? (
        <p>{strings.escalationRulesEmpty}</p>
      ) : (
        <List className="web06-list">
          {rules.map((rule) => (
            <RuleChain
              key={rule.id}
              workspaceId={props.workspaceId}
              rule={rule}
              targets={targets}
              editable={editable}
              onChanged={props.onChanged}
            />
          ))}
        </List>
      )}
    </section>
  );
}

function toDraft(rule: AlertRule): Draft[] {
  return [...(rule.escalation ?? [])]
    .sort((a, b) => a.after_minutes - b.after_minutes)
    .map((step) => ({
      key: newUuid(),
      minutes: step.after_minutes,
      notify: step.notify,
      targetId: step.target_id,
      channel: step.channel,
    }));
}

function RuleChain({
  workspaceId,
  rule,
  targets,
  editable,
  onChanged,
}: {
  workspaceId: string;
  rule: AlertRule;
  targets: Targets;
  editable: boolean;
  onChanged: () => void;
}) {
  const strings = web06Text();
  const [draft, setDraft] = useState<Draft[] | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  // The version of the rule that the open draft started from.
  const [baseVersion, setBaseVersion] = useState(rule.version);
  const [stale, setStale] = useState(false);
  const steps = [...(rule.escalation ?? [])].sort((a, b) => a.after_minutes - b.after_minutes);

  const edit = (next: Draft[] | null): void => {
    setDraft(next);
    // The server names a field by its position, so a change makes old errors wrong.
    setErrors({});
    setError(null);
    setSaved(false);
    if (!next) setStale(false);
  };
  const change = (key: string, patch: Partial<Draft>): void =>
    edit(draft?.map((step) => (step.key === key ? { ...step, ...patch } : step)) ?? null);

  /** Puts the stored chain in the draft; also drops a draft that lost against another write. */
  const open = (): void => {
    setBaseVersion(rule.version);
    setStale(false);
    edit(toDraft(rule));
  };

  const add = (): void => {
    if (!draft) return;
    edit([
      ...draft,
      { key: newUuid(), minutes: Number.NaN, notify: 'role', targetId: '', channel: 'push' },
    ]);
  };

  const write = async (version: number): Promise<void> => {
    if (!draft || busy) return;
    setBaseVersion(version);
    setStale(false);
    // The server takes the steps in the order of their time.
    const ordered = byTime(draft);
    edit(ordered);
    const missing: FieldErrors = {};
    ordered.forEach((step, i) => {
      if (!Number.isInteger(step.minutes)) {
        missing[`/escalation/${i}/after_minutes`] = strings.errorMinutes;
      }
      if (!step.targetId) missing[`/escalation/${i}/target_id`] = strings.errorRequired;
    });
    if (Object.keys(missing).length > 0) {
      setErrors(missing);
      return;
    }
    setBusy(true);
    try {
      await putEscalation(
        workspaceId,
        { id: rule.id, version },
        ordered.map((step) => ({
          after_minutes: step.minutes,
          notify: step.notify,
          target_id: step.targetId,
          channel: step.channel,
        })),
      );
      edit(null);
      setSaved(true);
      onChanged();
    } catch (cause) {
      if (cause instanceof StaleVersionError) {
        // The draft stays; the new record comes with the next read.
        setStale(true);
        onChanged();
      } else {
        const found = fieldErrors(strings, cause);
        setErrors(found);
        // A pointer of a step shows beside its field.
        if (!Object.keys(found).some((field) => /^\/escalation\/\d+\//.test(field))) {
          setError(writeError(strings, cause));
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const save = (event: React.FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    if (!stale) void write(baseVersion);
  };

  const priority = Math.min(3, Math.max(1, rule.priority)) as 1 | 2 | 3;
  return (
    <ListItem>
      <Heading level={3} id={`web06-rule-${rule.id}`}>
        <AlarmMark level={priority} label={rule.name} />
      </Heading>
      {!draft && steps.length === 0 && <span>{strings.escalationNone}</span>}
      {!draft && steps.length > 0 && (
        <List ordered className="web06-steps">
          {steps.map((step) => (
            <ListItem key={step.after_minutes}>
              {step.after_minutes} {strings.minutesShort} → {targetName(strings, targets, step)} ·{' '}
              {step.channel === 'push' ? strings.push : strings.email}
            </ListItem>
          ))}
        </List>
      )}
      {editable && !draft && (
        <div className="web06-actions">
          <Button variant="secondary" aria-describedby={`web06-rule-${rule.id}`} onPress={open}>
            {strings.editChain}
          </Button>
        </div>
      )}
      {editable && draft && (
        <Form
          className="web06-editor"
          aria-labelledby={`web06-rule-${rule.id}`}
          noValidate
          onSubmit={save}
        >
          {draft.map((step, i) => {
            const at = (field: string) => errorAt(errors, `/escalation/${i}/${field}`);
            const known = targets[step.notify];
            const options =
              step.targetId && !known.some((option) => option.value === step.targetId)
                ? [...known, { value: step.targetId, label: strings.targetUnknown }]
                : known;
            return (
              <FieldSet key={step.key} className="web06-row" disabled={busy}>
                <Legend>
                  {strings.step} {i + 1}
                </Legend>
                <div className="web06-fields">
                  <NumberField
                    label={strings.minutes}
                    value={step.minutes}
                    formatOptions={{ maximumFractionDigits: 0, useGrouping: false }}
                    validationBehavior="aria"
                    isInvalid={at('after_minutes') !== undefined}
                    errorMessage={at('after_minutes')}
                    onChange={(minutes) => change(step.key, { minutes })}
                  />
                  <SelectField
                    label={strings.targetKind}
                    value={step.notify}
                    options={[
                      { value: 'user', label: strings.targetUser },
                      { value: 'role', label: strings.targetRole },
                      { value: 'group', label: strings.targetGroup },
                    ]}
                    validationBehavior="aria"
                    isInvalid={at('notify') !== undefined}
                    errorMessage={at('notify')}
                    onChange={(notify) =>
                      change(step.key, { notify: notify as Target, targetId: '' })
                    }
                  />
                  <SelectField
                    label={strings.target}
                    placeholder={strings.targetPlaceholder}
                    value={step.targetId || null}
                    options={options}
                    validationBehavior="aria"
                    isInvalid={at('target_id') !== undefined}
                    errorMessage={at('target_id')}
                    onChange={(targetId) => change(step.key, { targetId })}
                  />
                  <SelectField
                    label={strings.channel}
                    value={step.channel}
                    options={[
                      { value: 'push', label: strings.push },
                      { value: 'email', label: strings.email },
                    ]}
                    validationBehavior="aria"
                    isInvalid={at('channel') !== undefined}
                    errorMessage={at('channel')}
                    onChange={(channel) =>
                      change(step.key, { channel: channel as Draft['channel'] })
                    }
                  />
                </div>
                <div className="web06-actions">
                  <Button
                    variant="destructive"
                    onPress={() => edit(draft.filter((other) => other.key !== step.key))}
                  >
                    {strings.removeStep}
                  </Button>
                </div>
              </FieldSet>
            );
          })}
          {stale && (
            <StaleNotice
              busy={busy}
              ready={rule.version !== baseVersion}
              onLoad={open}
              onSaveAgain={() => void write(rule.version)}
              onRetry={onChanged}
            />
          )}
          {draft.length >= MAX_STEPS && <p className="web06-hint">{strings.stepLimit}</p>}
          <div className="web06-actions">
            <Button
              variant="secondary"
              isDisabled={busy || draft.length >= MAX_STEPS}
              onPress={add}
            >
              {strings.addStep}
            </Button>
            <Button type="submit" variant="secondary" isDisabled={busy || stale}>
              {strings.saveChain}
            </Button>
            <Button variant="secondary" isDisabled={busy} onPress={() => edit(null)}>
              {strings.cancel}
            </Button>
          </div>
        </Form>
      )}
      {error && <FormError>{error}</FormError>}
      {saved && <span role="status">{strings.saved}</span>}
    </ListItem>
  );
}
