import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { apiFetch } from '../api/client';
import { ApiError } from '../api/errors';
import BatchSummary from './BatchSummary';
import { TASTING_NOTE_MAX, updateTastingNote, type BatchSummaryData } from './api';
import { batchSummaryLabels, type BatchSummaryBaseLabels } from './text';

vi.mock('../api/client', () => ({ apiFetch: vi.fn() }));
// The file list has its own test; its request must not take an answer of these tests.
vi.mock('../files/StoredFiles', () => ({
  StoredFiles: (props: { source: string; batchId: string }) => (
    <p>{`files ${props.source} ${props.batchId}`}</p>
  ),
}));

const mockedFetch = vi.mocked(apiFetch);

const text: BatchSummaryBaseLabels = {
  summary: 'Brew summary',
  close: 'Close',
  plannedVolume: 'Planned volume',
  actualVolume: 'Actual volume',
  stepsDone: 'Steps done',
};

const data = {
  plan: { volume_l: 20 },
  actual: { volume_l: 18 },
  steps: { done: 3, total: 5, items: [] },
} as BatchSummaryData;

const dataWithSteps = {
  plan: { volume_l: 20 },
  actual: { volume_l: 18 },
  steps: {
    done: 1,
    total: 2,
    items: [
      { id: 's1', name: 'Mash', planned_seconds: 3600, actual_seconds: 3300 },
      { id: 's2', name: 'Boil', planned_seconds: 1800 },
    ],
  },
} as BatchSummaryData;

const dataWithNote = {
  batch: {
    id: 'b1',
    code: 'B-1',
    version: 7,
    tasting_note: 'Malty.',
  },
  plan: { volume_l: 20 },
  actual: { volume_l: 18 },
  steps: { done: 1, total: 2, items: [] },
} as BatchSummaryData;

function noteLabels() {
  return batchSummaryLabels(text);
}

function renderSummary(onClose: () => void = vi.fn()) {
  render(<BatchSummary summary={data} strings={text} onClose={onClose} />);
}

function renderSummaryWithNote() {
  render(<BatchSummary summary={dataWithNote} strings={text} onClose={vi.fn()} workspaceId="w1" />);
}

afterEach(() => {
  vi.resetAllMocks();
});

