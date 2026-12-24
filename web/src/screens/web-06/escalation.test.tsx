import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, StaleVersionError } from '../../api/errors';
import { OnCallSection } from './OnCallSection';
import type { OnCallSectionProps } from './OnCallSection';

const api = vi.hoisted(() => ({
  listAlertRules: vi.fn(),
  putEscalation: vi.fn(),
  listShifts: vi.fn(),
  putShifts: vi.fn(),
  listMembers: vi.fn(),
  listRoles: vi.fn(),
}));

vi.mock('./api', () => api);

const member = {
  id: '00000000-0000-4000-8000-00000000aaaa',
  user_id: 'user-1',
  status: 'active',
  assignments: [{ role_id: 'role-1' }],
};
const shift = {
  id: 'shift-1',
  name: 'Night',
  days: [1, 2],
  start: '22:00',
  end: '06:00',
  timezone: 'Europe/London',
  member_ids: [member.id],
};
const rule = {
  id: 'rule-1',
  name: 'Fermenter too warm',
  priority: 1,
  version: 4,
  escalation: [{ after_minutes: 10, notify: 'role', target_id: 'brewmaster', channel: 'push' }],
};

const problem = (status: number, field: string, code: string) =>
  new ApiError(status, {
    type: '/errors/x',
    title: 'x',
    status,
    code: status === 403 ? 'forbidden' : 'validation_failed',
    request_id: 'request',
    errors: [{ field, code }],
  });

function show(props: Partial<OnCallSectionProps> = {}) {
  render(
    <OnCallSection
      workspaceId="ws-1"
      business
      canManage
      canWrite
      canRecord
      userId="user-1"
      timezone="Europe/London"
      {...props}
    />,
  );
}

async function openChain() {
  fireEvent.click(await screen.findByRole('button', { name: 'Edit escalation' }));
  return screen.getByRole('form', { name: 'Fermenter too warm' });
}

beforeEach(() => {
  localStorage.setItem('demleme.locale', 'en');
  for (const mock of Object.values(api)) mock.mockReset();
  api.listAlertRules.mockResolvedValue([rule]);
  api.listShifts.mockResolvedValue({ shifts: [shift], etag: '"3"' });
  api.listMembers.mockResolvedValue([member]);
  api.listRoles.mockResolvedValue([
    { id: 'role-1', name: 'Brewmaster', template_key: 'brewmaster' },
  ]);
  api.putEscalation.mockResolvedValue(rule);
  api.putShifts.mockResolvedValue(undefined);
});

afterEach(cleanup);

