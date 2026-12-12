import { useState, type FormEvent } from 'react';
import { StaleVersionError } from '../api/errors';
import { createAlertRule, updateAlertRule, type AlertRule } from './api';
import type { AlertText } from './text';

interface Props {
  workspaceId: string;
  strings: AlertText;
  rule: AlertRule | null;
  onSaved: () => void;
  onCancel: () => void;
  onStale: () => void;
}

export default function AlertRuleForm({
  workspaceId,
  strings,
  rule,
  onSaved,
  onCancel,
  onStale,
}: Props) {
  const condition =
    rule?.condition && typeof rule.condition === 'object'
      ? (rule.condition as Record<string, unknown>)
      : {};
  const [name, setName] = useState(rule?.name ?? '');
  const [measurement, setMeasurement] = useState(
    typeof condition.measurement === 'string' ? condition.measurement : 'temp_c',
  );
  const [operator, setOperator] = useState<'gt' | 'gte' | 'lt' | 'lte'>(
    typeof condition.op === 'string' &&
      (condition.op === 'gt' ||
        condition.op === 'gte' ||
        condition.op === 'lt' ||
        condition.op === 'lte')
      ? condition.op
      : 'gt',
  );
  const [value, setValue] = useState(
    typeof condition.value === 'number' ? String(condition.value) : '22',
  );
  const [cooldown, setCooldown] = useState(
    typeof condition.cooldown_min === 'number' ? String(condition.cooldown_min) : '60',
  );
  const [priority, setPriority] = useState(String(rule?.priority ?? 2));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const numericValue = Number(value);
    const numericCooldown = Number(cooldown);
    const numericPriority = Number(priority);
    if (
      name.trim() === '' ||
      measurement.trim() === '' ||
      !Number.isFinite(numericValue) ||
      !Number.isFinite(numericCooldown) ||
      numericCooldown < 0 ||
      !Number.isInteger(numericPriority) ||
      numericPriority < 1 ||
      numericPriority > 3
    ) {
      setError(strings.error);
      return;
    }
    const conditionBody = {
      schema_version: 1,
      measurement: measurement.trim(),
      op: operator,
      value: numericValue,
      cooldown_min: numericCooldown,
    };
    setBusy(true);
    setError(null);
    try {
      if (rule) {
        await updateAlertRule(
          workspaceId,
          rule.id,
          { name: name.trim(), priority: numericPriority, condition: conditionBody },
          rule.version,
        );
      } else {
        await createAlertRule(workspaceId, {
          name: name.trim(),
          priority: numericPriority,
          condition: conditionBody,
        });
      }
      onSaved();
    } catch (caught) {
      if (caught instanceof StaleVersionError) onStale();
      else setError(strings.error);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="alerts__form"
      onSubmit={submit}
      noValidate
      aria-label={rule ? strings.edit : strings.create}
    >
      <label htmlFor="alert-name">{strings.name}</label>
      <input
        id="alert-name"
        value={name}
        maxLength={200}
        onChange={(event) => setName(event.target.value)}
      />
      <label htmlFor="alert-measurement">{strings.measurement}</label>
      <input
        id="alert-measurement"
        value={measurement}
        onChange={(event) => setMeasurement(event.target.value)}
      />
      <label htmlFor="alert-operator">{strings.operator}</label>
      <select
        id="alert-operator"
        value={operator}
        onChange={(event) => setOperator(event.target.value as 'gt' | 'gte' | 'lt' | 'lte')}
      >
        <option value="gt">&gt;</option>
        <option value="gte">&gt;=</option>
        <option value="lt">&lt;</option>
        <option value="lte">&lt;=</option>
      </select>
      <label htmlFor="alert-value">{strings.value}</label>
      <input
        id="alert-value"
        type="number"
        step="any"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <label htmlFor="alert-cooldown">{strings.cooldown}</label>
      <input
        id="alert-cooldown"
        type="number"
        min="0"
        step="1"
        value={cooldown}
        onChange={(event) => setCooldown(event.target.value)}
      />
      <label htmlFor="alert-priority">{strings.priority}</label>
      <input
        id="alert-priority"
        type="number"
        min="1"
        max="3"
        step="1"
        value={priority}
        onChange={(event) => setPriority(event.target.value)}
      />
      {error && <p role="alert">{error}</p>}
      <div className="alerts__actions">
        <button type="submit" disabled={busy}>
          {strings.save}
        </button>
        <button type="button" onClick={onCancel} disabled={busy}>
          {strings.cancel}
        </button>
      </div>
    </form>
  );
}
