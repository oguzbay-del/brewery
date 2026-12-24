import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({
  listMeasurements: vi.fn(),
  createMeasurement: vi.fn(),
}));

vi.mock('./api', () => api);

import FermentationMeasurements, { type FermentationLabels } from './FermentationMeasurements';

const labels: FermentationLabels = {
  title: 'Fermentation readings',
  loading: 'Loading readings.',
  error: 'Readings could not be loaded.',
  empty: 'No readings.',
  retry: 'Retry',
  date: 'Date',
  measurement: 'Measurement',
  value: 'Value',
  source: 'Source',
  tableRegionLabel: 'Fermentation readings table',
  loadMore: 'Load more',
  typeLabel: 'Measurement type',
  valueLabel: 'Reading',
  dateLabel: 'Measured at',
  sourceLabel: 'Reading source',
  submit: 'Add reading',
  submitError: 'Reading could not be saved.',
  readOnly: 'This workspace is read-only.',
  moduleDisabled: 'This module is unavailable.',
  moduleLoading: 'Checking module access.',
  kinds: { sg: 'Specific gravity', temp_c: 'Temperature', ph: 'pH' },
  sources: { manual: 'Manual', paper: 'Paper', device: 'Device' },
};

function reading(
  id: string,
  measured_at: string,
  kind: string = 'sg',
  source: string = 'manual',
): {
  id: string;
  batch_id: string;
  kind: string;
  value: number;
  measured_at: string;
  source: string;
  package_id: null;
} {
  return {
    id,
    batch_id: 'batch-1',
    kind,
    value: 1.012,
    measured_at,
    source,
    package_id: null,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function renderScreen(
  overrides: Partial<{
    workspaceId: string;
    batchId: string;
    moduleAccess: 'on' | 'read_only' | 'off' | 'loading' | 'unknown';
    hostWritePermission: 'granted' | 'denied' | 'unknown';
  }> = {},
) {
  return render(
    <FermentationMeasurements
      workspaceId={overrides.workspaceId ?? 'workspace-1'}
      batchId={overrides.batchId ?? 'batch-1'}
      moduleAccess={overrides.moduleAccess ?? 'on'}
      hostWritePermission={overrides.hostWritePermission ?? 'granted'}
      labels={labels}
      locale="en-US"
    />,
  );
}

beforeEach(() => {
  api.listMeasurements.mockReset();
  api.createMeasurement.mockReset();
});

afterEach(() => cleanup());

describe('FermentationMeasurements', () => {
  it('writes table values in the number format of the locale', async () => {
    api.listMeasurements.mockImplementation((_workspaceId, _batchId, query) =>
      Promise.resolve({
        items: query.kind === 'sg' ? [reading('one', '2026-11-29T12:00:00Z')] : [],
        next_cursor: null,
      }),
    );
    render(
      <FermentationMeasurements
        workspaceId="workspace-1"
        batchId="batch-1"
        moduleAccess="on"
        hostWritePermission="granted"
        labels={labels}
        locale="tr-TR"
      />,
    );
    expect(await screen.findByRole('cell', { name: '1,012' })).toBeInTheDocument();
  });

  it('shows loading and empty states', async () => {
    api.listMeasurements.mockImplementation(() => new Promise(() => {}));
    const loading = renderScreen();
    expect(screen.getByRole('status')).toHaveTextContent(labels.loading);
    loading.unmount();

    api.listMeasurements.mockResolvedValue({ items: [], next_cursor: null });
    renderScreen();
    expect(await screen.findByText(labels.empty)).toBeInTheDocument();
  });

  it('shows an error and retries the request', async () => {
    api.listMeasurements
      .mockRejectedValueOnce(new Error('failed'))
      .mockRejectedValueOnce(new Error('failed'))
      .mockRejectedValueOnce(new Error('failed'))
      .mockResolvedValue({ items: [], next_cursor: null });
    renderScreen();

    expect(await screen.findByText(labels.error)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: labels.retry }));
    await waitFor(() => expect(api.listMeasurements).toHaveBeenCalledTimes(6));
    expect(await screen.findByText(labels.empty)).toBeInTheDocument();
  });

  it('orders readings by time and displays contract source labels', async () => {
    const items = [
      reading('later', '2026-11-30T12:00:00Z', 'temp_c', 'device'),
      reading('earlier', '2026-11-29T12:00:00Z', 'ph', 'paper'),
    ];
    api.listMeasurements.mockImplementation((_workspaceId, _batchId, query) =>
      Promise.resolve({
        items: items.filter((item) => item.kind === query.kind),
        next_cursor: null,
      }),
    );
    renderScreen();

    const table = await screen.findByRole('table', { name: labels.title });
    const tableRegion = screen.getByRole('region', { name: labels.tableRegionLabel });
    expect(tableRegion).toHaveAttribute('tabindex', '0');
    tableRegion.focus();
    expect(tableRegion).toHaveFocus();
    const rows = within(table).getAllByRole('row');
    expect(rows[1]).toHaveTextContent('Paper');
    expect(rows[1]).toHaveTextContent('pH');
    expect(rows[2]).toHaveTextContent('Device');
    expect(rows[2]).toHaveTextContent('Temperature');
  });

  it('retries a submitted reading with the same stable measurement ID', async () => {
    api.listMeasurements.mockResolvedValue({ items: [], next_cursor: null });
    api.createMeasurement.mockRejectedValueOnce(new Error('network failure'));
    api.createMeasurement.mockResolvedValueOnce({});
    renderScreen();

    fireEvent.change(await screen.findByLabelText(labels.valueLabel), {
      target: { value: '1.024' },
    });
    fireEvent.click(screen.getByRole('button', { name: labels.submit }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(labels.submitError);

    const firstMeasurement = api.createMeasurement.mock.calls[0]?.[2];
    fireEvent.click(within(alert).getByRole('button', { name: labels.retry }));
    await waitFor(() => expect(api.createMeasurement).toHaveBeenCalledTimes(2));
    expect(api.createMeasurement.mock.calls[1]?.[2]).toEqual(firstMeasurement);
    expect(firstMeasurement).toMatchObject({
      kind: 'sg',
      value: 1.024,
      source: 'manual',
    });
    expect(typeof firstMeasurement?.id).toBe('string');
  });

  it('does not send duplicate reading intents from repeated submit events', async () => {
    const request = deferred<unknown>();
    api.listMeasurements.mockResolvedValue({ items: [], next_cursor: null });
    api.createMeasurement.mockReturnValue(request.promise);
    renderScreen();

    fireEvent.change(await screen.findByLabelText(labels.valueLabel), {
      target: { value: '1.024' },
    });
    const form = screen.getByRole('form');
    act(() => {
      fireEvent.submit(form);
      fireEvent.submit(form);
    });

    expect(api.createMeasurement).toHaveBeenCalledTimes(1);
    const measurement = api.createMeasurement.mock.calls[0]?.[2];
    expect(typeof measurement?.id).toBe('string');
    await act(async () => request.resolve({}));
  });

  it('does not send duplicate retry intents', async () => {
    const retryRequest = deferred<unknown>();
    api.listMeasurements.mockResolvedValue({ items: [], next_cursor: null });
    api.createMeasurement.mockRejectedValueOnce(new Error('network failure'));
    api.createMeasurement.mockReturnValueOnce(retryRequest.promise);
    renderScreen();

    fireEvent.change(await screen.findByLabelText(labels.valueLabel), {
      target: { value: '1.024' },
    });
    fireEvent.submit(screen.getByRole('form'));
    const alert = await screen.findByRole('alert');
    act(() => {
      fireEvent.click(within(alert).getByRole('button', { name: labels.retry }));
      fireEvent.click(within(alert).getByRole('button', { name: labels.retry }));
    });

    expect(api.createMeasurement).toHaveBeenCalledTimes(2);
    expect(api.createMeasurement.mock.calls[0]?.[2]?.id).toEqual(
      api.createMeasurement.mock.calls[1]?.[2]?.id,
    );
    await act(async () => retryRequest.resolve({}));
  });

  it('allows reading access but hides entry when the module is read-only', async () => {
    api.listMeasurements.mockResolvedValue({ items: [], next_cursor: null });
    renderScreen({ moduleAccess: 'read_only' });

    expect(await screen.findByText(labels.readOnly)).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(api.listMeasurements).toHaveBeenCalledTimes(3);
    expect(api.createMeasurement).not.toHaveBeenCalled();
  });

  it('does not request data when the host disables the module', () => {
    renderScreen({ moduleAccess: 'off' });

    expect(screen.getByText(labels.moduleDisabled)).toBeInTheDocument();
    expect(api.listMeasurements).not.toHaveBeenCalled();
  });

  it('keeps the server authoritative when module access is unknown', async () => {
    api.listMeasurements.mockResolvedValue({ items: [], next_cursor: null });
    renderScreen({ moduleAccess: 'unknown' });

    expect(await screen.findByText(labels.empty)).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(api.listMeasurements).toHaveBeenCalledTimes(3);
  });

  it('requires verified host write permission before it shows the entry form', async () => {
    api.listMeasurements.mockResolvedValue({ items: [], next_cursor: null });
    renderScreen({ hostWritePermission: 'unknown' });

    expect(await screen.findByText(labels.empty)).toBeInTheDocument();
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
    expect(api.createMeasurement).not.toHaveBeenCalled();
  });

  it('retains the unresolved ID and waits for verified permission before retry', async () => {
    const firstRequest = deferred<unknown>();
    const retryRequest = deferred<unknown>();
    api.listMeasurements.mockResolvedValue({ items: [], next_cursor: null });
    api.createMeasurement.mockReturnValueOnce(firstRequest.promise);
    api.createMeasurement.mockReturnValueOnce(retryRequest.promise);
    const view = renderScreen();

    fireEvent.change(await screen.findByLabelText(labels.valueLabel), {
      target: { value: '1.024' },
    });
    fireEvent.submit(screen.getByRole('form'));
    const firstMeasurement = api.createMeasurement.mock.calls[0]?.[2];
    const signal = api.createMeasurement.mock.calls[0]?.[3] as AbortSignal;

    view.rerender(
      <FermentationMeasurements
        workspaceId="workspace-1"
        batchId="batch-1"
        moduleAccess="on"
        hostWritePermission="unknown"
        labels={labels}
        locale="en-US"
      />,
    );

    expect(signal.aborted).toBe(true);
    expect(screen.queryByRole('button', { name: labels.retry })).not.toBeInTheDocument();
    view.rerender(
      <FermentationMeasurements
        workspaceId="workspace-1"
        batchId="batch-1"
        moduleAccess="on"
        hostWritePermission="granted"
        labels={labels}
        locale="en-US"
      />,
    );

    const retry = await screen.findByRole('button', { name: labels.retry });
    fireEvent.click(retry);
    expect(api.createMeasurement).toHaveBeenCalledTimes(2);
    expect(api.createMeasurement.mock.calls[1]?.[2]).toEqual(firstMeasurement);
    await act(async () => retryRequest.resolve({}));
  });

  it('aborts an unresolved write when module permission becomes unknown', async () => {
    const firstRequest = deferred<unknown>();
    const retryRequest = deferred<unknown>();
    api.listMeasurements.mockResolvedValue({ items: [], next_cursor: null });
    api.createMeasurement.mockReturnValueOnce(firstRequest.promise);
    api.createMeasurement.mockReturnValueOnce(retryRequest.promise);
    const view = renderScreen();

    fireEvent.change(await screen.findByLabelText(labels.valueLabel), {
      target: { value: '1.024' },
    });
    fireEvent.submit(screen.getByRole('form'));
    const firstMeasurement = api.createMeasurement.mock.calls[0]?.[2];
    const signal = api.createMeasurement.mock.calls[0]?.[3] as AbortSignal;

    view.rerender(
      <FermentationMeasurements
        workspaceId="workspace-1"
        batchId="batch-1"
        moduleAccess="unknown"
        hostWritePermission="granted"
        labels={labels}
        locale="en-US"
      />,
    );

    expect(signal.aborted).toBe(true);
    expect(screen.queryByRole('button', { name: labels.retry })).not.toBeInTheDocument();

    view.rerender(
      <FermentationMeasurements
        workspaceId="workspace-1"
        batchId="batch-1"
        moduleAccess="on"
        hostWritePermission="granted"
        labels={labels}
        locale="en-US"
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: labels.retry }));
    expect(api.createMeasurement).toHaveBeenCalledTimes(2);
    expect(api.createMeasurement.mock.calls[1]?.[2]).toEqual(firstMeasurement);
    await act(async () => retryRequest.resolve({}));
  });

  it('blocks retries after a server 403 until host permission changes', async () => {
    api.listMeasurements.mockResolvedValue({ items: [], next_cursor: null });
    api.createMeasurement.mockRejectedValueOnce(new ApiError(403, null));
    const view = renderScreen();

    fireEvent.change(await screen.findByLabelText(labels.valueLabel), {
      target: { value: '1.024' },
    });
    fireEvent.submit(screen.getByRole('form'));
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: labels.retry })).not.toBeInTheDocument();

    view.rerender(
      <FermentationMeasurements
        workspaceId="workspace-1"
        batchId="batch-1"
        moduleAccess="on"
        hostWritePermission="unknown"
        labels={labels}
        locale="en-US"
      />,
    );
    expect(screen.queryByRole('button', { name: labels.retry })).not.toBeInTheDocument();
    view.rerender(
      <FermentationMeasurements
        workspaceId="workspace-1"
        batchId="batch-1"
        moduleAccess="on"
        hostWritePermission="granted"
        labels={labels}
        locale="en-US"
      />,
    );
    expect(await screen.findByRole('button', { name: labels.retry })).toBeInTheDocument();
  });

  it('waits for module access while the host is loading it', () => {
    renderScreen({ moduleAccess: 'loading' });

    expect(screen.getByText(labels.moduleLoading)).toBeInTheDocument();
    expect(api.listMeasurements).not.toHaveBeenCalled();
  });

  it('shows pagination for empty pages and stops a repeated per-kind cursor', async () => {
    api.listMeasurements.mockImplementation((_workspaceId, _batchId, query) => {
      if (query.kind === 'sg' && query.cursor === undefined) {
        return Promise.resolve({ items: [], next_cursor: 'sg-first' });
      }
      if (query.kind === 'sg' && query.cursor === 'sg-first') {
        return Promise.resolve({ items: [], next_cursor: 'sg-second' });
      }
      if (query.kind === 'sg') {
        return Promise.resolve({ items: [], next_cursor: 'sg-first' });
      }
      return Promise.resolve({ items: [], next_cursor: null });
    });
    renderScreen();

    expect(await screen.findByText(labels.empty)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: labels.loadMore }));
    await waitFor(() =>
      expect(api.listMeasurements).toHaveBeenCalledWith(
        'workspace-1',
        'batch-1',
        { kind: 'sg', cursor: 'sg-first' },
        expect.any(AbortSignal),
      ),
    );
    fireEvent.click(await screen.findByRole('button', { name: labels.loadMore }));
    await waitFor(() =>
      expect(api.listMeasurements).toHaveBeenCalledWith(
        'workspace-1',
        'batch-1',
        { kind: 'sg', cursor: 'sg-second' },
        expect.any(AbortSignal),
      ),
    );
    await waitFor(() => expect(screen.queryByRole('button', { name: labels.loadMore })).toBeNull());
    expect(api.listMeasurements).toHaveBeenCalledTimes(5);
  });

  it('reloads measurements when the workspace or batch changes', async () => {
    api.listMeasurements.mockResolvedValue({ items: [], next_cursor: null });
    const view = renderScreen();
    await screen.findByText(labels.empty);
    view.rerender(
      <FermentationMeasurements
        workspaceId="workspace-2"
        batchId="batch-2"
        moduleAccess="on"
        hostWritePermission="granted"
        labels={labels}
        locale="en-US"
      />,
    );

    await waitFor(() => {
      const newWorkspaceCalls = api.listMeasurements.mock.calls.filter(
        ([calledWorkspace]) => calledWorkspace === 'workspace-2',
      );
      expect(newWorkspaceCalls).toHaveLength(3);
      expect(newWorkspaceCalls.map(([, , query]) => query.kind).sort()).toEqual([
        'ph',
        'sg',
        'temp_c',
      ]);
      expect(newWorkspaceCalls[0]?.[3]).toBeInstanceOf(AbortSignal);
    });
    expect(await screen.findByText(labels.empty)).toBeInTheDocument();
  });

  it('aborts stale reads when the workspace changes', async () => {
    const oldRequest = deferred<{ items: never[]; next_cursor: null }>();
    api.listMeasurements.mockImplementation((workspaceId) =>
      workspaceId === 'workspace-1'
        ? oldRequest.promise
        : Promise.resolve({ items: [], next_cursor: null }),
    );
    const view = renderScreen();
    await waitFor(() => expect(api.listMeasurements).toHaveBeenCalledTimes(3));
    const oldSignals = api.listMeasurements.mock.calls.map((call) => call[3] as AbortSignal);

    view.rerender(
      <FermentationMeasurements
        workspaceId="workspace-2"
        batchId="batch-1"
        moduleAccess="on"
        hostWritePermission="granted"
        labels={labels}
        locale="en-US"
      />,
    );

    await screen.findByText(labels.empty);
    expect(oldSignals.every((signal) => signal.aborted)).toBe(true);
    oldRequest.resolve({ items: [], next_cursor: null });
    await Promise.resolve();
    expect(screen.getByText(labels.empty)).toBeInTheDocument();
  });

  it('aborts an in-flight submission when the batch changes', async () => {
    api.listMeasurements.mockResolvedValue({ items: [], next_cursor: null });
    const submission = deferred<object>();
    api.createMeasurement.mockImplementation(() => submission.promise);
    const view = renderScreen();

    fireEvent.change(await screen.findByLabelText(labels.valueLabel), {
      target: { value: '1.024' },
    });
    fireEvent.click(screen.getByRole('button', { name: labels.submit }));
    await waitFor(() => expect(api.createMeasurement).toHaveBeenCalledTimes(1));
    const submitSignal = api.createMeasurement.mock.calls[0]?.[3] as AbortSignal;

    view.rerender(
      <FermentationMeasurements
        workspaceId="workspace-1"
        batchId="batch-2"
        moduleAccess="on"
        hostWritePermission="granted"
        labels={labels}
        locale="en-US"
      />,
    );

    expect(submitSignal.aborted).toBe(true);
    submission.resolve({});
    await screen.findByText(labels.empty);
  });
});
