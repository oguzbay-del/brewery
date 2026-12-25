import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchWorkspaceModules } from '../api/modules';
import type { WorkspaceModule } from '../api/modules';
import { useModules } from './useModules';

vi.mock('../api/modules', () => ({
  fetchWorkspaceModules: vi.fn(),
}));

const fetchModules = vi.mocked(fetchWorkspaceModules);

const workspaceId = '0192f1c0-7a3b-7000-8000-00000000000c';

function makeModule(id: string, overrides: Partial<WorkspaceModule> = {}): WorkspaceModule {
  return { id, enabled: true, read_only: false, ...overrides };
}

beforeEach(() => {
  fetchModules.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('useModules', () => {
  it('stays idle and does not call the API when the workspace id is null', () => {
    const { result } = renderHook(() => useModules(null));

    expect(result.current).toEqual({ status: 'idle' });
    expect(fetchModules).not.toHaveBeenCalled();
  });

  it('shows the loading state while the request runs', () => {
    fetchModules.mockReturnValue(new Promise<never>(() => {}));

    const { result } = renderHook(() => useModules(workspaceId));

    expect(result.current).toEqual({ status: 'loading' });
    expect(fetchModules).toHaveBeenCalledTimes(1);
    expect(fetchModules).toHaveBeenCalledWith(workspaceId, expect.any(AbortSignal));
  });

  it('holds the modules in the ready state', async () => {
    const modules = [makeModule('core'), makeModule('brewery', { read_only: true })];
    fetchModules.mockResolvedValue({ modules });

    const { result } = renderHook(() => useModules(workspaceId));

    expect(result.current).toEqual({ status: 'loading' });
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', modules }));
  });

  it('loads again when the mode changes and keeps the old modules until then', async () => {
    const before = [makeModule('team')];
    const after = [makeModule('team', { enabled: false })];
    fetchModules.mockResolvedValueOnce({ modules: before });
    const { result, rerender } = renderHook(({ mode }) => useModules(workspaceId, mode), {
      initialProps: { mode: 'business' },
    });
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', modules: before }));

    fetchModules.mockResolvedValueOnce({ modules: after });
    rerender({ mode: 'home' });
    expect(result.current).toEqual({ status: 'ready', modules: before });
    await waitFor(() => expect(result.current).toEqual({ status: 'ready', modules: after }));
    expect(fetchModules).toHaveBeenCalledTimes(2);
  });

  it('gives the error state when the request rejects', async () => {
    const error = new Error('request failed');
    fetchModules.mockRejectedValue(error);

    const { result } = renderHook(() => useModules(workspaceId));

    expect(result.current).toEqual({ status: 'loading' });
    await waitFor(() => expect(result.current).toEqual({ status: 'error', error }));
  });

  it('aborts the request when the hook unmounts', () => {
    fetchModules.mockReturnValue(new Promise<never>(() => {}));

    const { unmount } = renderHook(() => useModules(workspaceId));
    const signal = fetchModules.mock.calls[0]?.[1];

    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal?.aborted).toBe(false);

    unmount();

    expect(signal?.aborted).toBe(true);
  });
});
