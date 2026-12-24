import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { ChangeEvent, ComponentProps, ReactNode } from 'react';
import { ShiftsPanel } from './ShiftsPanel';
import { putShifts } from './api';
import type { Member, Role, ShiftList } from './api';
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

  type CheckboxProps = {
    label: string;
    isSelected?: boolean;
    onChange?: (on: boolean) => void;
  };

  const Checkbox = ({ label, isSelected, onChange }: CheckboxProps) =>
    createElement(
      'label',
      null,
      createElement('input', {
        type: 'checkbox',
        checked: isSelected ?? false,
        onChange: (event: ChangeEvent<HTMLInputElement>) => onChange?.(event.target.checked),
      }),
      label,
    );

  type TextFieldProps = {
    label: string;
    value?: string;
    onChange?: (value: string) => void;
    isInvalid?: boolean;
    errorMessage?: string;
  };

  const TextField = ({ label, value, onChange, isInvalid, errorMessage }: TextFieldProps) =>
    createElement(
      'div',
      null,
      createElement(
        'label',
        null,
        label,
        createElement('input', {
          value: value ?? '',
          onChange: (event: ChangeEvent<HTMLInputElement>) => onChange?.(event.target.value),
        }),
      ),
      isInvalid && errorMessage ? createElement('span', { role: 'alert' }, errorMessage) : null,
    );

  return { Button, Checkbox, TextField };
});

vi.mock('../../api/client', () => ({
  newUuid: () => 'uuid-1',
}));

vi.mock('../../i18n/catalog', () => ({
  resolveLocale: () => 'en',
}));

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
    shifts: 'Shifts',
    shiftsHint: 'Shifts hint',
    shiftsEmpty: 'No shifts',
    member: 'Member',
    memberCount: 'members',
    editShifts: 'Edit shifts',
    shift: 'Shift',
    shiftName: 'Shift name',
    shiftStart: 'Start',
    shiftEnd: 'End',
    timezone: 'Timezone',
    shiftDays: 'Days',
    shiftMembers: 'Members',
    removeShift: 'Remove shift',
    addShift: 'Add shift',
    saveShifts: 'Save shifts',
    cancel: 'Cancel',
    saved: 'Saved',
    shiftInUse: 'Shift is used by {rule}',
  };
  return { web06Text: () => strings };
});

vi.mock('./api', () => ({
  putShifts: vi.fn(() => Promise.resolve()),
}));

const strings = web06Text();

const member = { id: 'm1', user_id: 'u1', status: 'active' } as unknown as Member;
const role = { id: 'r1', name: 'Brewer' } as unknown as Role;

function makeList(overrides: { etag?: string; shifts?: unknown[] } = {}): ShiftList {
  return {
    etag: overrides.etag ?? 'etag-1',
    shifts: overrides.shifts ?? [
      {
        id: 's1',
        name: 'Morning',
        days: [1, 2, 3, 4, 5],
        start: '08:00',
        end: '16:00',
        timezone: 'Europe/Istanbul',
        member_ids: ['m1'],
      },
    ],
  } as unknown as ShiftList;
}

function renderPanel(overrides: Partial<ComponentProps<typeof ShiftsPanel>> = {}) {
  const props = {
    workspaceId: 'ws1',
    list: makeList(),
    members: [member],
    roles: [role],
    userId: 'u1',
    timezone: 'Europe/Istanbul',
    editable: true,
    onChanged: vi.fn(),
    ...overrides,
  } as ComponentProps<typeof ShiftsPanel>;
  return { ...render(<ShiftsPanel {...props} />), props };
}

function newStaleVersionError(): Error {
  const Ctor = StaleVersionError as unknown as new () => Error;
  return new Ctor();
}

beforeEach(() => {
  vi.mocked(putShifts).mockReset();
  vi.mocked(putShifts).mockResolvedValue(undefined as never);
  vi.mocked(fieldErrors).mockReset();
  vi.mocked(fieldErrors).mockReturnValue({});
});

