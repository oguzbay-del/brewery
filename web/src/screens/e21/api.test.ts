import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn(), newUuid: () => 'key-1' }));

import { apiFetch } from '../../api/client';
import {
  createQualitySpec,
  decideRelease,
  deleteQualitySpec,
  getBatchQuality,
  listQualitySpecs,
  updateQualitySpec,
  type QualitySpec,
} from './api';

const apiFetchMock = vi.mocked(apiFetch);

describe('e21 api', () => {
  afterEach(() => {
    apiFetchMock.mockReset();
  });

  it('getBatchQuality requests the quality of the batch', async () => {
    await getBatchQuality('ws1', 'b 1');
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws1/batches/b%201/quality');
  });

  it('decideRelease posts the decision with an idempotency key', async () => {
    await decideRelease('ws1', 'b1', 'held');
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws1/batches/b1/quality/release', {
      method: 'POST',
      body: { decision: 'held' },
      idempotencyKey: 'key-1',
    });
  });

  it('reads and writes the target ranges of the recipe', async () => {
    const path = '/v1/workspaces/ws1/recipes/r1/quality-specs';
    const spec = { id: 's1', recipe_id: 'r1', version: 4 } as QualitySpec;
    apiFetchMock.mockResolvedValueOnce({ items: [spec], next_cursor: null });
    expect(await listQualitySpecs('ws1', 'r1')).toEqual([spec]);
    expect(apiFetchMock).toHaveBeenLastCalledWith(path);
    const body = { parameter: 'ph', max: 4.6 };
    await createQualitySpec('ws1', 'r1', body);
    expect(apiFetchMock).toHaveBeenLastCalledWith(path, {
      method: 'POST',
      body,
      idempotencyKey: 'key-1',
    });
    await updateQualitySpec('ws1', spec, { max: 4.5 });
    expect(apiFetchMock).toHaveBeenLastCalledWith(`${path}/s1`, {
      method: 'PATCH',
      body: { max: 4.5 },
      contentType: 'application/merge-patch+json',
      ifMatch: '"4"',
    });
    await deleteQualitySpec('ws1', spec);
    expect(apiFetchMock).toHaveBeenLastCalledWith(`${path}/s1`, {
      method: 'DELETE',
      ifMatch: '"4"',
    });
  });
});
