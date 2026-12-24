import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ModuleAccess } from '../../modules/ModulesProvider';
import type { FermentationLabels } from './FermentationMeasurements';
import { E06Route } from './E06Route';

const mocks = vi.hoisted(() => ({
  access: { current: 'on' as ModuleAccess },
  listMeasurements: vi.fn(),
  createMeasurement: vi.fn(),
  loadTargetSegments: vi.fn(),
}));

const labels = vi.hoisted<FermentationLabels>(() => ({
  title: 'Fermentation',
  loading: 'Loading measurements',
  error: 'The measurements could not be loaded',
  empty: 'No measurement yet',
  retry: 'Try again',
  date: 'Date',
  measurement: 'Measurement',
  value: 'Value',
  source: 'Source',
  tableRegionLabel: 'Measurements',
  loadMore: 'Load more',
  typeLabel: 'Type',
  valueLabel: 'Value',
  dateLabel: 'Date',
  sourceLabel: 'Source',
  submit: 'Add measurement',
  submitError: 'The measurement could not be saved',
  readOnly: 'The measurement list is read only',
  moduleDisabled: 'The module is off',
  moduleLoading: 'Module state is loading',
  kinds: { sg: 'Gravity', temp_c: 'Temperature', ph: 'pH' },
  sources: { manual: 'Manual', paper: 'Paper', device: 'Device' },
}));

vi.mock('../../modules/ModulesProvider', () => ({
  useModuleAccess: () => mocks.access.current,
}));

vi.mock('./api', () => ({
  listMeasurements: mocks.listMeasurements,
  createMeasurement: mocks.createMeasurement,
}));

vi.mock('./profileApi', () => ({
  loadTargetSegments: mocks.loadTargetSegments,
}));

vi.mock('../../i18n/useText', () => ({
  useTranslate: () => (key: string) => key,
}));

vi.mock('../../i18n/productScreenLabels', () => ({
  fermentationLabels: () => labels,
}));

const sgMeasurement = {
  id: 'm-1',
  kind: 'sg',
  value: 1.05,
  measured_at: '2026-12-01T10:00:00.000Z',
  source: 'manual',
};

describe('E06Route', () => {
  beforeEach(() => {
    mocks.access.current = 'on';
    mocks.listMeasurements.mockReset();
    mocks.createMeasurement.mockReset();
    mocks.listMeasurements.mockImplementation(
      async (_workspaceId: string, _batchId: string, params: { kind: string }) => ({
        items: params.kind === 'sg' ? [sgMeasurement] : [],
        next_cursor: null,
      }),
    );
    mocks.createMeasurement.mockResolvedValue(undefined);
    mocks.loadTargetSegments.mockReset();
    mocks.loadTargetSegments.mockResolvedValue([
      {
        name: 'Primary',
        fromMs: Date.parse('2026-12-01T00:00:00.000Z'),
        toMs: Date.parse('2026-12-08T00:00:00.000Z'),
        tempC: 18,
      },
    ]);
  });

  afterEach(() => {
    cleanup();
  });

  it('shows the add-measurement form when the core module is on', async () => {
    render(<E06Route workspaceId="ws-1" batchId="batch-1" />);
    expect(await screen.findByRole('button', { name: labels.submit })).toBeTruthy();
  });

  it('hides the add-measurement form when the core module is read only', async () => {
    mocks.access.current = 'read_only';
    render(<E06Route workspaceId="ws-1" batchId="batch-1" />);
    expect(await screen.findByText(labels.readOnly)).toBeTruthy();
    expect(screen.queryByRole('button', { name: labels.submit })).toBeNull();
  });

  it('shows the batch measurements in the table', async () => {
    render(<E06Route workspaceId="ws-1" batchId="batch-1" />);
    expect(await screen.findByRole('cell', { name: '1.050' })).toBeTruthy();
  });

  it('draws the measurement chart with the profile target above the table', async () => {
    render(<E06Route workspaceId="ws-1" batchId="batch-1" />);
    expect(await screen.findByTestId('gravity-line')).toBeTruthy();
    await vi.waitFor(() => {
      expect(mocks.loadTargetSegments).toHaveBeenCalledWith('ws-1', 'batch-1', expect.anything());
      expect(screen.getByTestId('target-band').querySelectorAll('rect')).toHaveLength(1);
    });
  });
});
