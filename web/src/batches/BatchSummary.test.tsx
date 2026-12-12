import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import BatchSummary from './BatchSummary';
import type { BatchSummaryData } from './api';
import type { BatchText } from './text';

const text = {
  summary: 'Brew summary',
  close: 'Close',
  plannedVolume: 'Planned volume',
  actualVolume: 'Actual volume',
  stepsDone: 'Steps done',
  planVersusActual: 'Plan versus actual',
  stepColumn: 'Step',
  plannedColumn: 'Planned',
  actualColumn: 'Actual',
  notRecorded: 'Not recorded',
  noStepData: 'No step data.',
} as unknown as BatchText;

const data = {
  plan: { volume_l: 20 },
  actual: { volume_l: 18 },
  steps: { done: 3, total: 5 },
} as unknown as BatchSummaryData;

const dataWithSteps = {
  plan: { volume_l: 20 },
  actual: { volume_l: 18 },
  steps: {
    done: 1,
    total: 2,
    items: [
      { id: 's1', name: 'Mash', planned: 60, actual: 55 },
      { id: 's2', name: 'Boil', planned: 30 },
    ],
  },
} as unknown as BatchSummaryData;

function renderSummary(onClose: () => void = vi.fn()) {
  render(<BatchSummary summary={data} strings={text} onClose={onClose} />);
}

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

  it('shows planned and actual values for each step', () => {
    render(<BatchSummary summary={dataWithSteps} strings={text} onClose={vi.fn()} />);

    expect(screen.getByText('Mash')).toBeTruthy();
    expect(screen.getByText('Boil')).toBeTruthy();
    expect(screen.getByText('60')).toBeTruthy();
    expect(screen.getByText('55')).toBeTruthy();
    expect(screen.getByText('30')).toBeTruthy();
  });

  it('shows a not-recorded marker when a step has no actual value', () => {
    render(<BatchSummary summary={dataWithSteps} strings={text} onClose={vi.fn()} />);

    expect(screen.getAllByText(text.notRecorded)).toHaveLength(1);
  });
});
