import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));
const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  apiFetch,
}));

import type { Notification } from '../notifications/inbox/api';
import { noticeHash } from '../notifications/inbox/tradeNotices';
import type {
  ChecklistRun,
  ChecklistTask,
  ChecklistTemplate,
  ChecklistTrigger,
  InstructionVersion,
  WorkInstruction,
} from './checklistsApi';
import { TradeRoute, type TradeRouteProps } from './TradeRoute';

const MANAGER = ['checklists.view', 'checklists.manage'];
const OPERATOR = ['checklists.view', 'batch.record'];
const T = '/v1/workspaces/w1/trade';
const page = (...items: unknown[]) => ({ items, next_cursor: null });

const template: ChecklistTemplate = {
  id: 'tp1',
  code: 'KW',
  name: 'Keg washing check',
  description: null,
  instruction_id: 'in1',
  active: true,
  version: 3,
  steps: [
    {
      kind: 'number',
      prompt: 'Caustic temperature',
      required: true,
      min_value: 70,
      max_value: 85,
      options: [],
    },
    { kind: 'choice', prompt: 'Result', required: false, options: ['Good', 'Bad'] },
  ],
};
const trigger: ChecklistTrigger = {
  id: 'tr1',
  template_id: 'tp1',
  name: 'Every morning',
  trigger_kind: 'schedule',
  // With seconds: the field of the form has none.
  starts_at: '2027-01-05T08:00:30Z',
  recurrence_unit: 'day',
  recurrence_interval: 2,
  active: true,
  version: 5,
};
const instruction: WorkInstruction = {
  id: 'in1',
  code: 'CLN-01',
  title: 'Keg washing',
  active: true,
  approved_version_id: 'v1',
  approved_version_no: 1,
  version: 1,
};
const approved: InstructionVersion = {
  id: 'v1',
  instruction_id: 'in1',
  version_no: 1,
  status: 'approved',
  body: 'Rinse, wash, rinse.',
  approved_at: '2027-01-05T09:00:00Z',
  approved_by: 'me',
  created_at: '2027-01-04T09:00:00Z',
  version: 2,
};
const draft: InstructionVersion = {
  ...approved,
  id: 'v2',
  version_no: 2,
  status: 'draft',
  body: 'Rinse twice.',
  approved_at: null,
  approved_by: null,
  version: 4,
};
const task: ChecklistTask = {
  id: 'ct1',
  template_id: 'tp1',
  template_name: 'Keg washing check',
  trigger_id: 'tr1',
  due_at: '2027-01-06T08:00:00Z',
  status: 'open',
  overdue: true,
  version: 7,
};
const run: ChecklistRun = {
  id: 'r1',
  template_id: 'tp1',
  template_name: 'Keg washing check',
  subject: 'Line 2',
  instruction_version_id: 'v1',
  instruction_version_no: 1,
  instruction_title: 'Keg washing',
  status: 'completed',
  deviation_suggested: true,
  created_by: 'me',
  created_at: '2027-01-06T08:05:00Z',
  completed_by: 'me',
  completed_at: '2027-01-06T08:15:00Z',
  version: 2,
  steps: [
    {
      id: 's1',
      position: 1,
      kind: 'number',
      prompt: 'Caustic temperature',
      required: true,
      min_value: 70,
      max_value: 85,
      options: [],
      number: 65,
      deviation_suggested: true,
    },
    {
      id: 's2',
      position: 2,
      kind: 'checkbox',
      prompt: 'Rinsed',
      required: false,
      options: [],
      checked: false,
      deviation_suggested: false,
    },
  ],
};

interface Call {
  method?: string;
  body?: Record<string, unknown>;
  ifMatch?: string;
  idempotencyKey?: string;
}

function answers(
  write: (path: string, call: Call) => unknown = () => ({}),
  reads: Record<string, unknown> = {},
) {
  const known: Record<string, unknown> = {
    [`${T}/checklist-templates`]: page(template),
    [`${T}/checklist-templates/tp1`]: template,
    [`${T}/checklist-triggers`]: page(trigger),
    [`${T}/work-instructions`]: page(instruction),
    [`${T}/work-instructions/in1`]: instruction,
    [`${T}/work-instructions/in1/versions`]: { items: [draft, approved] },
    [`${T}/checklist-tasks`]: page(task),
    [`${T}/checklist-runs`]: page({ ...run, steps: [] }),
    [`${T}/checklist-runs/r1`]: run,
    '/v1/workspaces/w1/attachments': page(),
    ...reads,
  };
  apiFetch.mockImplementation((path: string, call: Call = {}) => {
    if (call.method) return Promise.resolve().then(() => write(path, call));
    const answer = known[path.split('?')[0] ?? ''];
    return answer === undefined
      ? Promise.reject(new Error(`No answer for ${path}`))
      : Promise.resolve(structuredClone(answer));
  });
}
const calls = () => apiFetch.mock.calls as [string, Call | undefined][];
const writes = () => calls().flatMap(([path, call]) => (call?.method ? [{ path, ...call }] : []));
const reads = () => calls().flatMap(([path, call]) => (call?.method ? [] : [path]));

