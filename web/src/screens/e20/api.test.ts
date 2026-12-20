import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../api/client');

import { apiFetch } from '../../api/client';
import { approveVersion, listReviewQueue, rejectVersion, releaseVersion } from './api';
import type { ReviewQueueItem } from './api';

const apiFetchMock = vi.mocked(apiFetch);

const item: ReviewQueueItem = {
  version_id: 'v 1',
  recipe_id: 'r1',
  recipe_name: 'Pale Ale',
  number: 3,
  review_state: 'in_review',
  requested_by: null,
  requested_at: '2026-12-01T09:00:00Z',
  version: 4,
};

describe('e20 api', () => {
  afterEach(() => {
    apiFetchMock.mockReset();
  });

  it('listReviewQueue requests the approval box', async () => {
    await listReviewQueue('ws1');
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws1/recipe-reviews');
  });

  it('approveVersion posts approve with the row version as If-Match', async () => {
    await approveVersion('ws1', item);
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws1/recipe-versions/v%201/approve', {
      method: 'POST',
      body: {},
      ifMatch: '"4"',
    });
  });

  it('releaseVersion posts release', async () => {
    await releaseVersion('ws1', item);
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws1/recipe-versions/v%201/release', {
      method: 'POST',
      body: {},
      ifMatch: '"4"',
    });
  });

  it('rejectVersion posts the reason', async () => {
    await rejectVersion('ws1', item, 'Too bitter');
    expect(apiFetchMock).toHaveBeenCalledWith('/v1/workspaces/ws1/recipe-versions/v%201/reject', {
      method: 'POST',
      body: { reason: 'Too bitter' },
      ifMatch: '"4"',
    });
  });
});
