import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
