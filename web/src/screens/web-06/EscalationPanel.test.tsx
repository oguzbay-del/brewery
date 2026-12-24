import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { ChangeEvent, ComponentProps, ReactNode } from 'react';
import { EscalationPanel } from './EscalationPanel';
import { putEscalation } from './api';
import type { AlertRule, Member, NotificationShift, Role } from './api';
import { fieldErrors } from './onCall';
import { web06Text } from './text';
import { StaleVersionError } from '../../api/errors';

vi.mock('../../kit', async () => {
  const { createElement } = await import('react');

  type ButtonProps = {
    children?: ReactNode;
    onPress?: () => void;
    isDisabled?: boolean;
    type?: 'button' | 'submit' | 'reset';
    'aria-describedby'?: string;
  };

  const Button = ({ children, onPress, isDisabled, type, ...rest }: ButtonProps) => {
    const aria = rest['aria-describedby'];
    return createElement(
      'button',
      {
        type: type ?? 'button',
        onClick: onPress,
        disabled: isDisabled,
        ...(aria ? { 'aria-describedby': aria } : {}),
      },
      children,
    );
  };

  type NumberFieldProps = {
    label: string;
    value?: number;
    onChange?: (value: number) => void;
    isInvalid?: boolean;
    errorMessage?: string;
  };

  const NumberField = ({ label, value, onChange, isInvalid, errorMessage }: NumberFieldProps) => {
    const inputValue = typeof value === 'number' && !Number.isNaN(value) ? value : '';
    return createElement(
      'div',
      null,
      createElement(
        'label',
        null,
        label,
        createElement('input', {
          type: 'number',
          value: inputValue,
          onChange: (event: ChangeEvent<HTMLInputElement>) =>
            onChange?.(event.target.value === '' ? Number.NaN : Number(event.target.value)),
        }),
      ),
      isInvalid && errorMessage ? createElement('span', { role: 'alert' }, errorMessage) : null,
    );
  };

  type SelectOption = { value: string; label: string };
  type SelectFieldProps = {
    label: string;
    value?: string | null;
    options: SelectOption[];
    placeholder?: string;
    onChange?: (value: string) => void;
    isInvalid?: boolean;
    errorMessage?: string;
  };

  const SelectField = ({
    label,
    value,
    options,
    placeholder,
    onChange,
    isInvalid,
    errorMessage,
  }: SelectFieldProps) =>
    createElement(
      'div',
      null,
      createElement(
        'label',
        null,
        label,
        createElement(
          'select',
          {
            value: value ?? '',
            onChange: (event: ChangeEvent<HTMLSelectElement>) => onChange?.(event.target.value),
          },
          placeholder ? createElement('option', { key: '', value: '' }, placeholder) : null,
          options.map((option) =>
            createElement('option', { key: option.value, value: option.value }, option.label),
          ),
        ),
      ),
      isInvalid && errorMessage ? createElement('span', { role: 'alert' }, errorMessage) : null,
    );

  type AlarmMarkProps = { level: number; label: string };
  const AlarmMark = ({ label }: AlarmMarkProps) => createElement('span', null, label);

  return { AlarmMark, Button, NumberField, SelectField };
});

// Each draft step needs its own key: the panel removes a step by its key.
vi.mock('../../api/client', () => {
  let counter = 0;
  return { newUuid: () => `uuid-${++counter}` };
});

vi.mock('../../api/errors', () => {
  class StaleVersionError extends Error {}

  class ApiError extends Error {
    status: number;
    code: string;
    errors: { code: string; params?: Record<string, unknown> }[];
    requestId: string | null;
    problem: unknown;

    constructor(status: number) {
      super(`HTTP ${status}`);
      this.status = status;
      this.code = 'error';
      this.errors = [];
      this.requestId = null;
      this.problem = null;
    }
  }

  return { ApiError, StaleVersionError };
});

vi.mock('./onCall', () => ({
  errorAt: (errors: Record<string, string>, path: string) => errors[path],
  fieldErrors: vi.fn(() => ({})),
  memberLabel: (...args: [unknown, { id: string }]) => `Member ${args[1].id}`,
  writeError: (...args: [unknown, unknown]) => {
    const cause = args[1];
    return cause instanceof Error ? cause.message : 'Write failed';
  },
}));