function show(props: Partial<TradeRouteProps>) {
  const go = vi.fn();
  render(
    <TradeRoute
      screen="E88"
      params={{}}
      workspaceId="w1"
      mode="business"
      permissions={MANAGER}
      userId="me"
      canWrite
      go={go}
      {...props}
    />,
  );
  return go;
}
const button = (name: string | RegExp) => screen.findByRole('button', { name });
const press = async (name: string | RegExp) => fireEvent.click(await button(name));
const type = (label: string, value: string, index = 0) =>
  fireEvent.change(screen.getAllByLabelText(label)[index] as HTMLElement, { target: { value } });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('checklist templates (E88)', () => {
  it('opens the editor only with the manage right', async () => {
    answers();
    show({});
    expect(await screen.findByRole('link', { name: 'Keg washing check' })).toHaveAttribute(
      'href',
      '#/checklists/templates/tp1',
    );
    expect(screen.getByRole('link', { name: 'New template' })).toBeInTheDocument();
    cleanup();
    show({ permissions: OPERATOR });
    await screen.findByRole('link', { name: 'Keg washing check' });
    expect(screen.queryByRole('link', { name: 'New template' })).toBeNull();
    cleanup();
    show({ screen: 'E88N', permissions: OPERATOR });
    expect(screen.queryByLabelText('Code')).toBeNull();
    cleanup();
    show({ screen: 'E88N', canWrite: false });
    expect(screen.queryByLabelText('Code')).toBeNull();
    cleanup();
    show({ permissions: ['sales.view'] });
    expect(screen.queryByRole('link', { name: 'Keg washing check' })).toBeNull();
  });

  it('creates a template with the steps in the chosen order', async () => {
    answers(() => ({ ...template, id: 'tp9' }));
    const go = show({ screen: 'E88N' });
    await screen.findByLabelText('Code');
    type('Code', 'VAN');
    type('Name', 'Van check');
    type('Step text', 'Doors closed');
    await press('Add step');
    type('Step text', 'Fuel', 1);
    await press('Move up: Step 2');
    await press('Save');
    await waitFor(() => expect(go).toHaveBeenCalledWith('#/checklists/templates/tp9'));
    const [created] = writes();
    expect(created).toMatchObject({
      path: `${T}/checklist-templates`,
      body: { code: 'VAN', name: 'Van check', instruction_id: null, active: true },
    });
    expect(created?.idempotencyKey).toBeTruthy();
    expect((created?.body?.steps as { prompt: string }[]).map((step) => step.prompt)).toEqual([
      'Fuel',
      'Doors closed',
    ]);
  });

  it('sends only the changed fields, and names the option that is there twice', async () => {
    answers(() => {
      throw new ApiError(422, {
        code: 'validation_failed',
        errors: [{ field: '/steps/1/options/1', code: 'duplicate' }],
      } as never);
    });
    show({ screen: 'E88D', params: { templateId: 'tp1' } });
    await press('Edit');
    await screen.findByLabelText('Options (one on each line)');
    type('Options (one on each line)', 'Good\n\n Good ');
    await press('Save');
    expect(await screen.findByText('An option is there twice.')).toBeInTheDocument();
    expect(writes()[0]).toMatchObject({ method: 'PATCH', ifMatch: '"3"' });
    expect(Object.keys(writes()[0]?.body ?? {})).toEqual(['steps']);
    expect(writes()[0]?.body?.steps).toMatchObject([
      { kind: 'number', min_value: 70, max_value: 85 },
      { kind: 'choice', options: ['Good', 'Good'] },
    ]);
  });

  it('keeps the exact start when only the name of a trigger changed', async () => {
    answers();
    show({ screen: 'E88D', params: { templateId: 'tp1' } });
    expect(await screen.findByText(/Every 2 days/)).toBeInTheDocument();
    await press('Edit: Every morning');
    await screen.findByLabelText('First time');
    type('Name', 'Each second morning');
    await press('Save');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({ path: `${T}/checklist-triggers/tr1`, ifMatch: '"5"' });
    expect(writes()[0]?.body).toEqual({ name: 'Each second morning' });
  });

  it('adds a time trigger that runs once for anybody', async () => {
    answers();
    show({ screen: 'E88D', params: { templateId: 'tp1' } });
    await press('Add trigger');
    await screen.findByLabelText('First time');
    type('Name', 'Once');
    type('First time', '2027-02-01T09:30');
    await press('Save');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.body).toEqual({
      template_id: 'tp1',
      name: 'Once',
      trigger_kind: 'schedule',
      event_type: null,
      starts_at: new Date('2027-02-01T09:30').toISOString(),
      recurrence_unit: null,
      recurrence_interval: null,
      assigned_to: null,
      active: true,
    });
  });
});

