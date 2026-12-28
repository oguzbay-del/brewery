import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  openPaddleCheckout,
  transactionIdFromCheckoutUrl,
  transactionIdFromSearch,
} from './paddleCheckout';

afterEach(() => {
  vi.unstubAllGlobals();
  document.head.replaceChildren();
  delete window.Paddle;
});

describe('transactionIdFromCheckoutUrl', () => {
  it('reads the Paddle transaction id from an https payment link', () => {
    expect(transactionIdFromCheckoutUrl('https://app.example/pay?_ptxn=txn_01abc')).toBe(
      'txn_01abc',
    );
  });

  it('rejects a non-https address and a missing id', () => {
    expect(transactionIdFromCheckoutUrl('http://app.example/pay?_ptxn=txn_01abc')).toBeNull();
    expect(transactionIdFromCheckoutUrl('https://app.example/pay')).toBeNull();
  });
});

describe('transactionIdFromSearch', () => {
  it('reads _ptxn from the page search', () => {
    expect(transactionIdFromSearch('?_ptxn=txn_01abc')).toBe('txn_01abc');
    expect(transactionIdFromSearch('')).toBeNull();
  });
});

describe('openPaddleCheckout', () => {
  it('initializes sandbox Paddle.js and opens the transaction', async () => {
    const initialize = vi.fn();
    const open = vi.fn();
    const setEnvironment = vi.fn();
    window.Paddle = {
      Environment: { set: setEnvironment },
      Initialize: initialize,
      Checkout: { open },
    };

    await openPaddleCheckout('txn_01abc', { token: 'test_example', environment: 'sandbox' });

    expect(setEnvironment).toHaveBeenCalledWith('sandbox');
    expect(initialize).toHaveBeenCalledWith({ token: 'test_example' });
    expect(open).toHaveBeenCalledWith({ transactionId: 'txn_01abc' });
  });

  it('does not open checkout with an API key', async () => {
    await expect(
      openPaddleCheckout('txn_01abc', { token: 'pdl_sdbx_key', environment: 'sandbox' }),
    ).rejects.toThrow(/token/);
  });
});