vi.mock('./ApiState', async () => {
  const { createElement } = await import('react');
  return {
    FormError: ({ children }: { children?: ReactNode }) =>
      createElement('div', { role: 'alert' }, children),
    StaleNotice: () => createElement('div', null, 'Stale notice'),
  };
});

vi.mock('./text', () => {
  const strings = {
    escalation: 'Escalation',
    escalationHint: 'Escalation hint',
    recordNeeded: 'Record needed',
    escalationRulesEmpty: 'No alert rules',
    escalationNone: 'No escalation',
    minutesShort: 'min',
    push: 'Push',
    email: 'Email',
    editChain: 'Edit chain',
    step: 'Step',
    minutes: 'Minutes',
    targetKind: 'Target kind',
    targetUser: 'User',
    targetRole: 'Role',
    targetGroup: 'Group',
    target: 'Target',
    targetPlaceholder: 'Select target',
    channel: 'Channel',
    removeStep: 'Remove step',
    addStep: 'Add step',
    saveChain: 'Save chain',
    cancel: 'Cancel',
    saved: 'Saved',
    stepLimit: 'Step limit',
    errorMinutes: 'Minutes are required',
    errorRequired: 'Target is required',
    targetUnknown: 'Unknown target',
  };
  return { web06Text: () => strings };
});

vi.mock('./api', () => ({
  putEscalation: vi.fn(() => Promise.resolve()),
}));

const strings = web06Text();

const member = { id: 'm1', user_id: 'u1', status: 'active' } as unknown as Member;
const role = { id: 'r1', name: 'Brewer', template_key: 'brewer' } as unknown as Role;
const shift = { id: 's1', name: 'Morning' } as unknown as NotificationShift;

function makeRule(
  overrides: { id?: string; version?: number; escalation?: unknown[] } = {},
): AlertRule {
  return {
    id: overrides.id ?? 'rule-1',
    name: 'Temp alarm',
    version: overrides.version ?? 1,
    priority: 2,
    escalation: overrides.escalation ?? [
      { after_minutes: 5, notify: 'user', target_id: 'u1', channel: 'push' },
      { after_minutes: 10, notify: 'role', target_id: 'brewer', channel: 'email' },
      { after_minutes: 15, notify: 'group', target_id: 's1', channel: 'push' },
    ],
  } as unknown as AlertRule;
}

function renderPanel(overrides: Partial<ComponentProps<typeof EscalationPanel>> = {}) {
  const props = {
    workspaceId: 'ws1',
    rules: [makeRule()],
    shifts: [shift],
    members: [member],
    roles: [role],
    userId: 'u1',
    editable: true,
    onChanged: vi.fn(),
    ...overrides,
  } as ComponentProps<typeof EscalationPanel>;
  return { ...render(<EscalationPanel {...props} />), props };
}

function newStaleVersionError(): Error {
  const Ctor = StaleVersionError as unknown as new () => Error;
  return new Ctor();
}

beforeEach(() => {
  vi.mocked(putEscalation).mockReset();
  vi.mocked(putEscalation).mockResolvedValue(undefined as never);
  vi.mocked(fieldErrors).mockReset();
  vi.mocked(fieldErrors).mockReturnValue({});
});

