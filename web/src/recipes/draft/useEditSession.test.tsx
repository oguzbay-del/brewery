import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { HEARTBEAT_MS, useEditSession } from './useEditSession';

const api = vi.hoisted(() => ({
  startEditSession: vi.fn(),
  extendEditSession: vi.fn(),
  releaseEditSession: vi.fn(),
}));
vi.mock('./editSessionApi', () => api);

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe('useEditSession', () => {
  it('takes the lock, sends a heartbeat and releases the lock on leave', async () => {
    vi.useFakeTimers();
    api.startEditSession.mockResolvedValue({});
    api.extendEditSession.mockResolvedValue({});
    api.releaseEditSession.mockResolvedValue(undefined);
    const hook = renderHook(() => useEditSession('ws', 'r1', true));
    await act(() => vi.advanceTimersByTimeAsync(HEARTBEAT_MS));
    expect(api.startEditSession).toHaveBeenCalledWith('ws', 'r1', false);
    expect(api.extendEditSession).toHaveBeenCalledWith('ws', 'r1');
    hook.unmount();
    expect(api.releaseEditSession).toHaveBeenCalledWith('ws', 'r1');
  });

  it('reports a held lock and takes it over', async () => {
    api.startEditSession.mockRejectedValueOnce(new ApiError(409, null)).mockResolvedValue({});
    api.releaseEditSession.mockResolvedValue(undefined);
    const hook = renderHook(() => useEditSession('ws', 'r1', true));
    await waitFor(() => expect(hook.result.current.state).toBe('held'));
    act(() => hook.result.current.takeOver());
    await waitFor(() => expect(api.startEditSession).toHaveBeenLastCalledWith('ws', 'r1', true));
    expect(hook.result.current.state).toBe('open');
  });

  it('takes no lock without edit access', () => {
    renderHook(() => useEditSession('ws', 'r1', false));
    expect(api.startEditSession).not.toHaveBeenCalled();
  });
});
