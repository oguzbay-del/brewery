import { afterEach, describe, expect, it, vi } from 'vitest';
import { listPaperSteps, updatePaperStep, type PaperStep } from './api';

const step: PaperStep = {
  id: 'step/1',
  batch_id: 'batch-1',
  position: 0,
  kind: 'boil',
  name: 'Boil',
  status: 'running',
  version: 4,
};

describe('paper step API', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('lists workspace-scoped batch steps', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ items: [step], next_cursor: null }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetch);

    await listPaperSteps('workspace 1', 'batch/1');

    expect(fetch).toHaveBeenCalledWith(
      '/v1/workspaces/workspace%201/batches/batch%2F1/steps',
      expect.objectContaining({ credentials: 'include' }),
    );
  });

  it('uses merge patch, If-Match and paper attribution', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ ...step, status: 'done' }), { status: 200 }),
      );
    vi.stubGlobal('fetch', fetch);

    await updatePaperStep('workspace 1', 'batch/1', step, {
      status: 'done',
      actual_end_at: '2026-12-01T11:07:00.000Z',
    });

    const [, init] = fetch.mock.calls[0]!;
    expect(init).toEqual(
      expect.objectContaining({
        method: 'PATCH',
      }),
    );
    const headers = new Headers(init.headers);
    expect(headers.get('Content-Type')).toBe('application/merge-patch+json');
    expect(headers.get('If-Match')).toBe('"4"');
    expect(headers.get('X-Request-ID')).toEqual(expect.any(String));
    expect(JSON.parse(String(init.body))).toEqual({
      status: 'done',
      actual_end_at: '2026-12-01T11:07:00.000Z',
      input_source: 'paper',
    });
  });
});