describe('EscalationPanel', () => {
  it('shows the rules and their escalation steps', () => {
    renderPanel();
    expect(screen.getByRole('heading', { name: strings.escalation })).toBeTruthy();
    expect(screen.getByText('5 min → Member m1 · Push')).toBeTruthy();
    expect(screen.getByText('10 min → Brewer · Email')).toBeTruthy();
    expect(screen.getByText('15 min → Morning · Push')).toBeTruthy();
  });

  it('shows the empty state when there are no rules', () => {
    renderPanel({ rules: [] });
    expect(screen.getByText(strings.escalationRulesEmpty)).toBeTruthy();
  });

  it('shows an empty chain for a rule without steps', () => {
    renderPanel({ rules: [makeRule({ escalation: [] })] });
    expect(screen.getByText(strings.escalationNone)).toBeTruthy();
  });

  it('creates a step with the exact request body', async () => {
    renderPanel({ rules: [makeRule({ escalation: [] })] });
    fireEvent.click(screen.getByRole('button', { name: strings.editChain }));
    fireEvent.click(screen.getByRole('button', { name: strings.addStep }));
    fireEvent.change(screen.getByLabelText(strings.minutes), {
      target: { value: '5' },
    });
    fireEvent.change(screen.getByLabelText(strings.target), {
      target: { value: 'brewer' },
    });
    fireEvent.change(screen.getByLabelText(strings.channel), {
      target: { value: 'email' },
    });
    fireEvent.click(screen.getByRole('button', { name: strings.saveChain }));
    await waitFor(() => expect(putEscalation).toHaveBeenCalled());
    expect(putEscalation).toHaveBeenCalledWith('ws1', { id: 'rule-1', version: 1 }, [
      { after_minutes: 5, notify: 'role', target_id: 'brewer', channel: 'email' },
    ]);
  });

  it('saves an edit with the version that the draft was opened with', async () => {
    const rule = makeRule({
      version: 2,
      escalation: [{ after_minutes: 5, notify: 'user', target_id: 'u1', channel: 'push' }],
    });
    const { rerender, props } = renderPanel({ rules: [rule] });
    fireEvent.click(screen.getByRole('button', { name: strings.editChain }));
    rerender(
      <EscalationPanel {...props} rules={[{ ...rule, version: 3 } as unknown as AlertRule]} />,
    );
    fireEvent.change(screen.getByLabelText(strings.minutes), {
      target: { value: '7' },
    });
    fireEvent.click(screen.getByRole('button', { name: strings.saveChain }));
    await waitFor(() => expect(putEscalation).toHaveBeenCalled());
    expect(putEscalation).toHaveBeenCalledWith('ws1', { id: 'rule-1', version: 2 }, [
      { after_minutes: 7, notify: 'user', target_id: 'u1', channel: 'push' },
    ]);
  });

  it('keeps the typed input when the server reports a conflict', async () => {
    const rule = makeRule({
      escalation: [{ after_minutes: 5, notify: 'user', target_id: 'u1', channel: 'push' }],
    });
    renderPanel({ rules: [rule] });
    fireEvent.click(screen.getByRole('button', { name: strings.editChain }));
    fireEvent.change(screen.getByLabelText(strings.minutes), {
      target: { value: '9' },
    });
    vi.mocked(putEscalation).mockRejectedValueOnce(newStaleVersionError());
    fireEvent.click(screen.getByRole('button', { name: strings.saveChain }));
    expect(await screen.findByText('Stale notice')).toBeTruthy();
    expect((screen.getByLabelText(strings.minutes) as HTMLInputElement).value).toBe('9');
  });

  it('shows a field error at its field', async () => {
    const rule = makeRule({
      escalation: [{ after_minutes: 5, notify: 'user', target_id: 'u1', channel: 'push' }],
    });
    renderPanel({ rules: [rule] });
    fireEvent.click(screen.getByRole('button', { name: strings.editChain }));
    vi.mocked(fieldErrors).mockReturnValueOnce({
      '/escalation/0/after_minutes': 'Bad minutes',
    });
    vi.mocked(putEscalation).mockRejectedValueOnce(new Error('bad request'));
    fireEvent.click(screen.getByRole('button', { name: strings.saveChain }));
    expect(await screen.findByText('Bad minutes')).toBeTruthy();
  });

  it('removes a step and saves the remaining chain', async () => {
    const rule = makeRule({
      escalation: [
        { after_minutes: 5, notify: 'user', target_id: 'u1', channel: 'push' },
        { after_minutes: 10, notify: 'role', target_id: 'brewer', channel: 'email' },
      ],
    });
    renderPanel({ rules: [rule] });
    fireEvent.click(screen.getByRole('button', { name: strings.editChain }));
    const firstStep = screen.getByRole('group', { name: `${strings.step} 1` });
    fireEvent.click(within(firstStep).getByRole('button', { name: strings.removeStep }));
    fireEvent.click(screen.getByRole('button', { name: strings.saveChain }));
    await waitFor(() => expect(putEscalation).toHaveBeenCalled());
    expect(putEscalation).toHaveBeenCalledWith('ws1', { id: 'rule-1', version: 1 }, [
      { after_minutes: 10, notify: 'role', target_id: 'brewer', channel: 'email' },
    ]);
  });

  it('hides the edit action without permission', () => {
    renderPanel({ editable: false });
    expect(screen.queryByRole('button', { name: strings.editChain })).toBeNull();
    expect(screen.getByText('5 min → Member m1 · Push')).toBeTruthy();
  });
});