describe('BatchSummary', () => {
  it('shows the summary as a heading', () => {
    renderSummary();

    const heading = screen.getByRole('heading', { name: text.summary });
    expect(heading.textContent).toBe(text.summary);
  });

  it('shows the planned and actual volume', () => {
    renderSummary();

    expect(screen.getByText('20')).toBeTruthy();
    expect(screen.getByText('18')).toBeTruthy();
    expect(screen.getByText('3 / 5')).toBeTruthy();
  });

  it('calls onClose from the close button', () => {
    const onClose = vi.fn();
    renderSummary(onClose);

    fireEvent.click(screen.getByRole('button', { name: text.close }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('calls window.print from the print button', () => {
    const print = vi.fn();
    const original = window.print;
    window.print = print;
    try {
      renderSummary();
      const notes = noteLabels();

      fireEvent.click(screen.getByRole('button', { name: notes.print }));
      expect(print).toHaveBeenCalledTimes(1);
    } finally {
      window.print = original;
    }
  });

  it('shows planned and actual seconds from the live step rows', () => {
    render(<BatchSummary summary={dataWithSteps} strings={text} onClose={vi.fn()} />);

    expect(screen.getByText('Mash')).toBeTruthy();
    expect(screen.getByText('Boil')).toBeTruthy();
    expect(screen.getByText('3600')).toBeTruthy();
    expect(screen.getByText('3300')).toBeTruthy();
    expect(screen.getByText('1800')).toBeTruthy();
  });

  it('shows a not-recorded marker when actual_seconds is absent', () => {
    render(<BatchSummary summary={dataWithSteps} strings={text} onClose={vi.fn()} />);

    expect(screen.getAllByText('Not recorded')).toHaveLength(1);
  });

  it('shows the tasting note and the server limit', () => {
    renderSummaryWithNote();
    const notes = noteLabels();

    expect(screen.getByText('Malty.', { selector: 'p' })).toBeTruthy();
    const field = screen.getByLabelText(notes.tastingNoteField) as HTMLTextAreaElement;
    expect(field.value).toBe('Malty.');
    expect(field.maxLength).toBe(TASTING_NOTE_MAX);
  });

  it('disables the save button when the batch record is missing', () => {
    renderSummary();
    const notes = noteLabels();

    const button = screen.getByRole('button', { name: notes.tastingNoteSave });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(notes.tastingNoteReadOnly)).toBeTruthy();
  });

  it('sends the tasting note patch with the version', async () => {
    mockedFetch.mockResolvedValueOnce({ id: 'b1', tasting_note: 'Hoppy.', version: 8 });
    renderSummaryWithNote();
    const notes = noteLabels();
    const field = screen.getByLabelText(notes.tastingNoteField);

    fireEvent.change(field, { target: { value: 'Hoppy.' } });
    fireEvent.click(screen.getByRole('button', { name: notes.tastingNoteSave }));

    await waitFor(() => {
      expect(mockedFetch).toHaveBeenCalledTimes(1);
    });
    expect(mockedFetch).toHaveBeenCalledWith(
      '/v1/workspaces/w1/batches/b1',
      expect.objectContaining({
        method: 'PATCH',
        contentType: 'application/merge-patch+json',
        ifMatch: '"7"',
        body: { tasting_note: 'Hoppy.' },
      }),
    );
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toBe(notes.tastingNoteSaved);
    });
    expect(screen.getByText('Hoppy.', { selector: 'p' })).toBeTruthy();
  });

  it('uses the version that the server returns for the next save', async () => {
    mockedFetch
      .mockResolvedValueOnce({ id: 'b1', tasting_note: 'Hoppy.', version: 8 })
      .mockResolvedValueOnce({ id: 'b1', tasting_note: 'Dry.', version: 9 });
    renderSummaryWithNote();
    const notes = noteLabels();
    const field = screen.getByLabelText(notes.tastingNoteField);

    fireEvent.change(field, { target: { value: 'Hoppy.' } });
    fireEvent.click(screen.getByRole('button', { name: notes.tastingNoteSave }));
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toBe(notes.tastingNoteSaved);
    });

    fireEvent.change(field, { target: { value: 'Dry.' } });
    fireEvent.click(screen.getByRole('button', { name: notes.tastingNoteSave }));

    await waitFor(() => {
      expect(mockedFetch).toHaveBeenCalledTimes(2);
    });
    expect(mockedFetch).toHaveBeenLastCalledWith(
      '/v1/workspaces/w1/batches/b1',
      expect.objectContaining({
        method: 'PATCH',
        contentType: 'application/merge-patch+json',
        ifMatch: '"8"',
        body: { tasting_note: 'Dry.' },
      }),
    );
  });

  it('shows the closed-batch message on 409', async () => {
    mockedFetch.mockRejectedValueOnce(new ApiError(409, null));
    renderSummaryWithNote();
    const notes = noteLabels();

    fireEvent.click(screen.getByRole('button', { name: notes.tastingNoteSave }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(notes.tastingNoteClosed);
    });
    expect(screen.getByText('Malty.', { selector: 'p' })).toBeTruthy();
  });

  it('shows the stale-version message on 412', async () => {
    mockedFetch.mockRejectedValueOnce(new ApiError(412, null));
    renderSummaryWithNote();
    const notes = noteLabels();

    fireEvent.click(screen.getByRole('button', { name: notes.tastingNoteSave }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(notes.tastingNoteStale);
    });
  });

  it('shows the permission message on 403', async () => {
    mockedFetch.mockRejectedValueOnce(new ApiError(403, null));
    renderSummaryWithNote();
    const notes = noteLabels();

    fireEvent.click(screen.getByRole('button', { name: notes.tastingNoteSave }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(notes.tastingNoteForbidden);
    });
  });

  it('shows the generic message on an unknown failure', async () => {
    mockedFetch.mockRejectedValueOnce(new Error('network down'));
    renderSummaryWithNote();
    const notes = noteLabels();

    fireEvent.click(screen.getByRole('button', { name: notes.tastingNoteSave }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toBe(notes.tastingNoteError);
    });
  });
});

describe('updateTastingNote', () => {
  it('encodes the workspace and the batch identifier in the patch path', async () => {
    mockedFetch.mockResolvedValueOnce({ id: 'b/2', tasting_note: 'Dry.', version: 4 });

    await updateTastingNote('w 1', 'b/2', 'Dry.', 4);

    expect(mockedFetch).toHaveBeenCalledWith(
      '/v1/workspaces/w%201/batches/b%2F2',
      expect.objectContaining({
        method: 'PATCH',
        contentType: 'application/merge-patch+json',
        ifMatch: '"4"',
        body: { tasting_note: 'Dry.' },
      }),
    );
  });
});

it('shows the planned step names in Turkish', () => {
  window.localStorage.setItem('demleme.locale', 'tr');
  try {
    render(
      <BatchSummary
        summary={
          {
            steps: {
              done: 0,
              total: 2,
              items: [
                { id: 's1', kind: 'prepare', name: 'Prepare equipment' },
                { id: 's2', kind: 'mash_step', name: 'Mash step 1: 67 C' },
              ],
            },
          } as unknown as BatchSummaryData
        }
        strings={text}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('rowheader', { name: 'Ekipmanı hazırla' })).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Mash adımı 1: 67\u00a0°C' })).toBeInTheDocument();
  } finally {
    window.localStorage.removeItem('demleme.locale');
  }
});
