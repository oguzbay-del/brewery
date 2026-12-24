import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch } from '../../api/client';
import { ApiError } from '../../api/errors';
import { createView, deleteView, listViews, updateView, type DashboardView } from './api';

vi.mock('../../api/client', () => ({ apiFetch: vi.fn() }));

const mockFetch = vi.mocked(apiFetch);

type NewViewBody = Parameters<typeof createView>[1];
type ViewPatchBody = Parameters<typeof updateView>[2];

/** This module only sends the view; the other fields are opaque to it. */
function viewOf(id: string, version: number): DashboardView {
  return { id, version } as unknown as DashboardView;
}

function newViewBody(): NewViewBody {
  return { name: 'Brew day' } as unknown as NewViewBody;
}

function viewPatchBody(): ViewPatchBody {
  return { name: 'Brew day' } as unknown as ViewPatchBody;
}

describe('dashboard views api', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('lists the views of a workspace', async () => {
    const controller = new AbortController();
    const view = viewOf('view-1', 3);
    mockFetch.mockResolvedValue({ views: [view] });

    await expect(listViews('ws 1', controller.signal)).resolves.toEqual([view]);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith('/v1/workspaces/ws%201/dashboard-views', {
      signal: controller.signal,
    });
  });

  it('creates a view with the idempotency key', async () => {
    const body = newViewBody();
    const created = viewOf('view-9', 1);
    mockFetch.mockResolvedValue(created);

    await expect(createView('ws-1', body, 'idem-1')).resolves.toBe(created);

    expect(mockFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/dashboard-views', {
      method: 'POST',
      body,
      idempotencyKey: 'idem-1',
    });
  });

  it('patches a view with a merge patch and the version tag', async () => {
    const view = viewOf('view/1', 3);
    const body = viewPatchBody();
    const updated = viewOf('view/1', 4);
    mockFetch.mockResolvedValue(updated);

    await expect(updateView('ws-1', view, body)).resolves.toBe(updated);

    expect(mockFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/dashboard-views/view%2F1', {
      method: 'PATCH',
      contentType: 'application/merge-patch+json',
      ifMatch: '"3"',
      body,
    });
  });

  it('deletes a view with the version tag', async () => {
    const view = viewOf('view 2', 5);
    mockFetch.mockResolvedValue(undefined);

    await expect(deleteView('ws-1', view)).resolves.toBeUndefined();

    expect(mockFetch).toHaveBeenCalledWith('/v1/workspaces/ws-1/dashboard-views/view%202', {
      method: 'DELETE',
      ifMatch: '"5"',
    });
  });

  it('passes a refused answer to the caller', async () => {
    const error = new ApiError(412, null, 'req-1');
    mockFetch.mockRejectedValue(error);

    await expect(updateView('ws-1', viewOf('view-1', 1), viewPatchBody())).rejects.toBe(error);
  });
});
