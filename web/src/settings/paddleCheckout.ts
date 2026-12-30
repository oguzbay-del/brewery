/**
 * Opens a Paddle Billing checkout. The server returns a payment link with `_ptxn`.
 * Paddle.js reads that transaction id and opens the overlay. Card data stays with Paddle.
 */

const SCRIPT_SRC = 'https://cdn.paddle.com/paddle/v2/paddle.js';
const TRANSACTION_ID = /^txn_[a-z0-9]+$/i;

export type PaddleEnvironment = 'sandbox' | 'production';

export interface PaddleCheckoutConfig {
  token: string;
  environment: PaddleEnvironment;
}

interface PaddleApi {
  Environment: { set: (environment: PaddleEnvironment) => void };
  Initialize: (options: { token: string }) => void;
  Checkout: { open: (options: { transactionId: string }) => void };
}

declare global {
  interface Window {
    Paddle?: PaddleApi;
  }
}

let loading: Promise<PaddleApi> | null = null;
let initializedToken: string | null = null;

/** Reads `_ptxn` from an https checkout address. */
export function transactionIdFromCheckoutUrl(checkoutUrl: string): string | null {
  try {
    const url = new URL(checkoutUrl);
    if (url.protocol !== 'https:') return null;
    const id = url.searchParams.get('_ptxn');
    return id && TRANSACTION_ID.test(id) ? id : null;
  } catch {
    return null;
  }
}

/** Reads `_ptxn` from the current page address. */
export function transactionIdFromSearch(search: string): string | null {
  const id = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search).get('_ptxn');
  return id && TRANSACTION_ID.test(id) ? id : null;
}

function loadScript(): Promise<PaddleApi> {
  if (window.Paddle) return Promise.resolve(window.Paddle);
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
    const script = existing ?? document.createElement('script');
    // Forget a failed load, so that the next try loads the script again.
    const fail = (message: string) => {
      loading = null;
      script.remove();
      reject(new Error(message));
    };
    const done = () => {
      if (window.Paddle) resolve(window.Paddle);
      else fail('Paddle.js did not load');
    };
    script.addEventListener('load', done);
    script.addEventListener('error', () => fail('Paddle.js failed to load'));
    if (!existing) {
      script.src = SCRIPT_SRC;
      script.async = true;
      document.head.append(script);
    } else if (window.Paddle) {
      done();
    }
  });
  return loading;
}

/**
 * Removes `_ptxn` from the page address. Paddle.js opens that transaction on its own when it
 * loads, and a reload must not open it again.
 */
export function removeTransactionFromAddress(): void {
  const url = new URL(window.location.href);
  url.searchParams.delete('_ptxn');
  window.history.replaceState(window.history.state, '', url);
}

/** Loads Paddle.js once and opens the checkout overlay for `transactionId`. */
export async function openPaddleCheckout(
  transactionId: string,
  config: PaddleCheckoutConfig,
): Promise<void> {
  if (!TRANSACTION_ID.test(transactionId)) throw new Error('Invalid Paddle transaction');
  if (!config.token.startsWith('test_') && !config.token.startsWith('live_')) {
    throw new Error('Invalid Paddle client token');
  }
  const paddle = await loadScript();
  if (initializedToken !== config.token) {
    if (config.environment === 'sandbox') paddle.Environment.set('sandbox');
    paddle.Initialize({ token: config.token });
    initializedToken = config.token;
  }
  paddle.Checkout.open({ transactionId });
}
