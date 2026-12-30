import { useEffect, useRef, useState } from 'react';
import { fetchBilling } from '../api/billing';
import { useTranslate } from '../i18n/useText';
import { useWorkspace } from '../workspace/useWorkspace';
import {
  openPaddleCheckout,
  removeTransactionFromAddress,
  transactionIdFromSearch,
  type PaddleEnvironment,
} from './paddleCheckout';

/**
 * Opens Paddle Checkout when the payment link lands with `_ptxn`.
 * The default payment link of the Paddle account must be this web origin.
 */
export function PaddleCheckoutHost() {
  const workspace = useWorkspace();
  const translate = useTranslate();
  const [failed, setFailed] = useState(false);
  // Read once: the address loses `_ptxn` before the overlay opens.
  const [transactionId] = useState(() =>
    transactionIdFromSearch(typeof window === 'undefined' ? '' : window.location.search),
  );
  const opened = useRef(false);
  const workspaceId = workspace.status === 'ready' ? workspace.workspaceId : '';
  // A link must not open a payment window for a member who cannot manage the subscription.
  const mayPay =
    workspace.status === 'ready' && workspace.permissions?.includes('billing.manage') === true;

  useEffect(() => {
    if (!transactionId || !mayPay || !workspaceId || opened.current) return;
    const controller = new AbortController();
    void fetchBilling(workspaceId, controller.signal).then(
      async (view) => {
        if (controller.signal.aborted || opened.current) return;
        opened.current = true;
        removeTransactionFromAddress();
        const token = view.paddle_client_token;
        const environment = view.paddle_environment;
        if (!token || (environment !== 'sandbox' && environment !== 'production')) {
          setFailed(true);
          return;
        }
        try {
          await openPaddleCheckout(transactionId, {
            token,
            environment: environment as PaddleEnvironment,
          });
        } catch {
          setFailed(true);
        }
      },
      () => {
        if (!controller.signal.aborted) setFailed(true);
      },
    );
    return () => controller.abort();
  }, [transactionId, mayPay, workspaceId]);

  if (!transactionId || !failed) return null;
  return <p role="alert">{translate('ui.subscription.checkout_failed')}</p>;
}
