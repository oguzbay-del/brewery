import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCheckout, createPortal } from '../api/billing';
import { billingProblem } from './billingErrors';
import { useBillingActions } from './useBillingActions';

vi.mock('../api/billing', () => ({
  createCheckout: vi.fn(),
  createPortal: vi.fn(),
}));
vi.mock('./billingErrors', () => ({ billingProblem: vi.fn() }));
const openCheckout = vi.hoisted(() => vi.fn());
vi.mock('./paddleCheckout', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./paddleCheckout')>()),
  openPaddleCheckout: openCheckout,
}));

type CheckoutResult = Awaited<ReturnType<typeof createCheckout>>;
type PortalResult = Awaited<ReturnType<typeof createPortal>>;

const assign = vi.fn();
const checkout = vi.mocked(createCheckout);
const portal = vi.mocked(createPortal);
const problem = vi.mocked(billingProblem);

const checkoutUrl = 'https://checkout.example/pay?_ptxn=txn_01abc';
const paddle = { token: 'test_example', environment: 'sandbox' as const };
const portalUrl = 'https://billing.example/portal';

function checkoutResult(): CheckoutResult {
  return { checkout_url: checkoutUrl } as unknown as CheckoutResult;
}

function portalResult(): PortalResult {
  return { portal_url: portalUrl } as unknown as PortalResult;
}

beforeEach(() => {
  // jsdom does not allow a new `location.assign`; the hook reads only this property.
  vi.stubGlobal('location', { assign });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  checkout.mockReset();
  portal.mockReset();
  problem.mockReset();
  assign.mockReset();
  openCheckout.mockReset();
  openCheckout.mockResolvedValue(undefined);
});

describe('useBillingActions', () => {
  it('sends a checkout request and opens the address', async () => {
    checkout.mockResolvedValue(checkoutResult());

    const { result } = renderHook(() => useBillingActions('ws-1', 'csrf-1', paddle));

    await act(async () => {
      await result.current.checkout('home', 2);
    });

    expect(checkout).toHaveBeenCalledWith('ws-1', 'home', 2, 'csrf-1');
    expect(openCheckout).toHaveBeenCalledWith('txn_01abc', paddle);
    expect(assign).not.toHaveBeenCalled();
    expect(result.current.pending).toBe(false);
    expect(result.current.problem).toBeNull();
    expect(result.current.denied).toBe(false);
  });

  it('sends a portal request and opens the address', async () => {
    portal.mockResolvedValue(portalResult());

    const { result } = renderHook(() => useBillingActions('ws-1', 'csrf-1'));

    await act(async () => {
      await result.current.portal();
    });

    expect(portal).toHaveBeenCalledWith('ws-1', 'csrf-1');
    expect(assign).toHaveBeenCalledWith(portalUrl);
    expect(result.current.pending).toBe(false);
  });

  it('sends one request while a call is in flight', async () => {
    let finish: (value: CheckoutResult) => void = () => undefined;
    const request = new Promise<CheckoutResult>((resolve) => {
      finish = resolve;
    });
    checkout.mockReturnValue(request);

    const { result } = renderHook(() => useBillingActions('ws-1', 'csrf-1', paddle));

    let first: Promise<void> = Promise.resolve();
    await act(async () => {
      first = result.current.checkout('home', 1);
    });
    expect(result.current.pending).toBe(true);

    await act(async () => {
      await result.current.checkout('home', 1);
    });
    expect(checkout).toHaveBeenCalledTimes(1);

    await act(async () => {
      finish(checkoutResult());
      await first;
    });

    expect(openCheckout).toHaveBeenCalledTimes(1);
    expect(openCheckout).toHaveBeenCalledWith('txn_01abc', paddle);
    expect(result.current.pending).toBe(false);
  });

  it('records a refused answer and blocks later calls', async () => {
    checkout.mockImplementation(() => Promise.reject(new Error('forbidden')));
    problem.mockReturnValue('forbidden');

    const { result } = renderHook(() => useBillingActions('ws-1', 'csrf-1'));

    await act(async () => {
      await result.current.checkout('home', 1);
    });

    expect(result.current.denied).toBe(true);
    expect(result.current.problem).toBe('forbidden');

    await act(async () => {
      await result.current.checkout('home', 1);
    });

    expect(checkout).toHaveBeenCalledTimes(1);
    expect(assign).not.toHaveBeenCalled();
  });

  it('records an unknown problem for another error', async () => {
    checkout.mockImplementation(() => Promise.reject(new Error('network')));

    const { result } = renderHook(() => useBillingActions('ws-1', 'csrf-1'));

    await act(async () => {
      await result.current.checkout('home', 1);
    });

    expect(result.current.problem).toBe('unknown');
    expect(result.current.denied).toBe(false);
  });

  it('opens the payment link as an address when the Paddle.js token is missing', async () => {
    checkout.mockResolvedValue(checkoutResult());

    const { result } = renderHook(() => useBillingActions('ws-1', 'csrf-1'));

    await act(async () => {
      await result.current.checkout('home', 1);
    });

    expect(openCheckout).not.toHaveBeenCalled();
    expect(assign).toHaveBeenCalledWith(checkoutUrl);
    expect(result.current.problem).toBeNull();
  });

  it('does not open an address that is not https', async () => {
    checkout.mockResolvedValue({
      checkout_url: 'http://checkout.example/pay',
    } as unknown as CheckoutResult);

    const { result } = renderHook(() => useBillingActions('ws-1', 'csrf-1'));

    await act(async () => {
      await result.current.checkout('home', 1);
    });

    expect(assign).not.toHaveBeenCalled();
    expect(result.current.problem).toBe('unknown');
  });

  it('does nothing without a csrf token', async () => {
    const { result } = renderHook(() => useBillingActions('ws-1', ''));

    await act(async () => {
      await result.current.checkout('home', 1);
    });

    expect(checkout).not.toHaveBeenCalled();
    expect(result.current.pending).toBe(false);
  });
});
