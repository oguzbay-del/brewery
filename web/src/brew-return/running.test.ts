import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatRemaining, readRunningBrewDay } from './running';

const api = vi.hoisted(() => ({
  listBatches: vi.fn(),
  listBrewDaySteps: vi.fn(),
  getBrewDayPackage: vi.fn(),
}));

vi.mock('../batches/api', () => ({ listBatches: api.listBatches }));
vi.mock('../batches/brew-day/api', () => ({
  listBrewDaySteps: api.listBrewDaySteps,
  getBrewDayPackage: api.getBrewDayPackage,
}));

const batch = (id: string) => ({ id, stage: 'brewing' });
const step = (id: string, position: number, status: string, extra: object = {}) => ({
  id,
  position,
  status,
  kind: 'boil',
  name: 'Boil',
  ...extra,
});

afterEach(() => vi.resetAllMocks());

describe('readRunningBrewDay', () => {
  it('is null without a batch in the brewing stage', async () => {
    api.listBatches.mockResolvedValue({ items: [{ id: 'a', stage: 'planned' }] });
    await expect(readRunningBrewDay('w')).resolves.toBeNull();
    expect(api.listBatches).toHaveBeenCalledWith('w', { stage: 'brewing', sort: '-id' }, undefined);
    expect(api.listBrewDaySteps).not.toHaveBeenCalled();
  });

  it('prefers the batch with a running step and ends its timer from the server values', async () => {
    api.listBatches.mockResolvedValue({ items: [batch('a'), batch('b')] });
    api.listBrewDaySteps.mockImplementation((_workspace: string, id: string) =>
      Promise.resolve({
        items:
          id === 'a'
            ? [step('a1', 0, 'pending')]
            : [
                step('b2', 1, 'running', { actual_start_at: '2026-12-24T10:00:00Z' }),
                step('b1', 0, 'done'),
                step('b3', 2, 'pending'),
              ],
      }),
    );
    api.getBrewDayPackage.mockResolvedValue({
      content: { steps: [{ step_id: 'b2', duration_min: 60 }] },
    });
    await expect(readRunningBrewDay('w')).resolves.toEqual({
      batchId: 'b',
      stepName: expect.any(String) as string,
      number: 2,
      total: 3,
      endsAt: Date.parse('2026-12-24T11:00:00Z'),
    });
  });

  it('shows the next step without a timer when no step runs', async () => {
    api.listBatches.mockResolvedValue({ items: [batch('a')] });
    api.listBrewDaySteps.mockResolvedValue({ items: [step('a1', 0, 'pending')] });
    await expect(readRunningBrewDay('w')).resolves.toMatchObject({ batchId: 'a', endsAt: null });
    expect(api.getBrewDayPackage).not.toHaveBeenCalled();
  });

  it('has no timer for a very long step or without a package', async () => {
    api.listBatches.mockResolvedValue({ items: [batch('a')] });
    api.listBrewDaySteps.mockResolvedValue({
      items: [step('a1', 0, 'running', { actual_start_at: '2026-12-24T10:00:00Z' })],
    });
    api.getBrewDayPackage.mockResolvedValueOnce({
      content: { steps: [{ step_id: 'a1', duration_min: 20160 }] },
    });
    await expect(readRunningBrewDay('w')).resolves.toMatchObject({ endsAt: null });
    api.getBrewDayPackage.mockRejectedValueOnce(new Error('404'));
    await expect(readRunningBrewDay('w')).resolves.toMatchObject({ endsAt: null });
  });
});

describe('formatRemaining', () => {
  it('shows minutes and seconds, and hours from one hour', () => {
    expect(formatRemaining(760_000)).toBe('12:40');
    expect(formatRemaining(3_900_000)).toBe('1:05:00');
    expect(formatRemaining(-5)).toBe('00:00');
  });
});
