import { useRef, useState } from 'react';
import { createCheckout, createPortal, type BillingPlan } from '../api/billing';
import { billingProblem, type BillingProblem } from './billingErrors';
import {
  openPaddleCheckout,
  transactionIdFromCheckoutUrl,
  type PaddleCheckoutConfig,
} from './paddleCheckout';

export function useBillingActions(
  workspaceId: string,
  csrfToken: string,
  paddle: PaddleCheckoutConfig | null = null,
) {
  const [denied, setDenied] = useState(false);
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<BillingProblem | 'unknown' | null>(null);
  const busy = useRef(false);

  async function run(action: () => Promise<string>): Promise<void> {
    if (busy.current || denied || !csrfToken) return;
    busy.current = true;
    setPending(true);
    setProblem(null);
    try {
      const href = await action();
      const url = new URL(href);
      if (url.protocol !== 'https:') throw new Error('Invalid billing URL');
      const transactionId = transactionIdFromCheckoutUrl(href);
      // Without a client token the payment link of the server still works as a normal address.
      if (transactionId && paddle) {
        await openPaddleCheckout(transactionId, paddle);
        return;
      }
      window.location.assign(url.href);
    } catch (error: unknown) {
      const kind = billingProblem(error);
      if (kind === 'forbidden') setDenied(true);
      setProblem(kind ?? 'unknown');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return {
    denied,
    pending,
    problem,
    checkout: (plan: BillingPlan, seats: number) =>
      run(async () => (await createCheckout(workspaceId, plan, seats, csrfToken)).checkout_url),
    portal: () => run(async () => (await createPortal(workspaceId, csrfToken)).portal_url),
  };
}
