import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import PackageAction from './PackageAction';

const mocks = vi.hoisted(() => ({
  getBatch: vi.fn(),
  transitionBatch: vi.fn(),
  listPackageTypes: vi.fn(),
  createPackagingRun: vi.fn(),
  createPackagingRunLine: vi.fn(),
  runTool: vi.fn(),
}));

vi.mock('../api', () => ({
  getBatch: mocks.getBatch,
  transitionBatch: mocks.transitionBatch,
}));
vi.mock('../../screens/e22/api', () => ({
  listPackageTypes: mocks.listPackageTypes,
  createPackagingRun: mocks.createPackagingRun,
  createPackagingRunLine: mocks.createPackagingRunLine,
}));
vi.mock('../../tools/api', () => ({ runTool: mocks.runTool }));

const stages = { conditioning: 'fermenting', packaging: 'conditioning' } as const;
let batch = { stage: 'fermenting', version: 1 };

async function open() {
  fireEvent.click(await screen.findByRole('button', { name: 'Bottle / keg' }));
  return within(screen.getByRole('dialog'));
}

describe('PackageAction', () => {
  beforeEach(() => {
    batch = { stage: 'fermenting', version: 1 };
    for (const mock of Object.values(mocks)) mock.mockReset();
    mocks.getBatch.mockImplementation(async () => batch);
    mocks.transitionBatch.mockImplementation(async (_ws, _id, to: keyof typeof stages) => {
      expect(batch.stage).toBe(stages[to]);
      batch = { stage: to, version: batch.version + 1 };
      return batch;
    });
    mocks.listPackageTypes.mockResolvedValue({
      items: [{ id: 'type-1', kind: 'bottle', name: 'Bottle 0.33 L' }],
    });
    mocks.createPackagingRun.mockResolvedValue({ id: 'run-1' });
    mocks.createPackagingRunLine.mockResolvedValue({ id: 'line-1' });
    mocks.runTool.mockResolvedValue({ priming_g: 115.4 });
  });

  afterEach(cleanup);

  it('shows the priming amount of the server', async () => {
    render(<PackageAction workspaceId="ws" batchId="b" countable={false} />);
    const dialog = await open();
    fireEvent.change(dialog.getByLabelText('Beer volume to package (L)'), {
      target: { value: '19' },
    });
    fireEvent.change(dialog.getByLabelText('Carbonation (CO2 volumes)'), {
      target: { value: '2.4' },
    });
    fireEvent.change(dialog.getByLabelText('Highest fermentation temperature (°C)'), {
      target: { value: '20' },
    });
    fireEvent.click(dialog.getByRole('button', { name: 'Calculate priming' }));
    expect(await dialog.findByText('Priming sugar: 115.4 g')).toBeTruthy();
    expect(mocks.runTool).toHaveBeenCalledWith('ws', 'carbonation', {
      type: 'bottle',
      co2_volumes: 2.4,
      temp_c: 20,
      volume_l: 19,
      agent: 'corn_sugar',
    });
  });

  it('moves the batch to packaging without a count when there is no production module', async () => {
    render(<PackageAction workspaceId="ws" batchId="b" countable={false} />);
    const dialog = await open();
    expect(dialog.queryByLabelText('Number of containers')).toBeNull();
    fireEvent.click(dialog.getByRole('button', { name: 'Mark as packaged' }));
    expect(await screen.findByText('The batch is packaged.')).toBeTruthy();
    expect(mocks.createPackagingRun).not.toHaveBeenCalled();
  });

  it('records the count, then moves the batch; a retry does not record again', async () => {
    mocks.transitionBatch.mockRejectedValueOnce(new ApiError(500, null));
    render(<PackageAction workspaceId="ws" batchId="b" countable />);
    const dialog = await open();
    fireEvent.change(dialog.getByLabelText('Beer volume to package (L)'), {
      target: { value: '19' },
    });
    await dialog.findByRole('option', { name: 'Bottle 0.33 L' });
    fireEvent.change(dialog.getByLabelText('Package type'), { target: { value: 'type-1' } });
    fireEvent.change(dialog.getByLabelText('Number of containers'), { target: { value: '57' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Mark as packaged' }));
    expect(await dialog.findByRole('alert')).toBeTruthy();
    fireEvent.click(dialog.getByRole('button', { name: 'Mark as packaged' }));
    expect(await screen.findByText('The batch is packaged.')).toBeTruthy();
    expect(mocks.createPackagingRun).toHaveBeenCalledTimes(1);
    expect(mocks.createPackagingRunLine).toHaveBeenCalledTimes(1);
    expect(mocks.createPackagingRunLine.mock.calls[0]?.[2]).toEqual({ quantity: 57 });
  });

  it('does not move the batch without a count', async () => {
    render(<PackageAction workspaceId="ws" batchId="b" countable />);
    const dialog = await open();
    fireEvent.click(dialog.getByRole('button', { name: 'Mark as packaged' }));
    expect(await dialog.findByRole('alert')).toBeTruthy();
    expect(mocks.transitionBatch).not.toHaveBeenCalled();
  });
});
