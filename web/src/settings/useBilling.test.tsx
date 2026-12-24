import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchBilling, type BillingView } from '../api/billing';
import { useBilling } from './useBilling';

vi.mock('../api/billing', () => ({ fetchBilling: vi.fn() }));

const billing = vi.mocked(fetchBilling);
const view = { plan: 'home' } as unknown as BillingView;

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

afterEach(() => {
  cleanup();
  billing.mockReset();
});

describe('useBilling', () => {
  it('returns the billing view after the request resolves', async () => {
    billing.mockResolvedValue(view);

    const { result } = renderHook(() => useBilling('ws-1'));

    expect(result.current).toEqual({ status: 'loading' });

    await waitFor(() => expect(result.current).toEqual({ status: 'ready', data: view }));
    expect(billing).toHaveBeenCalledWith('ws-1', expect.anything());
  });

  it('returns the error state when the request fails', async () => {
    billing.mockImplementation(() => Promise.reject(new Error('failed')));

    const { result } = renderHook(() => useBilling('ws-1'));

    await waitFor(() => expect(result.current).toEqual({ status: 'error' }));
  });

  it('waits for the new workspace and ignores the old answer', async () => {
    const first = deferred<BillingView>();
    const second = deferred<BillingView>();
    billing.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);

    const { result, rerender } = renderHook(({ id }: { id: string }) => useBilling(id), {
      initialProps: { id: 'ws-1' },
    });

    expect(result.current).toEqual({ status: 'loading' });

    rerender({ id: 'ws-2' });
    expect(result.current).toEqual({ status: 'loading' });

    await act(async () => {
      first.resolve(view);
      await first.promise;
    });
    expect(result.current).toEqual({ status: 'loading' });

    await act(async () => {
      second.resolve(view);
      await second.promise;
    });
    expect(result.current).toEqual({ status: 'ready', data: view });
  });

  it('aborts the request when it leaves the screen', () => {
    let signal: AbortSignal | undefined;
    billing.mockImplementation((workspaceId, requestSignal) => {
      expect(workspaceId).toBe('ws-1');
      signal = requestSignal;
      return new Promise<BillingView>(() => undefined);
    });

    const { unmount } = renderHook(() => useBilling('ws-1'));

    expect(signal?.aborted).toBe(false);

    unmount();

    expect(signal?.aborted).toBe(true);
  });
});
