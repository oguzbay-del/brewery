import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { ApiError } from '../api/errors';
import { translate } from '../i18n/catalog';
import type { BatchPage, BatchSummaryData } from './api';

vi.mock('../shell/useShellLayout', () => ({ useShellLayout: () => 'medium' }));

const api = vi.hoisted(() => ({
  listBatches: vi.fn(),
  getBatchSummary: vi.fn(),
  updateTastingNote: vi.fn(),
  TASTING_NOTE_MAX: 4000,
}));

const brewDayApi = vi.hoisted(() => ({
  listBrewDaySteps: vi.fn(),
  getBrewDayPackage: vi.fn(),
  updateBrewDayStep: vi.fn(),
}));

vi.mock('./api', () => api);
vi.mock('./brew-day/api', () => brewDayApi);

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
    if (url.includes('/v1/me/session')) return session.then((response) => response.clone());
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
  brewDayApi.listBrewDaySteps.mockReset();
  brewDayApi.getBrewDayPackage.mockReset();
  brewDayApi.updateBrewDayStep.mockReset();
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
    // The module request is sent and does not answer, so module access stays loading.
    await waitFor(() =>
      expect(fetch.mock.calls.some(([url]) => url.includes('/v1/meta'))).toBe(true),
    );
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

  it('starts and finishes a brew-day step from the selected batch and refreshes its summary', async () => {
    window.location.hash = '#/';
    stubFetch(
      Promise.resolve(json({ workspaces: [{ id: workspaceId, permissions: ['batch.record'] }] })),
    );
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
    api.getBatchSummary
      .mockResolvedValueOnce({ steps: { done: 0, total: 1, items: [] } })
      .mockResolvedValueOnce({ steps: { done: 1, total: 1, items: [] } });
    const step = {
      id: 'step-1',
      name: 'Mash',
      position: 1,
      status: 'pending',
      version: 1,
      actual_start_at: null,
      actual_end_at: null,
    };
    brewDayApi.listBrewDaySteps.mockResolvedValue({ items: [step], next_cursor: null });
    brewDayApi.getBrewDayPackage.mockResolvedValue({
      content_version: 1,
      created_at: '2026-12-01T00:00:00Z',
    });
    brewDayApi.updateBrewDayStep.mockImplementation(
      async (_workspaceId, _batchId, currentStep, patch) => ({
        ...currentStep,
        status: patch.status,
        actual_start_at: patch.status === 'running' ? '2026-12-01T00:01:00Z' : step.actual_start_at,
        actual_end_at: patch.status === 'done' ? '2026-12-01T00:02:00Z' : step.actual_end_at,
      }),
    );

    render(<App />);
    fireEvent.click(await screen.findByRole('link', { name: 'Batches' }));
    fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
    expect(await screen.findByText('0 / 1')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open brew day' }));
    expect(await screen.findByRole('heading', { name: 'Brew day', level: 1 })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);

    fireEvent.click(await screen.findByRole('button', { name: 'Start step' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Finish step' }));
    expect(brewDayApi.updateBrewDayStep).toHaveBeenNthCalledWith(1, workspaceId, 'batch-1', step, {
      status: 'running',
      input_source: 'manual',
    });
    expect(brewDayApi.updateBrewDayStep).toHaveBeenNthCalledWith(
      2,
      workspaceId,
      'batch-1',
      expect.objectContaining({ status: 'running' }),
      { status: 'done', input_source: 'manual' },
    );

    const back = screen.getByRole('button', { name: 'Back to summary' });
    await waitFor(() => expect(back).toBeEnabled());
    fireEvent.click(back);
    expect(await screen.findByText('1 / 1')).toBeInTheDocument();
    expect(api.getBatchSummary).toHaveBeenCalledTimes(2);
  });

  it('waits for a pending brew-day write before reloading the summary', async () => {
    window.location.hash = '#/';
    stubFetch(
      Promise.resolve(json({ workspaces: [{ id: workspaceId, permissions: ['batch.record'] }] })),
    );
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
    api.getBatchSummary
      .mockResolvedValueOnce({ steps: { done: 0, total: 1, items: [] } })
      .mockResolvedValueOnce({ steps: { done: 1, total: 1, items: [] } });
    const step = {
      id: 'step-1',
      name: 'Mash',
      position: 1,
      status: 'pending',
      version: 1,
      actual_start_at: null,
      actual_end_at: null,
    };
    brewDayApi.listBrewDaySteps.mockResolvedValue({ items: [step], next_cursor: null });
    brewDayApi.getBrewDayPackage.mockResolvedValue({
      content_version: 1,
      created_at: '2026-12-01T00:00:00Z',
    });
    let finishWrite!: (value: unknown) => void;
    brewDayApi.updateBrewDayStep.mockReturnValue(
      new Promise((resolve) => {
        finishWrite = resolve;
      }),
    );

    render(<App />);
    fireEvent.click(await screen.findByRole('link', { name: 'Batches' }));
    fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
    await screen.findByText('0 / 1');
    fireEvent.click(screen.getByRole('button', { name: 'Open brew day' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Start step' }));

    const back = screen.getByRole('button', { name: 'Back to summary' });
    expect(back).toBeDisabled();
    fireEvent.click(back);
    expect(api.getBatchSummary).toHaveBeenCalledTimes(1);

    await act(async () => {
      finishWrite({ ...step, status: 'running' });
    });
    await waitFor(() => expect(back).toBeEnabled());
    fireEvent.click(back);
    expect(await screen.findByText('1 / 1')).toBeInTheDocument();
    expect(api.getBatchSummary).toHaveBeenCalledTimes(2);
  });

  it('does not expose brew-day writes for a read-only workspace module', async () => {
    window.location.hash = '#/';
    stubFetch(
      Promise.resolve(json({ workspaces: [{ id: workspaceId, permissions: ['batch.record'] }] })),
      true,
      true,
    );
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
      steps: { done: 0, total: 1, items: [] },
    } satisfies BatchSummaryData);
    brewDayApi.listBrewDaySteps.mockResolvedValue({
      items: [
        {
          id: 'step-1',
          name: 'Mash',
          position: 1,
          status: 'pending',
          version: 1,
        },
      ],
      next_cursor: null,
    });
    brewDayApi.getBrewDayPackage.mockResolvedValue({
      content_version: 1,
      created_at: '2026-12-01T00:00:00Z',
    });

    render(<App />);
    fireEvent.click(await screen.findByRole('link', { name: /Batches.*Read only/ }));
    fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
    await screen.findByText('0 / 1');
    fireEvent.click(screen.getByRole('button', { name: 'Open brew day' }));

    expect(await screen.findByText('Recording is unavailable for this batch.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start step' })).not.toBeInTheDocument();
    expect(brewDayApi.updateBrewDayStep).not.toHaveBeenCalled();
  });

  it('fails closed after the server denies a brew-day write', async () => {
    window.location.hash = '#/';
    stubFetch(
      Promise.resolve(json({ workspaces: [{ id: workspaceId, permissions: ['batch.record'] }] })),
    );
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
    api.getBatchSummary.mockResolvedValue({ steps: { done: 0, total: 1, items: [] } });
    brewDayApi.listBrewDaySteps.mockResolvedValue({
      items: [
        {
          id: 'step-1',
          name: 'Mash',
          position: 1,
          status: 'pending',
          version: 1,
        },
      ],
      next_cursor: null,
    });
    brewDayApi.getBrewDayPackage.mockResolvedValue({
      content_version: 1,
      created_at: '2026-12-01T00:00:00Z',
    });
    brewDayApi.updateBrewDayStep.mockRejectedValue(new ApiError(403, null));

    render(<App />);
    fireEvent.click(await screen.findByRole('link', { name: 'Batches' }));
    fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
    await screen.findByText('0 / 1');
    fireEvent.click(screen.getByRole('button', { name: 'Open brew day' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Start step' }));

    expect(await screen.findByText('Recording is unavailable for this batch.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start step' })).not.toBeInTheDocument();
    expect(brewDayApi.updateBrewDayStep).toHaveBeenCalledTimes(1);
  });

  it('does not expose brew-day writes without the batch record permission', async () => {
    window.location.hash = '#/';
    stubFetch(
      Promise.resolve(json({ workspaces: [{ id: workspaceId, permissions: ['recipe.view'] }] })),
    );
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
      steps: { done: 0, total: 1, items: [] },
    } satisfies BatchSummaryData);
    brewDayApi.listBrewDaySteps.mockResolvedValue({
      items: [
        {
          id: 'step-1',
          name: 'Mash',
          position: 1,
          status: 'pending',
          version: 1,
        },
      ],
      next_cursor: null,
    });
    brewDayApi.getBrewDayPackage.mockResolvedValue({
      content_version: 1,
      created_at: '2026-12-01T00:00:00Z',
    });

    render(<App />);
    fireEvent.click(await screen.findByRole('link', { name: 'Batches' }));
    fireEvent.click(await screen.findByRole('button', { name: /House IPA/ }));
    await screen.findByText('0 / 1');
    fireEvent.click(screen.getByRole('button', { name: 'Open brew day' }));

    expect(await screen.findByText('Recording is unavailable for this batch.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start step' })).not.toBeInTheDocument();
    expect(brewDayApi.updateBrewDayStep).not.toHaveBeenCalled();
  });
});
