import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, StaleVersionError } from '../../api/errors';

vi.mock('../../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));
const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  apiFetch,
}));

import { E56Route } from './E56Route';

const view = {
  id: 'd1',
  name: 'Brew day',
  scope: 'user',
  page: 'today',
  cards: [
    { card_type: 'tasks', position: 0, config: {} },
    { card_type: 'fermentation_chart', position: 1, config: { vessel_ids: ['v1'] } },
  ],
  is_default: false,
  version: 3,
};
const base = '/v1/workspaces/w1/dashboard-views';

function serve(views: object[], write?: () => Promise<unknown>) {
  apiFetch.mockImplementation((_path: string, options?: { method?: string }) =>
    options?.method ? (write ? write() : Promise.resolve(view)) : Promise.resolve({ views }),
  );
}

function writes() {
  return apiFetch.mock.calls.filter((call) => call[1]?.method);
}

const route = (props: Partial<Parameters<typeof E56Route>[0]> = {}) =>
  render(<E56Route workspaceId="w1" canWrite canTax={false} onDone={() => undefined} {...props} />);

const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
});

describe('E56Route', () => {
  it('saves a changed view with If-Match, positions from the order and the kept card options', async () => {
    serve([view]);
    route();
    await screen.findByRole('button', { name: 'Remove: Tasks' });
    press('Move down: Tasks');
    press('Save view');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]).toEqual([
      `${base}/d1`,
      {
        method: 'PATCH',
        contentType: 'application/merge-patch+json',
        ifMatch: '"3"',
        body: {
          name: 'Brew day',
          cards: [
            { card_type: 'fermentation_chart', position: 0, config: { vessel_ids: ['v1'] } },
            { card_type: 'tasks', position: 1, config: {} },
          ],
        },
      },
    ]);
  });

  it('creates the first view with an Idempotency-Key that a retry keeps', async () => {
    serve([], () => Promise.reject(new ApiError(500, null)));
    route();
    expect(await screen.findByText('No saved view for this page yet.')).toBeTruthy();
    expect(screen.getByText('No card yet.')).toBeTruthy();
    press('Add: Alerts');
    fireEvent.change(screen.getByRole('textbox', { name: 'View name' }), {
      target: { value: 'Mine' },
    });
    press('Save view');
    expect(await screen.findByText('The change could not be saved.')).toBeTruthy();
    press('Save view');
    await waitFor(() => expect(writes()).toHaveLength(2));
    const [first, second] = writes();
    expect(first?.[0]).toBe(base);
    expect(first?.[1].body).toEqual({
      name: 'Mine',
      scope: 'user',
      page: 'today',
      cards: [{ card_type: 'alerts', position: 0, config: {} }],
    });
    expect(first?.[1].idempotencyKey).toBeTruthy();
    expect(second?.[1].idempotencyKey).toBe(first?.[1].idempotencyKey);
  });

  it('makes a view the default and deletes it after a second press', async () => {
    serve([view], () => Promise.resolve({ ...view, is_default: true, version: 4 }));
    route();
    await screen.findByRole('button', { name: 'Make default' });
    press('Make default');
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0]?.[1]).toMatchObject({ ifMatch: '"3"', body: { is_default: true } });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Make default' })).toBeNull());
    press('Delete view');
    expect(writes()).toHaveLength(1);
    press('Confirm delete');
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]).toEqual([`${base}/d1`, { method: 'DELETE', ifMatch: '"4"' }]);
    expect(await screen.findByText('No saved view for this page yet.')).toBeTruthy();
  });

  it('reads the views again after a 412', async () => {
    serve([view], () => Promise.reject(new StaleVersionError(412, null)));
    route();
    await screen.findByRole('button', { name: 'Save view' });
    press('Save view');
    expect(await screen.findByText('This view changed in another place.')).toBeTruthy();
    serve([{ ...view, name: 'Renamed', version: 5 }]);
    press('Load again');
    await waitFor(() =>
      expect(screen.getByRole('textbox', { name: 'View name' })).toHaveValue('Renamed'),
    );
  });

  it('disables the tax card without the Reports permission and every write in read-only', async () => {
    serve([view]);
    route({ canWrite: false });
    await screen.findByRole('button', { name: 'Add: Tax period' });
    expect(screen.getByRole('button', { name: 'Add: Tax period' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add: Alerts' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Save view' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Delete view' })).toBeDisabled();
  });

  it.each([
    [403, 'You cannot edit the layout'],
    [500, 'The saved views could not be loaded'],
  ])('shows the state of a %i answer', async (status, title) => {
    apiFetch.mockRejectedValue(new ApiError(status, null));
    route();
    expect(await screen.findByText(title)).toBeTruthy();
  });

  it('shows the loading state', () => {
    apiFetch.mockReturnValue(new Promise(() => undefined));
    route();
    expect(screen.getByText('Loading saved views')).toBeTruthy();
  });

  it('shows the permission state in Home mode without a request', () => {
    route({ home: true });
    expect(screen.getByText('You cannot edit the layout')).toBeTruthy();
    expect(apiFetch).not.toHaveBeenCalled();
  });
});
