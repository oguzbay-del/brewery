import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { ChartMeasurement, TargetSegment } from './chartModel';
import { fermentationChartText } from './chartText';
import { FermentationChart } from './FermentationChart';

const day = 24 * 60 * 60 * 1000;
const start = Date.parse('2026-12-01T00:00:00.000Z');
const at = (days: number) => new Date(start + days * day).toISOString();
const text = fermentationChartText('en');

const readings: ChartMeasurement[] = [
  { id: 'sg-1', kind: 'sg', value: 1.052, measured_at: at(0) },
  { id: 't-1', kind: 'temp_c', value: 18, measured_at: at(0) },
  { id: 'sg-2', kind: 'sg', value: 1.013, measured_at: at(5) },
];

const segments: TargetSegment[] = [
  { name: 'Primary', fromMs: start, toMs: start + 7 * day, tempC: 18 },
];

afterEach(cleanup);

describe('FermentationChart', () => {
  it('draws one marker for each reading and a text summary for screen readers', () => {
    const { container } = render(
      <FermentationChart
        measurements={readings}
        segments={segments}
        targetState="ready"
        text={text}
        locale="en"
      />,
    );
    const chart = screen.getByRole('img', { name: text.chartLabel });
    expect(chart.querySelectorAll('circle')).toHaveLength(2);
    expect(container.querySelectorAll('.fermentation-chart__series--temp rect')).toHaveLength(1);
    expect(screen.getByTestId('target-band').querySelectorAll('rect')).toHaveLength(1);
    const summaryId = chart.getAttribute('aria-describedby');
    const summary = summaryId ? document.getElementById(summaryId) : null;
    expect(summary?.textContent).toContain('Latest gravity 1.013.');
    expect(summary?.textContent).toContain('Latest temperature 18\u00a0°C.');
    expect(summary?.textContent).toContain('3 readings');
    expect(screen.getByText(text.target)).toBeTruthy();
  });

  it('shows a new measurement after the parent adds it', () => {
    const { rerender } = render(
      <FermentationChart
        measurements={readings}
        segments={[]}
        targetState="missing"
        text={text}
        locale="en"
      />,
    );
    expect(screen.getByRole('img').querySelectorAll('circle')).toHaveLength(2);
    rerender(
      <FermentationChart
        measurements={[...readings, { id: 'sg-3', kind: 'sg', value: 1.01, measured_at: at(6) }]}
        segments={[]}
        targetState="missing"
        text={text}
        locale="en"
      />,
    );
    expect(screen.getByRole('img').querySelectorAll('circle')).toHaveLength(3);
    expect(screen.getByText(/Latest gravity 1\.010\./)).toBeTruthy();
    expect(screen.getByText(text.targetMissing)).toBeTruthy();
    expect(screen.queryByText(text.target)).toBeNull();
  });

  it('changes the time range with the segmented control', () => {
    render(
      <FermentationChart
        measurements={readings}
        segments={segments}
        targetState="ready"
        text={text}
        locale="en"
      />,
    );
    fireEvent.click(screen.getByRole('radio', { name: text.ranges.day }));
    expect(screen.getByRole('img').querySelectorAll('circle')).toHaveLength(1);
    fireEvent.click(screen.getByRole('radio', { name: text.ranges.all }));
    expect(screen.getByRole('img').querySelectorAll('circle')).toHaveLength(2);
  });

  it('says so when there is no gravity or temperature reading, and when the target failed', () => {
    render(
      <FermentationChart
        measurements={[{ id: 'ph', kind: 'ph', value: 4.2, measured_at: at(0) }]}
        segments={[]}
        targetState="error"
        text={fermentationChartText('tr-TR')}
        locale="tr"
      />,
    );
    expect(screen.queryByRole('img')).toBeNull();
    expect(screen.getByText(fermentationChartText('tr').noChartData)).toBeTruthy();
    expect(screen.getByText(fermentationChartText('tr').targetError)).toBeTruthy();
  });
});
