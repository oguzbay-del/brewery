import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrewDayStep } from './api';

const { apiFetch } = vi.hoisted(() => ({ apiFetch: vi.fn() }));

vi.mock('../../api/client', () => ({ apiFetch: (...args: unknown[]) => apiFetch(...args) }));

import { getBrewDayPackage, listBrewDaySteps, updateBrewDayStep } from './api';

const step = {
  id: 'step/id',
  batch_id: 'batch-id',
  position: 0,
  kind: 'prepare',
  name: 'Prepare',
  status: 'pending',
  version: 3,
} as BrewDayStep;

describe('brew-day API', () => {
  beforeEach(() => {
    apiFetch.mockReset();
  });

  it('loads ordered steps from the batch steps endpoint', async () => {
    apiFetch.mockResolvedValue({ items: [step], next_cursor: null });

    await listBrewDaySteps('workspace id', 'batch/id');

    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace%20id/batches/batch%2Fid/steps',
      { signal: undefined },
    );
  });

  it('loads package metadata from the brew-day package endpoint', async () => {
    apiFetch.mockResolvedValue({ content_version: 2 });

    await getBrewDayPackage('workspace-id', 'batch-id');

    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace-id/batches/batch-id/brew-day-package',
      { signal: undefined },
    );
  });

  it('sends only allowed patch fields with the merge-patch content type and version', async () => {
    const updatedStep = { ...step, status: 'running' };
    apiFetch.mockResolvedValue(updatedStep);

    await expect(
      updateBrewDayStep('workspace-id', 'batch-id', step, {
        status: 'running',
        input_source: 'manual',
      }),
    ).resolves.toBe(updatedStep);

    expect(apiFetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace-id/batches/batch-id/steps/step%2Fid',
      {
        method: 'PATCH',
        body: { status: 'running', input_source: 'manual' },
        contentType: 'application/merge-patch+json',
        ifMatch: '"3"',
      },
    );
  });
});
