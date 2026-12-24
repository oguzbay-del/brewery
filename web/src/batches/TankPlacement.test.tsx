import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { useModuleAccess } from '../modules/ModulesProvider';
import TankPlacement from './TankPlacement';
import { getTanksNow, placeBatch, type TankTour } from './tankPlacementApi';
import { tankPlacementText } from './tankPlacementText';

vi.mock('./tankPlacementApi');
vi.mock('../modules/ModulesProvider', () => ({ useModuleAccess: vi.fn() }));

const tanks = vi.mocked(getTanksNow);
const place = vi.mocked(placeBatch);
const moduleAccess = vi.mocked(useModuleAccess);
const text = tankPlacementText();

function tank(id: string, name: string, batch: string | null): TankTour['items'][number] {
  return { vessel_id: id, vessel_name: name, batch_id: batch, status: 'empty', alerts: [] };
}

const tour: TankTour = {
  date: '2026-12-24',
  items: [tank('v1', 'FV-1', null), tank('v2', 'FV-2', 'other')],
};

function renderEntry(props: Partial<Parameters<typeof TankPlacement>[0]> = {}) {
  return render(
    <TankPlacement workspaceId="w" batchId="b" stage="fermenting" canRecord {...props} />,
  );
}

async function openDialog() {
  fireEvent.click(await screen.findByRole('button', { name: text.open }));
}

function fill(volume = '18,5') {
  fireEvent.click(screen.getByRole('button', { name: new RegExp(text.tank) }));
  expect(screen.queryByRole('option', { name: 'FV-2' })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('option', { name: 'FV-1' }));
  fireEvent.change(screen.getByLabelText(text.volume), { target: { value: volume } });
  fireEvent.change(screen.getByLabelText(text.time), { target: { value: '2026-12-01T08:30' } });
}

function submit() {
  fireEvent.click(screen.getByRole('button', { name: text.submit }));
}

function problem(status: number, code: string, field = '/volume_l') {
  return new ApiError(status, {
    type: '/errors/x',
    title: 'Server title',
    status,
    code: status === 409 ? 'conflict' : 'validation_failed',
    errors: [{ field, code }],
  });
}

describe('TankPlacement', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    moduleAccess.mockReturnValue('on');
    tanks.mockResolvedValue(tour);
  });
  afterEach(cleanup);

  it('places the batch in an empty tank with the volume and the past time', async () => {
    place.mockResolvedValue({
      occupancy_id: 'o',
      vessel_id: 'v1',
      batch_id: 'b',
      volume_l: 18.5,
      occurred_at: '2026-12-01T08:30:00Z',
    });
    renderEntry();
    await openDialog();
    expect(screen.getByText(text.pastNote)).toBeVisible();
    fill();
    submit();
    expect(await screen.findByText(text.placed('FV-1'))).toBeVisible();
    expect(place).toHaveBeenCalledExactlyOnceWith(
      'w',
      'v1',
      { batch_id: 'b', volume_l: 18.5, occurred_at: new Date('2026-12-01T08:30').toISOString() },
      expect.any(String),
    );
    expect(screen.queryByRole('button', { name: text.open })).not.toBeInTheDocument();
  });

  it.each([
    ['vessel_not_clean', 409],
    ['vessel_occupied', 409],
    ['batch_already_placed', 409],
    ['target_capacity_exceeded', 422],
    ['in_future', 422],
  ])('shows the server error %s in clear text', async (code, status) => {
    place.mockRejectedValue(problem(status, code));
    renderEntry();
    await openDialog();
    fill();
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(text.errors[code]!);
  });

  it('keeps the key after a lost answer and makes a new one after a refusal', async () => {
    place
      .mockRejectedValueOnce(new TypeError('network'))
      .mockRejectedValueOnce(problem(409, 'vessel_not_clean'))
      .mockRejectedValueOnce(problem(409, 'vessel_not_clean'));
    renderEntry();
    await openDialog();
    fill();
    submit();
    expect(await screen.findByText(text.error)).toBeVisible();
    submit();
    expect(await screen.findByText(text.errors.vessel_not_clean!)).toBeVisible();
    submit();
    await screen.findByText(text.errors.vessel_not_clean!);
    const keys = place.mock.calls.map((call) => call[3]);
    expect(keys[0]).toBe(keys[1]);
    expect(keys[2]).not.toBe(keys[1]);
  });

  it('reads the tanks again after a conflict', async () => {
    place.mockRejectedValue(problem(409, 'vessel_occupied'));
    renderEntry();
    await openDialog();
    fill();
    tanks.mockResolvedValue({ ...tour, items: [tank('v9', 'FV-9', null)] });
    submit();
    expect(await screen.findByRole('alert')).toHaveTextContent(text.errors['vessel_occupied']!);
    await vi.waitFor(() =>
      expect(screen.getByRole('button', { name: text.submit })).toBeDisabled(),
    );
  });

  it('does not send an invalid volume', async () => {
    renderEntry();
    await openDialog();
    fill('0');
    submit();
    expect(await screen.findByText(text.volumeError)).toBeVisible();
    expect(place).not.toHaveBeenCalled();
  });

  it('shows no entry for a batch that is in a tank', async () => {
    tanks.mockResolvedValue({ ...tour, items: [tank('v2', 'FV-2', 'b')] });
    const { container } = renderEntry();
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('says that there is no empty tank when all tanks are occupied', async () => {
    tanks.mockResolvedValue({ ...tour, items: [tank('v2', 'FV-2', 'other')] });
    renderEntry();
    expect(await screen.findByText(text.noEmptyTank)).toBeVisible();
    expect(screen.queryByRole('button', { name: text.open })).not.toBeInTheDocument();
  });

  it.each([
    ['without batch.record', { canRecord: false }, 'on'],
    ['for a completed batch', { stage: 'completed' }, 'on'],
    ['with the module off', {}, 'off'],
    ['with a read-only module', {}, 'read_only'],
  ] as const)('shows nothing and reads nothing %s', (_, props, access) => {
    moduleAccess.mockReturnValue(access);
    const { container } = renderEntry(props);
    expect(container).toBeEmptyDOMElement();
    expect(tanks).not.toHaveBeenCalled();
  });

  it('hides on a 403 read and offers a retry on another read error', async () => {
    tanks.mockRejectedValueOnce(new ApiError(403, null));
    const first = renderEntry();
    await vi.waitFor(() => expect(first.container).toBeEmptyDOMElement());
    cleanup();
    tanks.mockRejectedValueOnce(new ApiError(500, null));
    renderEntry();
    fireEvent.click(await screen.findByRole('button', { name: text.retry }));
    expect(await screen.findByRole('button', { name: text.open })).toBeVisible();
  });
});
