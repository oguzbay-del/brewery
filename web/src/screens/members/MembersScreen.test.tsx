import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, StaleVersionError } from '../../api/errors';
import { setSessionLocale } from '../../i18n/catalog';

const api = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  ...api,
}));
const passkey = vi.hoisted(() => ({ runStepUp: vi.fn() }));
vi.mock('../e48/api', () => passkey);

import { MembersScreen } from './MembersScreen';
import { PERMISSION_GROUPS } from './permissions';

const member = (id: string, name: string, roles: string[]) => ({
  id,
  user_id: `u-${id}`,
  display_name: name,
  status: 'active',
  joined_at: '2026-11-14T10:00:00Z',
  version: 3,
  assignments: roles.map((role_id) => ({
    id: `a-${id}-${role_id}`,
    member_id: id,
    role_id,
    scope_kind: null,
    scope_id: null,
    created_at: '2026-11-14T10:00:00Z',
  })),
});
const role = (id: string, name: string, permissions: string[]) => ({
  id,
  name,
  permissions,
  template_key: null,
  landing_screen: 'sales',
  version: 7,
});
const members = [member('1', 'Ada', ['admin']), member('2', 'Ben', ['office'])];
const roles = [
  role('admin', 'Administrator', ['users.manage']),
  role('office', 'Sales Office', ['sales.view', 'future.code']),
];

/** `write` answers each change. */
function show(write: (url: string) => Promise<unknown> = () => Promise.resolve({})) {
  api.apiFetch.mockImplementation((url: string, options?: { method?: string }) => {
    if (options?.method) return write(url);
    return Promise.resolve({ items: url.endsWith('/members') ? members : roles });
  });
  render(<MembersScreen workspaceId="w" canWrite userId="u-1" />);
}
const writes = () => api.apiFetch.mock.calls.filter(([, options]) => options?.method);
const refused = (status: number, code: string, issue?: string) =>
  new ApiError(status, {
    code,
    errors: issue ? [{ field: '/', code: issue }] : [],
  } as unknown as ConstructorParameters<typeof ApiError>[1]);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => setSessionLocale('en'));
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  setSessionLocale(null);
});

describe('MembersScreen', () => {
  it('disables a member after a question, with the version of the member', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Ben' }));
    press('Disable');
    expect(writes()).toHaveLength(0);
    fireEvent.click(
      within(await screen.findByRole('dialog')).getByRole('button', { name: 'Disable' }),
    );
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual([
      '/v1/workspaces/w/members/2',
      expect.objectContaining({ method: 'PATCH', body: { status: 'disabled' }, ifMatch: '"3"' }),
    ]);
    expect(await screen.findByText('The change is saved.')).toBeInTheDocument();
  });

  it('does not offer to disable or remove the own membership', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Ada (you)' }));
    expect(screen.queryByRole('button', { name: 'Disable' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Remove from/ })).not.toBeInTheDocument();
  });

  it('runs the same change again after the passkey check', async () => {
    const write = vi
      .fn<(url: string) => Promise<unknown>>()
      .mockRejectedValueOnce(refused(403, 'step_up_required', 'step_up_required'))
      .mockResolvedValue({});
    passkey.runStepUp.mockResolvedValue(undefined);
    show(write);
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Ben' }));
    press('Take Sales Office away');
    fireEvent.click(await screen.findByRole('button', { name: 'Verify with a passkey' }));
    await waitFor(() => expect(write).toHaveBeenCalledTimes(2));
    expect(write.mock.calls[1]).toEqual(write.mock.calls[0]);
    expect(await screen.findByText('The change is saved.')).toBeInTheDocument();
  });

  it('says why the server keeps the last administrator', async () => {
    show(() => Promise.reject(refused(409, 'conflict', 'last_admin')));
    fireEvent.click(await screen.findByRole('button', { name: 'Manage Ada (you)' }));
    press('Take Administrator away');
    expect(
      await screen.findByText('At least one active administrator must stay.'),
    ).toBeInTheDocument();
  });

  it('edits the permissions of a role and keeps a code that it does not know', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Sales Office' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Approve sales orders' }));
    fireEvent.submit(screen.getByRole('form'));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]![1]).toMatchObject({
      method: 'PATCH',
      ifMatch: '"7"',
      body: {
        name: 'Sales Office',
        permissions: ['future.code', 'sales.approve', 'sales.view'],
      },
    });
  });

  it('deletes a role after a question, with the version of the role', async () => {
    show();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete Sales Office' }));
    const dialog = within(await screen.findByRole('dialog'));
    fireEvent.click(dialog.getByRole('button', { name: /^Delete/ }));
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual([
      '/v1/workspaces/w/roles/office',
      expect.objectContaining({ method: 'DELETE', ifMatch: '"7"' }),
    ]);
  });

  it('closes the form and reads the roles again when another user changed the role', async () => {
    show(() => Promise.reject(new StaleVersionError(412, null)));
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Sales Office' }));
    fireEvent.submit(screen.getByRole('form'));
    expect(await screen.findByText(/Someone else changed the record/)).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it('creates a copy with one key for each try', async () => {
    const write = vi.fn<(url: string) => Promise<unknown>>();
    write.mockRejectedValueOnce(new TypeError('network')).mockResolvedValue({});
    show(write);
    fireEvent.click(await screen.findByRole('button', { name: 'Copy Sales Office' }));
    fireEvent.submit(screen.getByRole('form'));
    await waitFor(() => expect(screen.getByRole('textbox', { name: /Role name/ })).toBeDisabled());
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(writes()).toHaveLength(2));
    const [first, second] = writes().map(([, options]) => options);
    expect(first.body.name).toBe('Copy of Sales Office');
    expect(second.idempotencyKey).toBe(first.idempotencyKey);
    expect(second.body).toEqual(first.body);
  });
});

describe('PERMISSION_GROUPS', () => {
  it('has each code once', () => {
    const codes = PERMISSION_GROUPS.flatMap(([, list]) => list);
    expect(new Set(codes).size).toBe(codes.length);
    expect(codes).toHaveLength(42);
  });
});
