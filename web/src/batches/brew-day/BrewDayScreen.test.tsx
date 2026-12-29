import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, StaleVersionError } from '../../api/errors';
import { getBrewDayPackage, listBrewDaySteps, updateBrewDayStep, type BrewDayStep } from './api';
import { BrewDayScreen, type BrewDayLabels } from './BrewDayScreen';

vi.mock('./api', () => ({
  getBrewDayPackage: vi.fn(),
  listBrewDaySteps: vi.fn(),
  updateBrewDayStep: vi.fn(),
}));

const labels: BrewDayLabels = {
  title: 'Brew day',
  activeStep: 'Active step',
  steps: 'Steps',
  loading: 'Loading',
  loadError: 'Could not load',
  retry: 'Retry',
  empty: 'No steps',
  statuses: { pending: 'Pending', running: 'Running', done: 'Done', skipped: 'Skipped' },
  unknownStatus: 'Unknown',
  start: 'Start',
  finish: 'Finish',
  readOnly: 'Read only',
  actionError: 'Action failed',
  staleAction: 'Data changed',
  packageCreated: (version) => `Package ${version}`,
  packageError: 'Package load failed',
  actualStart: 'Actual start',
  actualEnd: 'Actual end',
};

function makeStep(id: string, position: number, status: string): BrewDayStep {
  return {
    id,
    batch_id: 'batch-id',
    position,
    kind: 'prepare',
    name: `Step ${position}`,
    planned_start_at: null,
    planned_end_at: null,
    actual_start_at: null,
    actual_end_at: null,
    status,
    input_source: null,
    version: 1,
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

function renderScreen(canRecord = true) {
  return render(
    <BrewDayScreen
      workspaceId="workspace-id"
      batchId="batch-id"
      canRecord={canRecord}
      inputSource="manual"
      labels={labels}
    />,
  );
}

describe('BrewDayScreen', () => {
  beforeEach(() => {
    vi.mocked(listBrewDaySteps).mockReset();
    vi.mocked(getBrewDayPackage).mockReset();
    vi.mocked(updateBrewDayStep).mockReset();
    vi.mocked(getBrewDayPackage).mockResolvedValue({
      id: 'package-id',
      batch_id: 'batch-id',
      content_version: 1,
      content: {},
      signature: 'signature',
      key_id: 'key',
      created_at: '2026-11-28T08:00:00Z',
      expires_at: null,
      revoked_at: null,
    });
  });

  it('sorts by API position and selects the first running step as active', async () => {
    vi.mocked(listBrewDaySteps).mockResolvedValue({
      items: [
        makeStep('later', 2, 'pending'),
        makeStep('active', 1, 'running'),
        makeStep('first', 0, 'done'),
      ],
      next_cursor: null,
    });

    renderScreen();

    expect(await screen.findByRole('heading', { name: 'Step 1' })).toBeVisible();
    const rows = screen.getByRole('region', { name: labels.steps }).querySelectorAll('ol > li');
    expect([...rows].map((row) => row.textContent)).toEqual([
      expect.stringContaining('Step 0'),
      expect.stringContaining('Step 1'),
      expect.stringContaining('Step 2'),
    ]);
    expect(screen.getAllByRole('button', { name: labels.finish })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: labels.start })).not.toBeInTheDocument();
    expect([...rows].map((row) => row.getAttribute('aria-current'))).toEqual([null, 'step', null]);
  });

  it('records actions from the first ordered active step only', async () => {
    const first = makeStep('first', 0, 'pending');
    const later = makeStep('later', 1, 'pending');
    vi.mocked(listBrewDaySteps).mockResolvedValue({
      items: [later, first],
      next_cursor: null,
    });
    vi.mocked(updateBrewDayStep).mockResolvedValue({ ...first, status: 'running', version: 2 });

    renderScreen();
    const start = await screen.findByRole('button', { name: labels.start });
    expect(screen.getAllByRole('button', { name: labels.start })).toHaveLength(1);

    fireEvent.click(start);

    await waitFor(() =>
      expect(updateBrewDayStep).toHaveBeenCalledWith('workspace-id', 'batch-id', first, {
        status: 'running',
        input_source: 'manual',
      }),
    );
  });

  it('uses contract-typed callbacks supplied by the host', async () => {
    const step = makeStep('host-step', 0, 'pending');
    const listSteps = vi.fn().mockResolvedValue({ items: [step], next_cursor: null });
    const getPackage = vi.fn().mockRejectedValue(new ApiError(404, null));
    const updateStep = vi.fn().mockResolvedValue({ ...step, status: 'running', version: 2 });

    render(
      <BrewDayScreen
        workspaceId="workspace-id"
        batchId="batch-id"
        canRecord
        inputSource="manual"
        labels={labels}
        callbacks={{ listSteps, getPackage, updateStep }}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: labels.start }));

    await waitFor(() => expect(updateStep).toHaveBeenCalledOnce());
    expect(listSteps).toHaveBeenCalledOnce();
    expect(getPackage).toHaveBeenCalledOnce();
    expect(listBrewDaySteps).not.toHaveBeenCalled();
    expect(getBrewDayPackage).not.toHaveBeenCalled();
    expect(updateBrewDayStep).not.toHaveBeenCalled();
  });

  it('starts and finishes steps with permitted fields and server-generated timestamps', async () => {
    const pending = makeStep('step-1', 0, 'pending');
    vi.mocked(listBrewDaySteps).mockResolvedValue({ items: [pending], next_cursor: null });
    vi.mocked(updateBrewDayStep).mockResolvedValue({
      ...pending,
      status: 'running',
      actual_start_at: '2026-11-28T08:00:00Z',
      input_source: 'manual',
      version: 2,
    });

    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: labels.start }));

    await waitFor(() =>
      expect(updateBrewDayStep).toHaveBeenCalledWith('workspace-id', 'batch-id', pending, {
        status: 'running',
        input_source: 'manual',
      }),
    );
    expect(await screen.findAllByText('Running')).toHaveLength(2);
    expect(screen.getByRole('button', { name: labels.finish })).toBeVisible();
    expect(await screen.findAllByText('Actual start')).toHaveLength(2);

    const running = vi.mocked(updateBrewDayStep).mock.results[0]?.value;
    vi.mocked(updateBrewDayStep).mockResolvedValue({
      ...(await running),
      status: 'done',
      actual_end_at: '2026-11-28T08:30:00Z',
      version: 3,
    });
    fireEvent.click(screen.getByRole('button', { name: labels.finish }));

    await waitFor(() =>
      expect(updateBrewDayStep).toHaveBeenLastCalledWith(
        'workspace-id',
        'batch-id',
        expect.objectContaining({ status: 'running' }),
        { status: 'done', input_source: 'manual' },
      ),
    );
  });

  it('does not send writes when the host marks the view read-only', async () => {
    vi.mocked(listBrewDaySteps).mockResolvedValue({
      items: [makeStep('step-1', 0, 'pending')],
      next_cursor: null,
    });

    renderScreen(false);

    expect(await screen.findByText(labels.readOnly)).toBeVisible();
    expect(screen.queryByRole('button', { name: labels.start })).not.toBeInTheDocument();
    expect(updateBrewDayStep).not.toHaveBeenCalled();
  });

  it('switches to read-only after the API denies a write', async () => {
    vi.mocked(listBrewDaySteps).mockResolvedValue({
      items: [makeStep('step-1', 0, 'pending')],
      next_cursor: null,
    });
    vi.mocked(updateBrewDayStep).mockRejectedValue(new ApiError(403, null));

    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: labels.start }));

    expect(await screen.findByText(labels.readOnly)).toBeVisible();
    expect(screen.queryByRole('button', { name: labels.start })).not.toBeInTheDocument();
  });

  it('keeps API-denied write access blocked across package retries until host access changes', async () => {
    const pending = makeStep('step-1', 0, 'pending');
    vi.mocked(listBrewDaySteps).mockResolvedValue({ items: [pending], next_cursor: null });
    vi.mocked(getBrewDayPackage)
      .mockRejectedValueOnce(new ApiError(503, null))
      .mockRejectedValueOnce(new ApiError(403, null));
    vi.mocked(updateBrewDayStep).mockRejectedValue(new ApiError(403, null));

    const { rerender } = renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: labels.start }));

    expect(await screen.findByText(labels.readOnly)).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: labels.retry }));

    await waitFor(() => expect(getBrewDayPackage).toHaveBeenCalledTimes(2));
    expect(await screen.findByText(labels.readOnly)).toBeVisible();
    expect(screen.queryByRole('button', { name: labels.start })).not.toBeInTheDocument();

    rerender(
      <BrewDayScreen
        workspaceId="workspace-id"
        batchId="batch-id"
        canRecord={false}
        inputSource="manual"
        labels={labels}
      />,
    );
    rerender(
      <BrewDayScreen
        workspaceId="workspace-id"
        batchId="batch-id"
        canRecord
        inputSource="manual"
        labels={labels}
      />,
    );

    expect(await screen.findByRole('button', { name: labels.start })).toBeVisible();
  });

  it('retries a failed write and recovers after the API succeeds', async () => {
    const pending = makeStep('step-1', 0, 'pending');
    vi.mocked(listBrewDaySteps).mockResolvedValue({ items: [pending], next_cursor: null });
    vi.mocked(updateBrewDayStep)
      .mockRejectedValueOnce(new Error('temporary failure'))
      .mockResolvedValueOnce({ ...pending, status: 'running', version: 2 });

    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: labels.start }));
    fireEvent.click(await screen.findByRole('button', { name: labels.retry }));

    await waitFor(() => expect(updateBrewDayStep).toHaveBeenCalledTimes(2));
    expect(await screen.findAllByText('Running')).toHaveLength(2);
  });

  it('recovers from a step-list failure with retry', async () => {
    vi.mocked(listBrewDaySteps)
      .mockRejectedValueOnce(new Error('temporary failure'))
      .mockResolvedValueOnce({ items: [makeStep('step-1', 0, 'pending')], next_cursor: null });

    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: labels.retry }));

    expect(await screen.findAllByText('Step 0')).toHaveLength(2);
  });

  it('reloads the step list after a stale-version response', async () => {
    const pending = makeStep('step-1', 0, 'pending');
    vi.mocked(listBrewDaySteps)
      .mockResolvedValueOnce({ items: [pending], next_cursor: null })
      .mockResolvedValueOnce({
        items: [{ ...pending, version: 2 }],
        next_cursor: null,
      });
    vi.mocked(updateBrewDayStep).mockRejectedValue(new StaleVersionError(412, null));

    renderScreen();
    fireEvent.click(await screen.findByRole('button', { name: labels.start }));

    expect(await screen.findByText(labels.staleAction)).toBeVisible();
    expect(listBrewDaySteps).toHaveBeenCalledTimes(2);
  });

  it('ignores a stale response after the batch changes', async () => {
    let resolveOldRequest: (data: { items: BrewDayStep[]; next_cursor: null }) => void = () => {};
    vi.mocked(listBrewDaySteps)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveOldRequest = resolve;
          }),
      )
      .mockResolvedValueOnce({
        items: [{ ...makeStep('new-step', 0, 'pending'), name: 'Current batch step' }],
        next_cursor: null,
      });

    const { rerender } = renderScreen();
    rerender(
      <BrewDayScreen
        workspaceId="workspace-id"
        batchId="another-batch"
        canRecord
        inputSource="manual"
        labels={labels}
      />,
    );

    expect(await screen.findAllByText('Current batch step')).toHaveLength(2);
    await act(async () => {
      resolveOldRequest({
        items: [{ ...makeStep('old-step', 0, 'pending'), name: 'Previous batch step' }],
        next_cursor: null,
      });
      await Promise.resolve();
    });

    expect(screen.queryByText('Previous batch step')).not.toBeInTheDocument();
    expect(screen.getAllByText('Current batch step')).toHaveLength(2);
  });

  it('isolates pending writes and cleanup across A-to-B-to-A navigation', async () => {
    const operations: Array<{
      batchId: string;
      request: ReturnType<typeof deferred<BrewDayStep>>;
    }> = [];
    const listSteps = vi.fn(async (_workspaceId: string, batchId: string) => ({
      items: [{ ...makeStep(`step-${batchId}`, 0, 'pending'), name: `Step ${batchId}` }],
      next_cursor: null,
    }));
    const getPackage = vi.fn().mockRejectedValue(new ApiError(404, null));
    const updateStep = vi.fn((_workspaceId: string, batchId: string) => {
      const request = deferred<BrewDayStep>();
      operations.push({ batchId, request });
      return request.promise;
    });
    const callbacks = { listSteps, getPackage, updateStep };
    const { rerender } = render(
      <BrewDayScreen
        workspaceId="workspace-id"
        batchId="batch-a"
        canRecord
        inputSource="manual"
        labels={labels}
        callbacks={callbacks}
      />,
    );

    fireEvent.click(await screen.findByRole('button', { name: labels.start }));
    expect(updateStep).toHaveBeenCalledTimes(1);

    rerender(
      <BrewDayScreen
        workspaceId="workspace-id"
        batchId="batch-b"
        canRecord
        inputSource="manual"
        labels={labels}
        callbacks={callbacks}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: labels.start }));
    expect(updateStep).toHaveBeenCalledTimes(2);

    rerender(
      <BrewDayScreen
        workspaceId="workspace-id"
        batchId="batch-a"
        canRecord
        inputSource="manual"
        labels={labels}
        callbacks={callbacks}
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: labels.start }));
    expect(updateStep).toHaveBeenCalledTimes(3);

    const currentStart = screen.getByRole('button', { name: labels.start });
    expect(currentStart).toBeDisabled();
    expect(currentStart).toHaveAttribute('aria-busy', 'true');

    await act(async () => {
      operations[0]!.request.resolve({
        ...makeStep('step-batch-a', 0, 'running'),
        name: 'Stale A response',
      });
    });

    expect(screen.getByRole('button', { name: labels.start })).toBeDisabled();
    expect(screen.queryByText('Stale A response')).not.toBeInTheDocument();

    await act(async () => {
      operations[2]!.request.resolve({
        ...makeStep('step-batch-a', 0, 'running'),
        name: 'Step batch-a',
      });
    });

    expect(await screen.findByRole('button', { name: labels.finish })).toBeVisible();
    await act(async () => {
      operations[1]!.request.resolve({
        ...makeStep('step-batch-b', 0, 'running'),
        name: 'Stale B response',
      });
    });
    expect(screen.queryByText('Stale B response')).not.toBeInTheDocument();
  });

  it('keeps the steps usable when no brew-day package exists', async () => {
    vi.mocked(listBrewDaySteps).mockResolvedValue({
      items: [makeStep('step-1', 0, 'pending')],
      next_cursor: null,
    });
    vi.mocked(getBrewDayPackage).mockRejectedValue(new ApiError(404, null));

    renderScreen();

    expect(await screen.findAllByText('Step 0')).toHaveLength(2);
    expect(screen.queryByText(labels.packageError)).not.toBeInTheDocument();
  });

  it('keeps action controls keyboard focusable in reading order', async () => {
    vi.mocked(listBrewDaySteps).mockResolvedValue({
      items: [makeStep('step-1', 0, 'pending')],
      next_cursor: null,
    });

    renderScreen();
    const button = await screen.findByRole('button', { name: labels.start });
    button.focus();

    expect(button.tabIndex).toBe(0);
    expect(document.activeElement).toBe(button);
  });

  it('shows the planned step names in Turkish', async () => {
    window.localStorage.setItem('demleme.locale', 'tr');
    try {
      vi.mocked(listBrewDaySteps).mockResolvedValue({
        items: [{ ...makeStep('s1', 0, 'pending'), name: 'Prepare equipment' }],
        next_cursor: null,
      });
      vi.mocked(getBrewDayPackage).mockRejectedValue(new ApiError(404, null));
      renderScreen();
      expect(await screen.findByRole('heading', { name: 'Ekipmanı hazırla' })).toBeVisible();
      expect(screen.queryByText('Prepare equipment')).not.toBeInTheDocument();
    } finally {
      window.localStorage.removeItem('demleme.locale');
    }
  });
});
