import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SubscriptionDetails } from './SubscriptionDetails';
import type { SubscriptionDetailsLabels } from './SubscriptionDetails';

const labels: SubscriptionDetailsLabels = {
  title: 'LBL_TITLE',
  loading: 'LBL_LOADING',
  errorTitle: 'LBL_ERROR_TITLE',
  retry: 'LBL_RETRY',
  emptyTitle: 'LBL_EMPTY_TITLE',
  emptyBody: 'LBL_EMPTY_BODY',
  plan: 'LBL_PLAN',
  state: 'LBL_STATE',
  trialEnd: 'LBL_TRIAL_END',
  seats: 'LBL_SEATS',
  checkout: 'LBL_CHECKOUT',
  portal: 'LBL_PORTAL',
  pending: 'LBL_PENDING',
  billingUnavailable: 'LBL_BILLING_UNAVAILABLE',
  alreadySubscribed: 'LBL_ALREADY_SUBSCRIBED',
  appStoreNotice: 'LBL_APP_STORE_NOTICE',
};

const values = {
  planName: 'VAL_PLAN',
  state: 'VAL_STATE',
  trialEnd: 'VAL_TRIAL_END',
  seats: 'VAL_SEATS',
};

const granted = { permission: true, available: true };

type Props = ComponentProps<typeof SubscriptionDetails>;

function renderDetails(overrides: Partial<Props> = {}) {
  return render(
    <SubscriptionDetails status="ready" labels={labels} values={values} {...overrides} />,
  );
}

function visibleTextNodes(root: HTMLElement): string[] {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: string[] = [];
  let current = walker.nextNode();
  while (current !== null) {
    const text = (current.textContent ?? '').trim();
    if (text !== '') nodes.push(text);
    current = walker.nextNode();
  }
  return nodes;
}

afterEach(() => {
  cleanup();
});