describe('work instructions (E88)', () => {
  it('approves the draft with its version', async () => {
    answers();
    show({ screen: 'E88V', params: { instructionId: 'in1' } });
    await press('Approve');
    await press('Approve: Version 2');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: `${T}/work-instructions/in1/versions/v2/status`,
      ifMatch: '"4"',
      body: { action: 'approve' },
    });
  });

  it('starts a new version from the newest text, and only without a draft', async () => {
    answers();
    show({ screen: 'E88V', params: { instructionId: 'in1' } });
    await button('Edit the draft');
    expect(screen.queryByRole('button', { name: 'Write a new version' })).toBeNull();
    cleanup();
    answers(undefined, { [`${T}/work-instructions/in1/versions`]: { items: [approved] } });
    show({ screen: 'E88V', params: { instructionId: 'in1' } });
    await press('Write a new version');
    expect(await screen.findByLabelText('Text')).toHaveValue('Rinse, wash, rinse.');
    type('Text', 'Rinse three times.');
    await press('Save');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: `${T}/work-instructions/in1/versions`,
      body: { body: 'Rinse three times.' },
    });
  });

  it('gives an operator no steps', async () => {
    answers(undefined, { [`${T}/work-instructions/in1/versions`]: { items: [approved] } });
    show({ screen: 'E88V', params: { instructionId: 'in1' }, permissions: OPERATOR });
    expect(await screen.findByText('Rinse, wash, rinse.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Archive|Edit|Write/ })).toBeNull();
    expect(screen.queryByLabelText('Add photo')).toBeNull();
  });
});

describe('checklist tasks and history (E90)', () => {
  it('is the target of the late alert', () => {
    const item = { kind: 'checklist.late', params: { entity_id: 'ct1' } };
    expect(noticeHash(item as unknown as Notification)).toBe('#/checklists/tasks');
  });

  it('shows late tasks, and lets only a manager cancel one', async () => {
    answers();
    show({ screen: 'E90T', permissions: OPERATOR });
    expect(await screen.findByText('Overdue')).toBeInTheDocument();
    expect(reads().some((path) => path.includes('status=open&sort=due_at'))).toBe(true);
    expect(screen.queryByRole('button', { name: /^Cancel task/ })).toBeNull();
    cleanup();
    show({ screen: 'E90T' });
    await press('Cancel task: Keg washing check');
    const form = await screen.findByRole('form');
    fireEvent.click(within(form).getByRole('button', { name: 'Cancel task: Keg washing check' }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toMatchObject({
      path: `${T}/checklist-tasks/ct1/status`,
      ifMatch: '"7"',
      body: { action: 'cancel' },
    });
  });

  it('filters the history by a value out of limits', async () => {
    answers();
    show({ screen: 'E90' });
    expect(await screen.findByRole('link', { name: 'Keg washing check · Line 2' })).toHaveAttribute(
      'href',
      '#/checklists/history/r1',
    );
    fireEvent.click(screen.getByLabelText('Only with a value out of limits'));
    await waitFor(() =>
      expect(reads().some((path) => path.endsWith('checklist-runs?deviation=true'))).toBe(true),
    );
  });

  it('shows the answers and the instruction version that the list used', async () => {
    answers();
    show({ screen: 'E90D', params: { runId: 'r1' } });
    expect(await screen.findByText('65')).toBeInTheDocument();
    expect(screen.getByText('Limits: 70 to 85')).toBeInTheDocument();
    expect(screen.getByText('Not done')).toBeInTheDocument();
    expect(screen.getByText('Keg washing · Version 1')).toBeInTheDocument();
    expect(await screen.findByText('Rinse, wash, rinse.')).toBeInTheDocument();
    expect(screen.queryByText('Rinse twice.')).toBeNull();
    expect(screen.queryByRole('button', { name: /Edit|Save/ })).toBeNull();
  });
});
