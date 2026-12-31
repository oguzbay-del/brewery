import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

import { E22Route } from './E22Route';

function run(id: string, program: string, startedAt: string) {
  return {
    id,
    program,
    started_at: startedAt,
    ended_at: startedAt,
    result: 'pass',
    target_ids: ['v1'],
    target_kind: 'vessel',
    created_by: 'u1',
    concentration: 2,
    temperature: 70,
  };
}

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
});

describe('E22Route', () => {
  it('renders the newest CIP run', async () => {
    apiFetch.mockResolvedValue({
      items: [
        run('1', 'old-program', '2026-12-01T08:00:00Z'),
        run('2', 'new-program', '2026-12-05T08:00:00Z'),
      ],
      next_cursor: null,
    });
    render(<E22Route workspaceId="w1" canWrite />);
    expect(await screen.findByText('new-program')).toBeTruthy();
    expect(screen.queryByText('old-program')).toBeNull();
    expect(apiFetch.mock.calls[0]?.[0]).toBe('/v1/workspaces/w1/cip-runs');
    // No vessel in the link: no create form.
    expect(screen.queryByRole('button', { name: 'Record CIP run' })).toBeNull();
  });

  it('shows the steps of a run that has steps', async () => {
    const at = '2026-12-05T08:00:00Z';
    apiFetch.mockResolvedValue({
      items: [
        {
          ...run('1', 'full-program', at),
          steps: [
            { kind: 'caustic', started_at: at, ended_at: at, temperature: 71, concentration: 2.1 },
            { kind: 'foam', started_at: at, ended_at: at },
          ],
        },
      ],
      next_cursor: null,
    });
    render(<E22Route workspaceId="w1" canWrite />);
    expect(await screen.findByRole('rowheader', { name: 'Caustic' })).toBeTruthy();
    expect(screen.getByRole('columnheader', { name: 'Step' })).toBeTruthy();
    // A kind without a text shows the server name.
    expect(screen.getByRole('rowheader', { name: 'foam' })).toBeTruthy();
    expect(screen.getByText('full-program')).toBeTruthy();
  });

  it('reads on with `from` when the list has more pages', async () => {
    apiFetch
      .mockResolvedValueOnce({
        items: [run('1', 'old-program', '2026-12-01T08:00:00Z')],
        next_cursor: 'more',
      })
      .mockResolvedValueOnce({
        items: [run('2', 'new-program', '2026-12-05T08:00:00Z')],
        next_cursor: null,
      });
    render(<E22Route workspaceId="w1" canWrite />);
    expect(await screen.findByText('new-program')).toBeTruthy();
    expect(apiFetch.mock.calls[1]?.[0]).toBe(
      '/v1/workspaces/w1/cip-runs?from=2026-12-01T08%3A00%3A00Z',
    );
  });

  it('filters by the vessel of the link and shows the form', async () => {
    apiFetch.mockResolvedValue({ items: [], next_cursor: null });
    render(<E22Route workspaceId="w1" vesselId="v1" canWrite />);
    expect(await screen.findByRole('button', { name: 'Record CIP run' })).toBeTruthy();
    expect(apiFetch.mock.calls[0]?.[0]).toBe('/v1/workspaces/w1/cip-runs?target_id=v1');
  });

  it('shows no form without the write permission', async () => {
    apiFetch.mockResolvedValue({ items: [], next_cursor: null });
    render(<E22Route workspaceId="w1" vesselId="v1" canWrite={false} />);
    expect(await screen.findByText('No CIP run yet')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Record CIP run' })).toBeNull();
  });

  it('shows the permission state on 403', async () => {
    apiFetch.mockRejectedValue(new ApiError(403, null));
    render(<E22Route workspaceId="w1" canWrite />);
    expect(await screen.findByText('You cannot view CIP records')).toBeTruthy();
  });

  it('offers no new packaging run while the lot of a filling is open', async () => {
    const answers: Record<string, unknown> = {
      'cip-runs': { items: [], next_cursor: null },
      batches: { items: [{ id: 'b1', code: 'B-1', name: 'IPA' }], next_cursor: null },
      'package-types': { items: [{ id: 't1', name: 'Keg' }] },
      'packaging-runs': {
        id: 'r1',
        planned_volume: 100,
        filled_count: 0,
        filled_volume: 0,
        loss_volume: 0,
        container_ids: [],
        created_at: '2026-12-05T08:00:00Z',
      },
      lines: { id: 'l1', batch_id: 'b1', package_type_id: 't1', lot_code: 'LOT-7' },
    };
    apiFetch.mockImplementation((path: string) => {
      const answer = answers[path.split('?')[0]?.split('/').pop() ?? ''];
      return answer ? Promise.resolve(answer) : Promise.reject(new ApiError(404, null));
    });
    render(<E22Route workspaceId="w1" canWrite canMakeLot />);
    const newRun = { name: 'Save the packaging run' };
    await screen.findByRole('button', newRun);
    for (const [field, option] of [
      [/Batch/, 'B-1 · IPA'],
      [/Package type/, 'Keg'],
    ] as const) {
      fireEvent.click(screen.getByRole('button', { name: field }));
      fireEvent.click(await screen.findByRole('option', { name: option }));
    }
    fireEvent.change(screen.getByLabelText('Planned volume (L)'), { target: { value: '100' } });
    fireEvent.click(screen.getByRole('button', newRun));
    const packages = await screen.findByLabelText(/^Packages/);
    expect(screen.getByRole('button', newRun)).toBeTruthy();
    fireEvent.change(packages, { target: { value: '4' } });
    fireEvent.blur(packages);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(screen.queryByRole('button', newRun)).toBeNull());
    // The lists of the lot form failed here: the user can still leave it.
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(await screen.findByRole('button', newRun)).toBeTruthy();
  });
});