describe('ShiftsPanel', () => {
  it('shows the stored shifts', () => {
    renderPanel();
    expect(screen.getByRole('heading', { name: strings.shifts })).toBeTruthy();
    expect(screen.getByText('Morning')).toBeTruthy();
    expect(screen.getByText(/08:00/)).toBeTruthy();
    expect(screen.getByText(/Member m1/)).toBeTruthy();
  });

  it('shows the empty state', () => {
    renderPanel({ list: makeList({ shifts: [] }) });
    expect(screen.getByText(strings.shiftsEmpty)).toBeTruthy();
  });

  it('creates a shift with the exact request body', async () => {
    renderPanel({ list: makeList({ shifts: [] }) });
    fireEvent.click(screen.getByRole('button', { name: strings.editShifts }));
    fireEvent.click(screen.getByRole('button', { name: strings.addShift }));
    fireEvent.change(screen.getByLabelText(strings.shiftName), {
      target: { value: 'Day' },
    });
    fireEvent.change(screen.getByLabelText(strings.shiftStart), {
      target: { value: '09:00' },
    });
    fireEvent.change(screen.getByLabelText(strings.shiftEnd), {
      target: { value: '17:00' },
    });
    fireEvent.click(screen.getByRole('button', { name: strings.saveShifts }));
    await waitFor(() => expect(putShifts).toHaveBeenCalled());
    expect(putShifts).toHaveBeenCalledWith(
      'ws1',
      [
        {
          name: 'Day',
          days: [1, 2, 3, 4, 5, 6, 0],
          start: '09:00',
          end: '17:00',
          timezone: 'Europe/Istanbul',
          member_ids: [],
        },
      ],
      'etag-1',
      expect.any(String),
    );
  });

  it('saves an edit with the version that the draft was opened with', async () => {
    const { rerender, props } = renderPanel();
    fireEvent.click(screen.getByRole('button', { name: strings.editShifts }));
    rerender(<ShiftsPanel {...props} list={makeList({ etag: 'etag-2' })} />);
    fireEvent.change(screen.getByLabelText(strings.shiftName), {
      target: { value: 'Morning edited' },
    });
    fireEvent.click(screen.getByRole('button', { name: strings.saveShifts }));
    await waitFor(() => expect(putShifts).toHaveBeenCalled());
    expect(putShifts).toHaveBeenCalledWith(
      'ws1',
      [
        {
          id: 's1',
          name: 'Morning edited',
          days: [1, 2, 3, 4, 5],
          start: '08:00',
          end: '16:00',
          timezone: 'Europe/Istanbul',
          member_ids: ['m1'],
        },
      ],
      'etag-1',
      expect.any(String),
    );
  });

  it('keeps the typed input when the server reports a conflict', async () => {
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: strings.editShifts }));
    fireEvent.change(screen.getByLabelText(strings.shiftName), {
      target: { value: 'Typed name' },
    });
    vi.mocked(putShifts).mockRejectedValueOnce(newStaleVersionError());
    fireEvent.click(screen.getByRole('button', { name: strings.saveShifts }));
    expect(await screen.findByText('Stale notice')).toBeTruthy();
    expect((screen.getByLabelText(strings.shiftName) as HTMLInputElement).value).toBe('Typed name');
  });

  it('shows a field error at its field', async () => {
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: strings.editShifts }));
    vi.mocked(fieldErrors).mockReturnValueOnce({ '/shifts/0/name': 'Name is bad' });
    vi.mocked(putShifts).mockRejectedValueOnce(new Error('bad request'));
    fireEvent.click(screen.getByRole('button', { name: strings.saveShifts }));
    expect(await screen.findByText('Name is bad')).toBeTruthy();
  });

  it('removes a shift and saves the empty list', async () => {
    renderPanel();
    fireEvent.click(screen.getByRole('button', { name: strings.editShifts }));
    fireEvent.click(screen.getByRole('button', { name: strings.removeShift }));
    fireEvent.click(screen.getByRole('button', { name: strings.saveShifts }));
    await waitFor(() => expect(putShifts).toHaveBeenCalled());
    expect(putShifts).toHaveBeenCalledWith('ws1', [], 'etag-1', expect.any(String));
  });

  it('hides the edit action without permission', () => {
    renderPanel({ editable: false });
    expect(screen.queryByRole('button', { name: strings.editShifts })).toBeNull();
    expect(screen.getByText('Morning')).toBeTruthy();
  });
});
