import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E43Screen } from './E43Screen';
import type { DeviationRecord, E43Text } from './E43Screen';

const text: E43Text = {
  title: 'T-title',
  description: 'T-desc',
  tableLabel: 'T-table',
  columnTitle: 'T-col-title',
  columnSource: 'T-col-source',
  columnMagnitude: 'T-col-mag',
  columnStatus: 'T-col-status',
  columnDate: 'T-col-date',
  noteLabel: 'T-note',
  noteErrorMessage: 'T-note-error',
  saveAction: 'T-save',
  loadingTitle: 'T-loading',
  emptyTitle: 'T-empty',
  errorTitle: 'T-error',
  retryAction: 'T-retry',
  permissionTitle: 'T-denied',
};

const records: DeviationRecord[] = [
  {
    id: 'd1',
    title: 'Row one',
    source: 'Batch 1',
    magnitude: '6 %',
    statusLabel: 'Open',
    statusTone: 'warning',
    date: '2026-12-01',
  },
];

afterEach(cleanup);

describe('E43Screen', () => {
  it('renders records and header', () => {
    render(<E43Screen text={text} records={records} />);
    expect(screen.getByRole('heading', { name: 'T-title' })).toBeTruthy();
    expect(screen.getByText('Row one')).toBeTruthy();
    expect(screen.getByText('Open')).toBeTruthy();
  });

  it('shows empty state', () => {
    render(<E43Screen text={text} records={[]} />);
    expect(screen.getByText('T-empty')).toBeTruthy();
  });

  it('shows loading state without table', () => {
    render(<E43Screen text={text} records={records} state="loading" />);
    expect(screen.getByText('T-loading')).toBeTruthy();
    expect(screen.queryByText('Row one')).toBeNull();
  });

  it('shows error state and retries', () => {
    const onRetry = vi.fn();
    render(<E43Screen text={text} records={[]} state="error" onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button', { name: 'T-retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows permission state', () => {
    render(<E43Screen text={text} records={records} state="permission" />);
    expect(screen.getByText('T-denied')).toBeTruthy();
    expect(screen.queryByText('Row one')).toBeNull();
  });

  it('hides the form without write access', () => {
    render(<E43Screen text={text} records={records} canWrite={false} />);
    expect(screen.queryByRole('button', { name: 'T-save' })).toBeNull();
  });

  it('validates and submits the note', () => {
    const onSubmitNote = vi.fn();
    render(<E43Screen text={text} records={records} onSubmitNote={onSubmitNote} />);
    fireEvent.click(screen.getByRole('button', { name: 'T-save' }));
    expect(onSubmitNote).not.toHaveBeenCalled();
    expect(screen.getByText('T-note-error')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('T-note'), { target: { value: ' cause ' } });
    fireEvent.click(screen.getByRole('button', { name: 'T-save' }));
    expect(onSubmitNote).toHaveBeenCalledWith('cause');
  });

  it('shows the submit error', () => {
    render(<E43Screen text={text} records={records} submitError="T-submit-error" />);
    expect(screen.getByText('T-submit-error')).toBeTruthy();
  });
});
