import { useEffect, useState } from 'react';
import { fetchBilling } from '../api/billing';
import { useTranslate } from '../i18n/useText';
import { useWorkspace } from '../workspace/useWorkspace';
import {
  openPaddleCheckout,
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
  const transactionId = transactionIdFromSearch(
    typeof window === 'undefined' ? '' : window.location.search,
  );

  useEffect(() => {
    if (!transactionId || workspace.status !== 'ready' || !workspace.workspaceId) return;
    const controller = new AbortController();
    void fetchBilling(workspace.workspaceId, controller.signal).then(
      async (view) => {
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
      () => setFailed(true),
    );
    return () => controller.abort();
  }, [transactionId, workspace.status, workspace.workspaceId]);

  if (!transactionId || !failed) return null;
  return <p role="alert">{translate('ui.subscription.checkout_failed')}</p>;
}
