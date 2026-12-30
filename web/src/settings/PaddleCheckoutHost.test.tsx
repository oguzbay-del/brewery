import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchBilling, type BillingView } from '../api/billing';
import { useWorkspace } from '../workspace/useWorkspace';
import { openPaddleCheckout } from './paddleCheckout';
import { PaddleCheckoutHost } from './PaddleCheckoutHost';

vi.mock('../api/billing', () => ({ fetchBilling: vi.fn() }));
vi.mock('../workspace/useWorkspace', () => ({ useWorkspace: vi.fn() }));
vi.mock('../i18n/useText', () => ({ useTranslate: () => (key: string) => key }));
vi.mock('./paddleCheckout', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./paddleCheckout')>()),
  openPaddleCheckout: vi.fn(),
}));

const billing = vi.mocked(fetchBilling);
const open = vi.mocked(openPaddleCheckout);

function member(permissions: string[]) {
  vi.mocked(useWorkspace).mockReturnValue({
    status: 'ready',
    workspaceId: 'ws-1',
    permissions,
  } as unknown as ReturnType<typeof useWorkspace>);
}

beforeEach(() => {
  window.history.replaceState(null, '', '/?_ptxn=txn_01abc#/settings');
  billing.mockResolvedValue({
    paddle_client_token: 'test_example',
    paddle_environment: 'sandbox',
  } as unknown as BillingView);
  open.mockResolvedValue();
});

afterEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, '', '/');
});

describe('PaddleCheckoutHost', () => {
  it('opens the transaction once and removes it from the address', async () => {
    member(['billing.manage']);
    const view = render(<PaddleCheckoutHost />);
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
    view.rerender(<PaddleCheckoutHost />);
    expect(open).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe('');
    expect(window.location.hash).toBe('#/settings');
  });

  it('does nothing for a member without the billing permission', () => {
    member([]);
    render(<PaddleCheckoutHost />);
    expect(billing).not.toHaveBeenCalled();
    expect(open).not.toHaveBeenCalled();
  });

  it('shows a message when the overlay cannot open', async () => {
    member(['billing.manage']);
    open.mockRejectedValue(new Error('failed'));
    render(<PaddleCheckoutHost />);
    expect(await screen.findByRole('alert')).toHaveTextContent('ui.subscription.checkout_failed');
  });
});
