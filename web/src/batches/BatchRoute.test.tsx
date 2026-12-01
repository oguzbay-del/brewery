import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { translate } from '../i18n/catalog';
import type { BatchPage, BatchSummaryData } from './api';

const api = vi.hoisted(() => ({
  listBatches: vi.fn(),
  getBatchSummary: vi.fn(),
}));

vi.mock('./api', () => api);

const workspaceId = '12345678-1234-4234-8234-123456789abc';
const text = (key: string, params = {}) => translate(key, 'en', params);

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function stubFetch(session: Promise<Response>, enabled = true, readOnly = false) {
  const fetch = vi.fn((url: string) => {
    if (url.includes('/v1/me/session')) return session;
    if (url.includes('/v1/meta')) {
      return Promise.resolve(json({ modules: [{ id: 'core', enabled, read_only: readOnly }] }));
    }
    return Promise.resolve(json({}, 404));
  });
  vi.stubGlobal('fetch', fetch);
  return fetch;
}

beforeEach(() => {
  localStorage.setItem('demleme.locale', 'en');
  sessionStorage.clear();
  window.location.hash = '#/batches';
  api.listBatches.mockReset();
  api.getBatchSummary.mockReset();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

describe('batch route', () => {
  it('does not request batches while the workspace is loading', () => {
    stubFetch(new Promise(() => {}));
    render(<App />);
    expect(screen.getByRole('status')).toHaveTextContent(text('ui.modules.loading'));
    expect(screen.getAllByRole('heading', { name: 'Batches', level: 1 })).toHaveLength(1);
    expect(api.listBatches).not.toHaveBeenCalled();
  });

  it('shows the empty workspace state without a batch request', async () => {
    stubFetch(Promise.resolve(json({ workspaces: [] })));
    render(<App />);
    expect(await screen.findByText(text('ui.modules.empty'))).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: 'Batches', level: 1 })).toHaveLength(1);
    expect(api.listBatches).not.toHaveBeenCalled();
  });

  it('shows a workspace error without a batch request', async () => {
    stubFetch(Promise.resolve(json({}, 500)));
    render(<App />);
    expect(await screen.findByRole('alert')).toHaveTextContent(
      text('ui.connected_apps.error_title'),
    );
    expect(screen.getAllByRole('heading', { name: 'Batches', level: 1 })).toHaveLength(1);
    expect(api.listBatches).not.toHaveBeenCalled();
  });

  it('keeps the page heading while module access is loading', async () => {
    const fetch = vi.fn((url: string) => {
      if (url.includes('/v1/me/session')) {
        return Promise.resolve(json({ workspaces: [{ id: workspaceId }] }));
      }
      return new Promise<Response>(() => {});
    });
    vi.stubGlobal('fetch', fetch);
    render(<App />);
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    expect(screen.getAllByRole('heading', { name: 'Batches', level: 1 })).toHaveLength(1);
    expect(api.listBatches).not.toHaveBeenCalled();
  });

  it('blocks the direct route when the core module is off', async () => {
    stubFetch(Promise.resolve(json({ workspaces: [{ id: workspaceId }] })), false);
    render(<App />);
    expect(
      await screen.findByRole('heading', {
        name: text('ui.modules.upgrade_title', { module: 'Core' }),
      }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { name: 'Batches', level: 1 })).toHaveLength(1);
    expect(api.listBatches).not.toHaveBeenCalled();
    expect(api.getBatchSummary).not.toHaveBeenCalled();
  });

  it.each([false, true])(
    'navigates to batches and opens the summary with read-only=%s',
    async (readOnly) => {
      window.location.hash = '#/';
      stubFetch(Promise.resolve(json({ workspaces: [{ id: workspaceId }] })), true, readOnly);
      api.listBatches.mockResolvedValue({
        items: [
          {
            id: 'batch-1',
            name: 'House IPA',
            code: 'B-0001',
            stage: 'brewing',
            created_at: '2026-12-01T00:00:00Z',
            updated_at: '2026-12-01T00:00:00Z',
            recipe_id: 'recipe-1',
            recipe_version_id: 'recipe-version-1',
            recipe_version_number: 1,
            version: 1,
          },
        ],
        next_cursor: null,
      } satisfies BatchPage);
      api.getBatchSummary.mockResolvedValue({
        plan: { volume_l: 20 },
        actual: { volume_l: 19.5 },
        steps: { done: 3, total: 7, items: [] },
      } satisfies BatchSummaryData);
      render(<App />);
      const link = await screen.findByRole('link', {
        name: readOnly ? /Batches.*Read only/ : 'Batches',
      });
      fireEvent.click(link);
      const batch = await screen.findByRole('button', { name: /House IPA/ });
      expect(link).toHaveAttribute('aria-current', 'page');
      expect(screen.getAllByRole('heading', { name: 'Batches', level: 1 })).toHaveLength(1);
      expect(api.listBatches).toHaveBeenCalledWith(
        workspaceId,
        { stage: undefined, q: undefined },
        expect.any(AbortSignal),
      );
      if (readOnly) {
        expect(
          screen.getByText(text('ui.modules.read_only_banner', { module: 'Core' })),
        ).toBeInTheDocument();
      }
      fireEvent.click(batch);
      expect(await screen.findByText('3 / 7')).toBeInTheDocument();
      expect(api.getBatchSummary).toHaveBeenCalledWith(
        workspaceId,
        'batch-1',
        expect.any(AbortSignal),
      );
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      expect(screen.queryByRole('heading', { name: 'Summary' })).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole('link', { name: 'Home' }));
      await waitFor(() =>
        expect(screen.queryByTestId('batch-list-screen')).not.toBeInTheDocument(),
      );
    },
  );
});
