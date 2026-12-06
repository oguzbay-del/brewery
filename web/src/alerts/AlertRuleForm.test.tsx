import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import AlertRuleForm from './AlertRuleForm';
import { createAlertRule } from './api';
import type { AlertText } from './text';

vi.mock('./api', () => ({
  createAlertRule: vi.fn(),
  updateAlertRule: vi.fn(),
}));

const strings = {
  create: 'Create alert rule',
  name: 'Rule name',
  measurement: 'Measurement',
  operator: 'Operator',
  value: 'Value',
  cooldown: 'Cooldown',
  priority: 'Priority',
  save: 'Save rule',
  cancel: 'Cancel',
  error: 'The form has an error',
} as unknown as AlertText;

const createMock = vi.mocked(createAlertRule);

function renderForm() {
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  const onStale = vi.fn();
  render(
    <AlertRuleForm
      workspaceId="ws-1"
      strings={strings}
      rule={null}
      onSaved={onSaved}
      onCancel={onCancel}
      onStale={onStale}
    />,
  );
  return { onSaved, onCancel, onStale };
}

function changeField(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function submitForm() {
  fireEvent.submit(screen.getByRole('form', { name: strings.create }));
}

describe('AlertRuleForm', () => {
  beforeEach(() => {
    createMock.mockReset();
  });

  it('AlertRuleForm marks a required field as invalid when empty', () => {
    renderForm();

    const nameInput = screen.getByLabelText(strings.name) as HTMLInputElement;
    expect(nameInput.value).toBe('');

    submitForm();

    expect(screen.getByRole('alert').textContent).toBe(strings.error);
    expect(createMock).not.toHaveBeenCalled();
  });

  it('AlertRuleForm submits the entered values', async () => {
    const { onSaved } = renderForm();
    changeField(strings.name, 'Mash temperature');
    changeField(strings.operator, 'lt');
    changeField(strings.value, '64.5');
    changeField(strings.cooldown, '15');
    changeField(strings.priority, '1');

    submitForm();

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(createMock).toHaveBeenCalledWith('ws-1', {
      name: 'Mash temperature',
      priority: 1,
      condition: {
        schema_version: 1,
        measurement: 'temp_c',
        op: 'lt',
        value: 64.5,
        cooldown_min: 15,
      },
    });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('AlertRuleForm shows the server error', async () => {
    const { onSaved, onStale } = renderForm();
    createMock.mockRejectedValueOnce(new Error('HTTP 500 (internal)'));
    changeField(strings.name, 'Mash temperature');

    submitForm();

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(strings.error));
    expect(onSaved).not.toHaveBeenCalled();
    expect(onStale).not.toHaveBeenCalled();
  });
});