describe('E57 shifts and escalation', () => {
  it('gives only the reason in a Home workspace and reads nothing', () => {
    show({ business: false });
    expect(screen.getByRole('status')).toHaveTextContent('only in a Business workspace');
    for (const mock of Object.values(api)) expect(mock).not.toHaveBeenCalled();
  });

  it('is read only without the manage permission', async () => {
    show({ canManage: false });
    expect(await screen.findByText(/10 min → Role: brewmaster · Push/)).toBeInTheDocument();
    expect(screen.getByText(/permission to manage the workspace/)).toBeInTheDocument();
    expect(screen.getByText('1 members')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Edit/ })).not.toBeInTheDocument();
    expect(api.listMembers).not.toHaveBeenCalled();
  });

  it('keeps the chains when the role list is refused', async () => {
    api.listRoles.mockRejectedValue(new ApiError(403, null));
    show();
    expect(await screen.findByText(/permission to manage users/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit escalation' })).toBeInTheDocument();
  });

  it('adds a step and sends the chain in the order of the minutes', async () => {
    api.listAlertRules.mockResolvedValue([
      {
        ...rule,
        escalation: [
          { after_minutes: 30, notify: 'group', target_id: 'shift-1', channel: 'email' },
          ...rule.escalation,
        ],
      },
    ]);
    show();
    const form = await openChain();
    const minutes = within(form).getAllByRole('textbox', { name: 'Minutes after the alert' });
    fireEvent.change(minutes[0]!, { target: { value: '45' } });
    fireEvent.blur(minutes[0]!);
    fireEvent.change(minutes[1]!, { target: { value: '5' } });
    fireEvent.blur(minutes[1]!);
    fireEvent.click(within(form).getByRole('button', { name: 'Save escalation' }));
    await waitFor(() =>
      expect(api.putEscalation).toHaveBeenCalledWith('ws-1', expect.anything(), [
        { after_minutes: 5, notify: 'group', target_id: 'shift-1', channel: 'email' },
        { after_minutes: 45, notify: 'role', target_id: 'brewmaster', channel: 'push' },
      ]),
    );
  });

  it('asks for the minutes and the target of a new step before it sends', async () => {
    show();
    const form = await openChain();
    fireEvent.click(within(form).getByRole('button', { name: 'Add step' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Save escalation' }));
    expect(await within(form).findByText('Enter a whole number from 1 to 1440.')).toBeVisible();
    expect(within(form).getByText('Enter a value.')).toBeVisible();
    expect(api.putEscalation).not.toHaveBeenCalled();
  });

  it('removes the last step with an empty list', async () => {
    show();
    const form = await openChain();
    fireEvent.click(within(form).getByRole('button', { name: 'Remove step' }));
    fireEvent.click(within(form).getByRole('button', { name: 'Save escalation' }));
    await waitFor(() =>
      expect(api.putEscalation).toHaveBeenCalledWith('ws-1', expect.anything(), []),
    );
  });

  it('shows a server error beside its field', async () => {
    api.putEscalation.mockRejectedValue(
      problem(422, '/escalation/0/target_id', 'reference_not_found'),
    );
    show();
    const form = await openChain();
    fireEvent.click(within(form).getByRole('button', { name: 'Save escalation' }));
    const message = await within(form).findByText('This record does not exist in the workspace.');
    expect(message.closest('.kit-select')).toHaveTextContent('Target');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('keeps the chain draft after another write and saves it on the new version', async () => {
    api.putEscalation.mockRejectedValueOnce(new StaleVersionError(412, null));
    show();
    const form = await openChain();
    api.listAlertRules.mockResolvedValue([{ ...rule, version: 5, escalation: [] }]);
    fireEvent.click(within(form).getByRole('button', { name: 'Save escalation' }));
    expect(await within(form).findByText(/Another change came first/)).toBeInTheDocument();
    fireEvent.click(
      await within(form).findByRole('button', { name: 'Save my draft on the new version' }),
    );
    await waitFor(() => expect(api.putEscalation).toHaveBeenCalledTimes(2));
    expect(api.putEscalation.mock.calls[1]?.[1]).toEqual({ id: 'rule-1', version: 5 });
    expect(api.putEscalation.mock.calls[1]?.[2]).toHaveLength(1);
  });

  it('loads the new chain over the draft when the user asks', async () => {
    api.putEscalation.mockRejectedValue(new StaleVersionError(412, null));
    show();
    const form = await openChain();
    api.listAlertRules.mockResolvedValue([{ ...rule, version: 5, escalation: [] }]);
    fireEvent.click(within(form).getByRole('button', { name: 'Save escalation' }));
    fireEvent.click(await within(form).findByRole('button', { name: 'Load the new record' }));
    expect(within(form).queryByRole('group', { name: 'Step 1' })).not.toBeInTheDocument();
    expect(within(form).queryByText(/Another change came first/)).not.toBeInTheDocument();
  });

  it('sends the version of the time when the draft opened', async () => {
    show();
    const form = await openChain();
    // Another panel saves, and the read after it gives a newer rule.
    api.listAlertRules.mockResolvedValue([{ ...rule, version: 9 }]);
    fireEvent.click(screen.getByRole('button', { name: 'Edit shifts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save shifts' }));
    await waitFor(() => expect(api.listAlertRules).toHaveBeenCalledTimes(2));
    await screen.findByText('Saved.');
    fireEvent.click(within(form).getByRole('button', { name: 'Save escalation' }));
    await waitFor(() => expect(api.putEscalation).toHaveBeenCalled());
    expect(api.putEscalation.mock.calls[0]?.[1]).toEqual({ id: 'rule-1', version: 4 });
  });

  it('keeps the shift draft after another write and saves it on the new version', async () => {
    api.putShifts.mockRejectedValueOnce(new StaleVersionError(412, null));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit shifts' }));
    const name = screen.getByRole('textbox', { name: 'Shift name' });
    fireEvent.change(name, { target: { value: 'Late' } });
    api.listShifts.mockResolvedValue({ shifts: [shift], etag: '"7"' });
    fireEvent.click(screen.getByRole('button', { name: 'Save shifts' }));
    fireEvent.click(
      await screen.findByRole('button', { name: 'Save my draft on the new version' }),
    );
    await waitFor(() => expect(api.putShifts).toHaveBeenCalledTimes(2));
    expect(api.putShifts.mock.calls[1]?.[1]).toMatchObject([{ name: 'Late' }]);
    expect(api.putShifts.mock.calls[1]?.[2]).toBe('"7"');
  });

  it('names the shifts that a save on the new version removes', async () => {
    api.putShifts.mockRejectedValueOnce(new StaleVersionError(412, null));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit shifts' }));
    api.listShifts.mockResolvedValue({
      shifts: [shift, { ...shift, id: 'shift-new', name: 'Weekend' }],
      etag: '"7"',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save shifts' }));
    expect(await screen.findByText('These shifts will be removed: Weekend')).toBeInTheDocument();
    expect(
      screen.getByText('If you save your draft, it replaces the other change.'),
    ).toBeInTheDocument();
  });

  it('keeps the drafts when the read after a save fails', async () => {
    show();
    const form = await openChain();
    api.listAlertRules.mockRejectedValue(new ApiError(500, null));
    fireEvent.click(screen.getByRole('button', { name: 'Edit shifts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save shifts' }));
    expect(await screen.findByText(/could not be loaded again/)).toBeInTheDocument();
    expect(form).toBeInTheDocument();
  });

  it('keeps the shifts when the alert rules are refused', async () => {
    api.listAlertRules.mockRejectedValue(new ApiError(403, null));
    show();
    expect(await screen.findByText(/permission to view recipes/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit shifts' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit escalation' })).not.toBeInTheDocument();
  });

  it('offers no chain editor without the permission to record batches', async () => {
    show({ canRecord: false });
    expect(await screen.findByText(/permission to record batches/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit shifts' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit escalation' })).not.toBeInTheDocument();
  });

  it('brings back a shift that a rule uses and says why beside it', async () => {
    api.putShifts.mockRejectedValue(
      new ApiError(409, {
        type: '/errors/conflict',
        title: 'x',
        status: 409,
        code: 'conflict',
        request_id: 'request',
        errors: [
          {
            field: '/shifts',
            code: 'shift_in_use',
            params: { shift_id: shift.id, rule_name: rule.name },
          },
        ],
      }),
    );
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit shifts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove shift' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save shifts' }));
    const group = await screen.findByRole('group', { name: 'Shift 1' });
    expect(within(group).getByRole('alert')).toHaveTextContent('“Fermenter too warm”');
  });

  it('shows the name of a member and keeps equal names apart', async () => {
    const twin = { ...member, id: '00000000-0000-4000-8000-00000000bbbb', user_id: 'user-2' };
    api.listMembers.mockResolvedValue([
      { ...member, display_name: 'Ada' },
      { ...twin, display_name: 'Ada' },
    ]);
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit shifts' }));
    expect(screen.getByRole('checkbox', { name: 'Ada ···aaaa (you)' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Ada ···bbbb' })).toBeInTheDocument();
  });

  it('adds a shift and sends the full list with its version', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit shifts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Add shift' }));
    const added = screen.getByRole('group', { name: 'Shift 2' });
    fireEvent.change(within(added).getByRole('textbox', { name: 'Shift name' }), {
      target: { value: 'Day' },
    });
    fireEvent.change(within(added).getByLabelText('Start'), { target: { value: '06:00' } });
    fireEvent.change(within(added).getByLabelText('End'), { target: { value: '14:00' } });
    fireEvent.click(within(added).getByRole('checkbox', { name: 'Brewmaster ···aaaa (you)' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save shifts' }));
    await waitFor(() =>
      expect(api.putShifts).toHaveBeenCalledWith(
        'ws-1',
        [
          shift,
          {
            name: 'Day',
            days: [1, 2, 3, 4, 5, 6, 0],
            start: '06:00',
            end: '14:00',
            timezone: 'Europe/London',
            member_ids: [member.id],
          },
        ],
        '"3"',
        expect.any(String),
      ),
    );
  });

  it('removes a shift and shows a server error beside the time field', async () => {
    api.putShifts.mockRejectedValue(problem(422, '/shifts/0/end', 'invalid_value'));
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit shifts' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save shifts' }));
    expect(await screen.findByText('The end must differ from the start.')).toBeVisible();
    expect(screen.getByLabelText('End')).toHaveAttribute('aria-invalid', 'true');
    fireEvent.click(screen.getByRole('button', { name: 'Remove shift' }));
    expect(screen.queryByText('The end must differ from the start.')).not.toBeInTheDocument();
    api.putShifts.mockResolvedValue(undefined);
    fireEvent.click(screen.getByRole('button', { name: 'Save shifts' }));
    await waitFor(() => expect(api.putShifts.mock.calls[1]?.[1]).toEqual([]));
  });
});
