import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Batch } from './api';

vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

import BatchStageAction from './BatchStageAction';

const batch = { id: 'b-1', stage: 'packaging', version: 7 } as Batch;
const fetchMock = vi.fn();

/** Local times, so the field values do not depend on the time zone of the test. */
const at = (value: string) => new Date(value).toISOString();
const packagingAt = at('2026-12-20T09:00');
const cleanedAt = at('2026-12-20T14:00');

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function writes() {
  return fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/transitions'));
}

const run = (started_at: string, result = 'pass') => ({ started_at, result });

function serve(runs: unknown[], transition = () => json({ ...batch, stage: 'completed' })) {
  fetchMock.mockImplementation((url: string) => {
    if (url.endsWith('/transitions')) return Promise.resolve(transition());
    if (url.endsWith('/summary')) {
      return Promise.resolve(
        json({ stage_events: [{ to_stage: 'packaging', occurred_at: packagingAt }] }),
      );
    }
    if (url.includes('/tank-tour')) {
      return Promise.resolve(json({ items: [{ vessel_id: 'v-1', batch_id: 'b-1' }] }));
    }
    if (url.includes('/cip-runs')) return Promise.resolve(json({ items: runs }));
    return Promise.resolve(json(batch));
  });
}

function complete() {
  const onChanged = vi.fn();
  render(
    <BatchStageAction
      workspaceId="ws-1"
      batch={batch}
      stageName="Packaging"
      canRecord
      onChanged={onChanged}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Complete batch' }));
  return onChanged;
}

const field = () => screen.findByLabelText('Time the tank was emptied');
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Complete batch' }));
const body = () => JSON.parse(String(writes()[0]![1].body)) as Record<string, unknown>;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('BatchStageAction completion with a cleaned tank', () => {
  it('offers the newest passed cleaning after packaging and sends it', async () => {
    serve([run(at('2026-12-20T11:00')), run(cleanedAt), run(at('2026-12-20T16:00'), 'fail')]);
    const onChanged = complete();
    expect(await field()).toHaveValue('2026-12-20T14:00');
    expect(writes()).toHaveLength(0);
    submit();
    await waitFor(() => expect(onChanged).toHaveBeenCalled());
    expect(body()).toEqual({ to_stage: 'completed', emptied_at: cleanedAt });
    const cip = fetchMock.mock.calls.find(([url]) => String(url).includes('/cip-runs'));
    expect(cip?.[0]).toContain('target_id=v-1');
  });

  it('sends the time that the user entered', async () => {
    serve([run(cleanedAt)]);
    complete();
    fireEvent.change(await field(), { target: { value: '2026-12-20T13:15' } });
    submit();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(body().emptied_at).toBe(at('2026-12-20T13:15'));
  });

  it('does not send a half-filled time as no time', async () => {
    serve([run(cleanedAt)]);
    complete();
    const input = await field();
    // jsdom has no half-filled date field: set the state that a browser gives.
    fireEvent.change(input, { target: { value: '' } });
    const validity = { badInput: true } as ValidityState;
    Object.defineProperty(input, 'validity', { configurable: true, value: validity });
    submit();
    expect(await screen.findByText(/Enter the full date and time/)).toBeVisible();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(writes()).toHaveLength(0);
  });

  it('sends no time after the user clears it', async () => {
    serve([run(cleanedAt)]);
    complete();
    await field();
    fireEvent.click(screen.getByRole('button', { name: 'Clear the time' }));
    submit();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(body()).toEqual({ to_stage: 'completed' });
  });

  it.each([
    ['without a cleaning record', []],
    ['with a cleaning before packaging only', [run(at('2026-12-19T10:00'))]],
  ])('completes directly and sends no time %s', async (_name, runs) => {
    serve(runs);
    complete();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(body()).toEqual({ to_stage: 'completed' });
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('completes without a time when the reads fail', async () => {
    fetchMock.mockImplementation((url: string) =>
      Promise.resolve(
        url.endsWith('/transitions') ? json({ ...batch }) : json({ code: 'forbidden' }, 403),
      ),
    );
    complete();
    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(body()).toEqual({ to_stage: 'completed' });
  });

  it.each([
    ['in_future', 'The time cannot be in the future.'],
    ['before_occupancy_start', 'The time cannot be before the batch went into the tank.'],
  ])('shows the server error %s beside the field', async (code, message) => {
    serve([run(cleanedAt)], () =>
      json({ code: 'validation_failed', errors: [{ field: '/emptied_at', code }] }, 422),
    );
    complete();
    const input = await field();
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
