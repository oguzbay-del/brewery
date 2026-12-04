import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E22Screen } from './E22Screen';
import type { E22CipRecord, E22PackageRecord, E22ScreenProps, E22Text } from './E22Screen';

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

afterEach(cleanup);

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
});