describe('SubscriptionDetails', () => {
  it('names the section with the caller title', () => {
    renderDetails();
    expect(screen.getByRole('region', { name: labels.title })).toBeTruthy();
  });

  it('renders the loading status and no action', () => {
    renderDetails({
      status: 'loading',
      checkout: granted,
      onCheckout: vi.fn(),
    });
    expect(screen.getByRole('status').textContent).toBe(labels.loading);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('updates the named region busy state across loading, ready, pending and error', () => {
    const onCheckout = vi.fn();
    const onPortal = vi.fn();
    const onRetry = vi.fn();
    const sharedProps = {
      labels,
      checkout: granted,
      portal: granted,
      onCheckout,
      onPortal,
      onRetry,
    };
    const { rerender } = render(<SubscriptionDetails status="loading" {...sharedProps} />);
    const expectRegionBusy = (busy: boolean) => {
      const region = screen.getByRole('region', { name: labels.title });
      expect(region.getAttribute('aria-busy')).toBe(busy ? 'true' : 'false');
    };

    expectRegionBusy(true);
    expect(screen.getByRole('status').textContent).toBe(labels.loading);

    rerender(<SubscriptionDetails status="ready" values={values} {...sharedProps} />);

    expectRegionBusy(false);

    rerender(
      <SubscriptionDetails
        status="ready"
        values={values}
        pendingAction="checkout"
        {...sharedProps}
      />,
    );

    expectRegionBusy(true);
    expect(screen.getByRole('status').textContent).toBe(labels.pending);

    rerender(<SubscriptionDetails status="error" {...sharedProps} />);

    expectRegionBusy(false);
    expect(screen.getByRole('alert').textContent).toContain(labels.errorTitle);
  });

  it('renders the error alert and calls the retry handler', () => {
    const onRetry = vi.fn();
    renderDetails({ status: 'error', onRetry });
    expect(screen.getByRole('alert').textContent).toContain(labels.errorTitle);

    fireEvent.click(screen.getByRole('button', { name: labels.retry }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('shows no retry control when the caller passes no handler', () => {
    renderDetails({ status: 'error' });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('renders the empty state', () => {
    renderDetails({ status: 'empty' });
    expect(screen.getByText(labels.emptyTitle)).toBeTruthy();
    expect(screen.getByText(labels.emptyBody)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('renders the plan, state, trial end and seats', () => {
    renderDetails();
    expect(screen.getByText(labels.plan)).toBeTruthy();
    expect(screen.getByText(values.planName)).toBeTruthy();
    expect(screen.getByText(labels.state)).toBeTruthy();
    expect(screen.getByText(values.state)).toBeTruthy();
    expect(screen.getByText(labels.trialEnd)).toBeTruthy();
    expect(screen.getByText(values.trialEnd)).toBeTruthy();
    expect(screen.getByText(labels.seats)).toBeTruthy();
    expect(screen.getByText(values.seats)).toBeTruthy();
  });

  it('hides the trial end and seat rows when the caller passes no value', () => {
    renderDetails({ values: { planName: values.planName, state: values.state } });
    expect(screen.getByText(values.planName)).toBeTruthy();
    expect(screen.queryByText(labels.trialEnd)).toBeNull();
    expect(screen.queryByText(labels.seats)).toBeNull();
  });

  it('shows no action when the caller passes no gate', () => {
    renderDetails({ onCheckout: vi.fn(), onPortal: vi.fn() });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows no action when the availability is unknown', () => {
    renderDetails({
      checkout: { permission: true },
      portal: { permission: true },
      onCheckout: vi.fn(),
      onPortal: vi.fn(),
    });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows no action when the permission is undefined or false', () => {
    renderDetails({
      checkout: { available: true },
      portal: { permission: false, available: true },
      onCheckout: vi.fn(),
      onPortal: vi.fn(),
    });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows no action when the caller passes no handler', () => {
    renderDetails({ checkout: granted, portal: granted });
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('calls the action handlers when the caller permits the actions', () => {
    const onCheckout = vi.fn();
    const onPortal = vi.fn();
    renderDetails({ checkout: granted, portal: granted, onCheckout, onPortal });

    fireEvent.click(screen.getByRole('button', { name: labels.checkout }));
    expect(onCheckout).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: labels.portal }));
    expect(onPortal).toHaveBeenCalledTimes(1);
  });

  it('shows the App Store notice and no web billing action', () => {
    const onCheckout = vi.fn();
    renderDetails({
      source: 'app_store',
      checkout: granted,
      portal: granted,
      onCheckout,
      onPortal: vi.fn(),
    });

    expect(screen.getByText(labels.appStoreNotice)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    expect(onCheckout).not.toHaveBeenCalled();
  });

  it('disables the actions and shows a status while an action is pending', () => {
    const onCheckout = vi.fn();
    renderDetails({ checkout: granted, onCheckout, pendingAction: 'checkout' });

    const button = screen.getByRole('button', { name: labels.checkout }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe(labels.pending);

    fireEvent.click(button);
    expect(onCheckout).not.toHaveBeenCalled();
  });

  it('disables both named actions when the portal action is pending', () => {
    const onCheckout = vi.fn();
    const onPortal = vi.fn();
    renderDetails({
      checkout: granted,
      portal: granted,
      onCheckout,
      onPortal,
      pendingAction: 'portal',
    });

    const checkoutButton = screen.getByRole('button', {
      name: labels.checkout,
    }) as HTMLButtonElement;
    const portalButton = screen.getByRole('button', { name: labels.portal }) as HTMLButtonElement;

    expect(checkoutButton.disabled).toBe(true);
    expect(portalButton.disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe(labels.pending);

    fireEvent.click(checkoutButton);
    fireEvent.click(portalButton);
    expect(onCheckout).not.toHaveBeenCalled();
    expect(onPortal).not.toHaveBeenCalled();
  });

  it('hides checkout after an existing subscription and keeps the portal', () => {
    renderDetails({
      checkout: granted,
      portal: granted,
      alreadySubscribed: true,
      onCheckout: vi.fn(),
      onPortal: vi.fn(),
    });

    expect(screen.getByText(labels.alreadySubscribed)).toBeTruthy();
    expect(screen.queryByRole('button', { name: labels.checkout })).toBeNull();
    expect(screen.getByRole('button', { name: labels.portal })).toBeTruthy();
  });

  it('shows the billing unavailable notice', () => {
    renderDetails({ billingUnavailable: true });
    expect(screen.getByText(labels.billingUnavailable)).toBeTruthy();
  });

  it('renders only caller-provided text', () => {
    const { container } = renderDetails({
      checkout: granted,
      portal: granted,
      onCheckout: vi.fn(),
      onPortal: vi.fn(),
    });

    expect(visibleTextNodes(container)).toEqual([
      labels.title,
      labels.plan,
      values.planName,
      labels.state,
      values.state,
      labels.trialEnd,
      values.trialEnd,
      labels.seats,
      values.seats,
      labels.checkout,
      labels.portal,
    ]);
  });
});
