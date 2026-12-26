import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E22Screen } from './E22Screen';
import type { E22CipRecord, E22PackageRecord, E22ScreenProps, E22Text } from './E22Screen';
import { createCipRun } from './api';
import type { CipRun } from './api';

vi.mock('./api', () => ({
  createCipRun: vi.fn(),
  createPackagingRun: vi.fn(),
  listCipRuns: vi.fn(),
}));

const text: E22Text = {
  title: 't-title',
  description: 't-desc',
  cipTitle: 't-cip',
  packageTitle: 't-pack',
  cipTableLabel: 't-ciptable',
  packageTableLabel: 't-packtable',
  stepColumn: 't-step',
  concentrationColumn: 't-conc',
  temperatureColumn: 't-temp',
  durationColumn: 't-dur',
  formatColumn: 't-format',
  countColumn: 't-count',
  volumeColumn: 't-volume',
  cipEmptyTitle: 't-cip-empty',
  cipEmptyDescription: 't-cip-empty-d',
  packageEmptyTitle: 't-pack-empty',
  packageEmptyDescription: 't-pack-empty-d',
  lotLabel: 't-lot',
  labelInfoAction: 't-label',
  printAction: 't-print',
  cleanTankTitle: 't-note-title',
  cleanTankNote: 't-note',
  loadingTitle: 't-loading',
  loadingDescription: 't-loading-d',
  errorTitle: 't-error',
  errorDescription: 't-error-d',
  retryAction: 't-retry',
  permissionTitle: 't-perm',
  permissionDescription: 't-perm-d',
  cipProgramLabel: 't-program',
  cipResultLabel: 't-result',
  cipResultPass: 't-pass',
  cipResultFail: 't-fail',
  cipStartedAtLabel: 't-started',
  cipEndedAtLabel: 't-ended',
  cipSubmitAction: 't-submit',
  cipRequiredError: 't-required',
  cipEndBeforeStartError: 't-end-before-start',
};

const cip: E22CipRecord = {
  subtitle: 'cip-sub',
  steps: [{ id: 's1', name: 'step-one', concentration: '2.1', temperature: '71', duration: '20' }],
  facts: [{ id: 'f1', label: 'f-result', value: 'clean', tone: 'success' }],
};
const packaging: E22PackageRecord = {
  subtitle: 'pack-sub',
  lotCode: 'LOT-1',
  lines: [{ id: 'p1', format: 'keg-30', count: '12', volume: '360' }],
  facts: [{ id: 'f2', label: 'f-yield', value: '97.8' }],
};

