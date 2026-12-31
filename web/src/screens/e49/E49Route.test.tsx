import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

vi.mock('../../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));
const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  apiFetch,
}));

import { E49Route } from './E49Route';

const vessel = {
  id: 'v1',
  name: 'Conical one',
  code: 'FV-1',
  kind: 'fermenter',
  capacity_l: 30,
  max_pressure_bar: 1,
  cleaning_status: 'sanitized',
  version: 2,
  created_at: '2026-11-20T10:00:00Z',
  updated_at: '2026-11-20T10:00:00Z',
};

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
  window.location.hash = '';
});

describe('E49Route', () => {
  it('maps the vessel and its history; only the cleaning action is active', async () => {
    apiFetch.mockImplementation((path: string) =>
      Promise.resolve(
        path.endsWith('/history')
          ? {
              items: [
                {
                  id: 'h1',
                  record_version: 1,
                  created_at: '2026-11-21T10:00:00Z',
                  created_by: 'u1',
                  previous_value: { name: 'Old', other_field: 1 },
                },
              ],
              next_cursor: null,
            }
          : vessel,
      ),
    );
    render(<E49Route workspaceId="w1" vesselId="v1" />);
    expect(await screen.findByRole('heading', { name: 'Conical one' })).toBeTruthy();
    expect(screen.getByText('FV-1 · Fermenter')).toBeTruthy();
    expect(screen.getByText('Sanitized')).toBeTruthy();
    expect(await screen.findByText('Version 1')).toBeTruthy();
    expect(screen.getByText('Name, Other field')).toBeTruthy();
    expect(apiFetch.mock.calls.map((call) => call[0]).sort()).toEqual([
      '/v1/workspaces/w1/vessels/v1',
      '/v1/workspaces/w1/vessels/v1/history',
    ]);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(4);
    const active = buttons.filter((button) => !(button as HTMLButtonElement).disabled);
    expect(active).toHaveLength(1);
    fireEvent.click(active[0]!);
    expect(window.location.hash).toBe('#/production/cip?vessel=v1');
  });

  it.each([
    [404, 'Tank not found'],
    [403, 'You cannot view this tank'],
    [500, 'The tank could not be loaded'],
  ])('shows the state of a %i answer', async (status, title) => {
    apiFetch.mockRejectedValue(new ApiError(status, null));
    render(<E49Route workspaceId="w1" vesselId="v1" />);
    expect(await screen.findByText(title)).toBeTruthy();
  });
});

describe('E49 edit and delete', () => {
  const path = '/v1/workspaces/w1/vessels/v1';
  let answer: () => Promise<unknown>;

  function setup() {
    apiFetch.mockImplementation((url: string, options: { method?: string } = {}) => {
      if (options.method) return answer();
      return Promise.resolve(url.endsWith('/history') ? { items: [], next_cursor: null } : vessel);
    });
    const onDeleted = vi.fn();
    render(<E49Route workspaceId="w1" vesselId="v1" canManage onDeleted={onDeleted} />);
    return onDeleted;
  }

  it('saves the changed fields and reads the tank again', async () => {
    answer = () => Promise.resolve(vessel);
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit: Conical one' }));
    fireEvent.change(screen.getByLabelText('Capacity (L)'), { target: { value: '35.5' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() =>
      expect(
        apiFetch.mock.calls.filter((call) => call[0] === path && !call[1].method),
      ).toHaveLength(2),
    );
    expect(apiFetch).toHaveBeenCalledWith(path, {
      method: 'PATCH',
      contentType: 'application/merge-patch+json',
      body: { capacity_l: 35.5 },
      ifMatch: '"2"',
    });
  });

  it('refuses an empty code and shows a code that is in use', async () => {
    answer = () =>
      Promise.reject(
        new ApiError(409, {
          type: '/errors/conflict',
          title: 'Conflict',
          status: 409,
          code: 'conflict',
          errors: [{ field: '/code', code: 'taken' }],
        }),
      );
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit: Conical one' }));
    const code = screen.getByLabelText('Code');
    fireEvent.change(code, { target: { value: ' ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Check the marked fields.');
    expect(apiFetch.mock.calls.some((call) => call[1].method)).toBe(false);
    fireEvent.change(code, { target: { value: 'FV-2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Another record already uses this code.')).toBeTruthy();
    expect(code).toHaveAttribute('aria-invalid', 'true');
  });

  it('deletes after the confirmation with the version', async () => {
    answer = () => Promise.resolve(undefined);
    const onDeleted = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete: Conical one' }));
    const dialog = await screen.findByRole('dialog', { name: 'Delete Conical one?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(onDeleted).toHaveBeenCalled());
    expect(apiFetch).toHaveBeenCalledWith(path, { method: 'DELETE', ifMatch: '"2"' });
  });

  it('stays on the tank after a version conflict', async () => {
    answer = () => Promise.reject(new ApiError(412, null));
    const onDeleted = setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete: Conical one' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The record changed.');
    expect(onDeleted).not.toHaveBeenCalled();
  });
});