function setup(props: Partial<E22ScreenProps> = {}) {
  return render(<E22Screen text={text} state="ready" cip={cip} packaging={packaging} {...props} />);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('E22Screen', () => {
  it('renders cip and packaging records from props', () => {
    setup();
    expect(screen.getByText('step-one')).toBeTruthy();
    expect(screen.getByText('keg-30')).toBeTruthy();
    expect(screen.getByText('clean')).toBeTruthy();
    expect(screen.getByLabelText('t-lot')).toHaveProperty('value', 'LOT-1');
  });

  it('calls action callbacks', () => {
    const onPrint = vi.fn();
    const onLabelInfo = vi.fn();
    setup({ onPrint, onLabelInfo });
    fireEvent.click(screen.getByRole('button', { name: 't-print' }));
    fireEvent.click(screen.getByRole('button', { name: 't-label' }));
    expect(onPrint).toHaveBeenCalledTimes(1);
    expect(onLabelInfo).toHaveBeenCalledTimes(1);
  });

  it('shows empty states when records have no rows', () => {
    setup({ cip: null, packaging: null });
    expect(screen.getByText('t-cip-empty')).toBeTruthy();
    expect(screen.getByText('t-pack-empty')).toBeTruthy();
  });

  it('shows loading state', () => {
    setup({ state: 'loading' });
    expect(screen.getByText('t-loading')).toBeTruthy();
    expect(screen.queryByText('step-one')).toBeNull();
  });

  it('shows error state with retry', () => {
    const onRetry = vi.fn();
    setup({ state: 'error', onRetry });
    fireEvent.click(screen.getByRole('button', { name: 't-retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows permission state without data', () => {
    setup({ state: 'permission' });
    expect(screen.getByText('t-perm')).toBeTruthy();
    expect(screen.queryByText('step-one')).toBeNull();
  });

  it('does not show the CIP form without a workspace and a target', () => {
    setup();
    expect(screen.queryByText('t-note-title')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 't-submit' })).toBeNull();
  });

  it('records a CIP run through the server and shows it in the list', async () => {
    const run: CipRun = {
      id: 'run-1',
      program: 'caustic-rinse',
      result: 'pass',
      started_at: '2026-01-01T00:00:00Z',
      ended_at: '2026-01-01T00:30:00Z',
      target_kind: 'container',
      target_ids: ['c-1'],
      created_by: 'user-1',
      steps: [],
    };
    vi.mocked(createCipRun).mockResolvedValue(run);
    const onCipRunCreated = vi.fn();
    setup({
      workspaceId: 'ws-1',
      cipTarget: { kind: 'container', id: 'c-1' },
      onCipRunCreated,
    });
    fireEvent.change(screen.getByLabelText('t-program'), { target: { value: 'caustic-rinse' } });
    fireEvent.click(screen.getByRole('radio', { name: 't-pass' }));
    fireEvent.change(screen.getByLabelText('t-started'), { target: { value: '2026-01-01T00:00' } });
    fireEvent.change(screen.getByLabelText('t-ended'), { target: { value: '2026-01-01T00:30' } });
    fireEvent.click(screen.getByRole('button', { name: 't-submit' }));
    await screen.findByText('caustic-rinse');
    expect(vi.mocked(createCipRun)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(createCipRun)).toHaveBeenCalledWith(
      'ws-1',
      expect.objectContaining({
        program: 'caustic-rinse',
        result: 'pass',
        started_at: new Date('2026-01-01T00:00').toISOString(),
        ended_at: new Date('2026-01-01T00:30').toISOString(),
        target_kind: 'container',
        target_ids: ['c-1'],
      }),
      expect.anything(),
    );
    expect(onCipRunCreated).toHaveBeenCalledTimes(1);
    expect(onCipRunCreated).toHaveBeenCalledWith(run);
  });

  it('sends the same key again when the server did not answer', async () => {
    vi.mocked(createCipRun).mockReset();
    vi.mocked(createCipRun).mockRejectedValue(new TypeError('offline'));
    setup({ workspaceId: 'ws-1', cipTarget: { kind: 'container', id: 'c-1' } });
    fireEvent.change(screen.getByLabelText('t-program'), { target: { value: 'caustic-rinse' } });
    fireEvent.click(screen.getByRole('radio', { name: 't-pass' }));
    fireEvent.change(screen.getByLabelText('t-started'), { target: { value: '2026-01-01T00:00' } });
    fireEvent.change(screen.getByLabelText('t-ended'), { target: { value: '2026-01-01T00:30' } });
    const submit = () => fireEvent.click(screen.getByRole('button', { name: 't-submit' }));

    submit();
    await waitFor(() => expect(createCipRun).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole('button', { name: 't-submit' })).toBeEnabled());
    submit();
    await waitFor(() => expect(createCipRun).toHaveBeenCalledTimes(2));

    const [first, second] = vi.mocked(createCipRun).mock.calls;
    expect(first?.[2]?.idempotencyKey).toBeTruthy();
    expect(second?.[2]?.idempotencyKey).toBe(first?.[2]?.idempotencyKey);
  });

  it('does not submit and shows errors when required fields are empty', () => {
    setup({ workspaceId: 'ws-1', cipTarget: { kind: 'container', id: 'c-1' } });
    fireEvent.click(screen.getByRole('button', { name: 't-submit' }));
    expect(vi.mocked(createCipRun)).not.toHaveBeenCalled();
    expect(screen.getAllByText('t-required').length).toBeGreaterThan(0);
  });

  it('does not submit when the end is before the start', () => {
    setup({ workspaceId: 'ws-1', cipTarget: { kind: 'container', id: 'c-1' } });
    fireEvent.change(screen.getByLabelText('t-program'), { target: { value: 'rinse' } });
    fireEvent.click(screen.getByRole('radio', { name: 't-fail' }));
    fireEvent.change(screen.getByLabelText('t-started'), { target: { value: '2026-01-01T01:00' } });
    fireEvent.change(screen.getByLabelText('t-ended'), { target: { value: '2026-01-01T00:30' } });
    fireEvent.click(screen.getByRole('button', { name: 't-submit' }));
    expect(vi.mocked(createCipRun)).not.toHaveBeenCalled();
    expect(screen.getByText('t-end-before-start')).toBeTruthy();
  });
});
