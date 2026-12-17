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

const localizedLabels = {
  en: {
    ...labels,
    title: 'Subscription summary',
    loading: 'Loading subscription',
    errorTitle: 'The subscription did not load',
    retry: 'Try again',
    plan: 'Plan',
    state: 'Status',
    checkout: 'Open checkout',
    portal: 'Open billing details',
    pending: 'The request is pending',
  },
  tr: {
    ...labels,
    title: 'Abonelik özeti',
    loading: 'Abonelik yükleniyor',
    errorTitle: 'Abonelik yüklenemedi',
    retry: 'Tekrar dene',
    plan: 'Paket',
    state: 'Durum',
    checkout: 'Ödeme sayfasını aç',
    portal: 'Faturalama bilgilerini aç',
    pending: 'İşlem sürüyor',
  },
} satisfies Record<string, SubscriptionDetailsLabels>;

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
  document.documentElement.removeAttribute('data-theme');
  vi.unstubAllGlobals();
});

describe('SubscriptionDetails', () => {
  describe('structure', () => {
    it('names the section with the caller title', () => {
      renderDetails();
      expect(screen.getByRole('region', { name: labels.title })).toBeTruthy();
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

    it('does not make network requests', () => {
      // The screen parent calls GET /v1/billing, POST /v1/billing/checkout
      // and POST /v1/billing/portal. This presentational component must not.
      const fetchMock = vi.fn(() => {
        throw new Error('Unexpected network access');
      });
      vi.stubGlobal('fetch', fetchMock);

      renderDetails({
        checkout: granted,
        portal: granted,
        onCheckout: vi.fn(),
        onPortal: vi.fn(),
      });

      expect(fetchMock).toHaveBeenCalledTimes(0);
    });
  });

  describe('loading state', () => {
    it('renders the loading status and no action', () => {
      renderDetails({
        status: 'loading',
        checkout: granted,
        onCheckout: vi.fn(),
      });
      expect(screen.getByRole('status').textContent).toBe(labels.loading);
      expect(screen.queryByRole('button')).toBeNull();
    });

    it('clears stale workspace values while the next summary loads', () => {
      const staleValues = {
        planName: 'OLD_WORKSPACE_PLAN',
        state: 'OLD_WORKSPACE_STATE',
        trialEnd: 'OLD_WORKSPACE_TRIAL_END',
        seats: 'OLD_WORKSPACE_SEATS',
      };
      const nextValues = {
        planName: 'NEXT_WORKSPACE_PLAN',
        state: 'NEXT_WORKSPACE_STATE',
      };
      const { rerender } = renderDetails({ values: staleValues });

      expect(screen.getByText(staleValues.planName)).toBeTruthy();

      rerender(<SubscriptionDetails status="loading" labels={labels} />);

      expect(screen.getByRole('status')).toHaveTextContent(labels.loading);
      expect(screen.queryByText(staleValues.planName)).toBeNull();
      expect(screen.queryByText(staleValues.state)).toBeNull();

      rerender(<SubscriptionDetails status="ready" labels={labels} values={nextValues} />);

      expect(screen.getByText(nextValues.planName)).toBeTruthy();
      expect(screen.queryByText(staleValues.planName)).toBeNull();
      expect(screen.queryByText(labels.trialEnd)).toBeNull();
    });

    it('ignores a pending action while the summary loads', () => {
      renderDetails({ status: 'loading', pendingAction: 'checkout' });
      expect(screen.getByRole('status').textContent).toBe(labels.loading);
      expect(screen.queryByText(labels.pending)).toBeNull();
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
  });

  describe('loaded state', () => {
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

    it('renders only the title when status is ready but values are missing', () => {
      const { container } = renderDetails({ values: undefined });
      expect(screen.getByRole('region', { name: labels.title })).toBeTruthy();
      expect(container.querySelector('dl')).toBeNull();
      expect(visibleTextNodes(container)).toEqual([labels.title]);
    });

    it('renders the empty state', () => {
      renderDetails({ status: 'empty' });
      expect(screen.getByText(labels.emptyTitle)).toBeTruthy();
      expect(screen.getByText(labels.emptyBody)).toBeTruthy();
      expect(screen.queryByRole('button')).toBeNull();
    });

    it('renders no link and no payment form of its own', () => {
      // The parent opens the server link. Payment runs on the provider page,
      // so this component holds no card field and no payment link.
      const { container } = renderDetails({
        checkout: granted,
        portal: granted,
        onCheckout: vi.fn(),
        onPortal: vi.fn(),
      });

      expect(container.querySelectorAll('a, form, input, iframe, select, textarea')).toHaveLength(
        0,
      );
      expect(container.innerHTML).not.toMatch(/https?:\/\//);
    });

    it('calls the action handlers when the caller permits the actions', () => {
      const onCheckout = vi.fn();
      const onPortal = vi.fn();
      renderDetails({ checkout: granted, portal: granted, onCheckout, onPortal });

      const checkoutButton = screen.getByRole('button', { name: labels.checkout });
      const portalButton = screen.getByRole('button', { name: labels.portal });
      checkoutButton.focus();
      expect(checkoutButton).toHaveFocus();
      fireEvent.click(checkoutButton);
      expect(onCheckout).toHaveBeenCalledTimes(1);

      portalButton.focus();
      expect(portalButton).toHaveFocus();
      fireEvent.click(portalButton);
      expect(onPortal).toHaveBeenCalledTimes(1);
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

      const button = screen.getByRole('button', {
        name: labels.checkout,
      }) as HTMLButtonElement;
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
      const portalButton = screen.getByRole('button', {
        name: labels.portal,
      }) as HTMLButtonElement;

      expect(checkoutButton.disabled).toBe(true);
      expect(portalButton.disabled).toBe(true);
      expect(screen.getByRole('status').textContent).toBe(labels.pending);

      fireEvent.click(checkoutButton);
      fireEvent.click(portalButton);
      expect(onCheckout).not.toHaveBeenCalled();
      expect(onPortal).not.toHaveBeenCalled();
    });
  });

  describe('unavailable states', () => {
    it('hides an action that the server reports as unavailable', () => {
      renderDetails({
        checkout: { permission: true, available: false },
        portal: granted,
        onCheckout: vi.fn(),
        onPortal: vi.fn(),
      });

      expect(screen.queryByRole('button', { name: labels.checkout })).toBeNull();
      expect(screen.getByRole('button', { name: labels.portal })).toBeTruthy();
    });

    it('removes stale actions and pending status after a 403 action response', () => {
      const onCheckout = vi.fn();
      const onPortal = vi.fn();
      const { rerender } = renderDetails({
        checkout: granted,
        portal: granted,
        onCheckout,
        onPortal,
        pendingAction: 'checkout',
      });
      expect(screen.getByRole('status')).toHaveTextContent(labels.pending);

      rerender(<SubscriptionDetails status="ready" labels={labels} values={values} />);

      const region = screen.getByRole('region', { name: labels.title });
      expect(region).toHaveAttribute('aria-busy', 'false');
      expect(screen.queryByRole('status')).toBeNull();
      expect(screen.queryByRole('button', { name: labels.checkout })).toBeNull();
      expect(screen.queryByRole('button', { name: labels.portal })).toBeNull();
      expect(screen.getByText(values.planName)).toBeTruthy();
    });

    it('handles a 409 existing subscription with a live status and portal action', () => {
      renderDetails({
        checkout: granted,
        portal: granted,
        alreadySubscribed: true,
        onCheckout: vi.fn(),
        onPortal: vi.fn(),
      });

      expect(screen.getByText(labels.alreadySubscribed)).toBeTruthy();
      expect(screen.getByRole('status')).toHaveTextContent(labels.alreadySubscribed);
      expect(screen.queryByRole('button', { name: labels.checkout })).toBeNull();
      expect(screen.getByRole('button', { name: labels.portal })).toBeTruthy();
    });

    it('shows the 503 billing unavailable notice without a stale pending status', () => {
      const { rerender } = renderDetails({
        checkout: granted,
        onCheckout: vi.fn(),
        pendingAction: 'checkout',
      });

      rerender(
        <SubscriptionDetails status="ready" labels={labels} values={values} billingUnavailable />,
      );

      expect(screen.getByRole('status')).toHaveTextContent(labels.billingUnavailable);
      expect(screen.queryByText(labels.pending)).toBeNull();
      expect(screen.queryByRole('button')).toBeNull();
    });

    it('shows both server notices when already subscribed and billing is unavailable', () => {
      renderDetails({ alreadySubscribed: true, billingUnavailable: true });

      expect(screen.getByText(labels.alreadySubscribed)).toBeTruthy();
      expect(screen.getByText(labels.billingUnavailable)).toBeTruthy();
      expect(screen.getAllByRole('status')).toHaveLength(2);
    });

    it('hides the web billing notices for an App Store subscription', () => {
      renderDetails({
        source: 'app_store',
        alreadySubscribed: true,
        billingUnavailable: true,
      });

      expect(screen.getByText(labels.appStoreNotice)).toBeTruthy();
      expect(screen.queryByText(labels.alreadySubscribed)).toBeNull();
      expect(screen.queryByText(labels.billingUnavailable)).toBeNull();
      expect(screen.queryByRole('status')).toBeNull();
    });
  });

  describe('error state', () => {
    it('renders a 5xx load error alert with a named, focusable retry control', () => {
      const onRetry = vi.fn();
      renderDetails({ status: 'error', onRetry });
      const alert = screen.getByRole('alert');
      const retry = screen.getByRole('button', { name: labels.retry });

      expect(alert).toContainElement(retry);
      expect(alert).toHaveTextContent(labels.errorTitle);
      retry.focus();
      expect(retry).toHaveFocus();

      fireEvent.click(retry);
      expect(onRetry).toHaveBeenCalledTimes(1);
    });

    it('keeps the retry control as the only action after a load error', () => {
      renderDetails({
        status: 'error',
        checkout: granted,
        portal: granted,
        onCheckout: vi.fn(),
        onPortal: vi.fn(),
        onRetry: vi.fn(),
      });

      expect(screen.getByRole('button', { name: labels.retry })).toBeTruthy();
      expect(screen.getAllByRole('button')).toHaveLength(1);
      expect(screen.queryByText(values.planName)).toBeNull();
    });

    it('shows no retry control when the caller passes no handler', () => {
      renderDetails({ status: 'error' });
      expect(screen.queryByRole('button')).toBeNull();
    });

    it('ignores a pending action in the error state', () => {
      renderDetails({ status: 'error', pendingAction: 'checkout', onRetry: vi.fn() });
      expect(screen.getByRole('alert')).toBeTruthy();
      expect(screen.queryByText(labels.pending)).toBeNull();
      expect(screen.queryByRole('status')).toBeNull();
    });
  });

  describe('theme and viewport', () => {
    it('keeps localized named controls and live status semantics in every UIQ theme and viewport', () => {
      const themes = ['light', 'dark', 'contrast', 'contrast-dark'];
      const viewports = [320, 640, 820, 1024, 1180, 1280, 1366, 1920, 2560];

      for (const currentLabels of Object.values(localizedLabels)) {
        for (const theme of themes) {
          for (const width of viewports) {
            document.documentElement.dataset.theme = theme;
            Object.defineProperty(window, 'innerWidth', {
              configurable: true,
              value: width,
            });
            const result = renderDetails({
              labels: currentLabels,
              checkout: granted,
              portal: granted,
              onCheckout: vi.fn(),
              onPortal: vi.fn(),
              pendingAction: 'checkout',
            });

            const region = screen.getByRole('region', { name: currentLabels.title });
            const checkoutButton = screen.getByRole('button', {
              name: currentLabels.checkout,
            });
            const portalButton = screen.getByRole('button', {
              name: currentLabels.portal,
            });

            expect(region).toHaveAttribute('aria-busy', 'true');
            expect(screen.getByRole('status')).toHaveTextContent(currentLabels.pending);
            expect(checkoutButton).toBeDisabled();
            expect(portalButton).toBeDisabled();
            expect(checkoutButton).toHaveClass('subscription-details__button--primary');
            expect(document.documentElement.dataset.theme).toBe(theme);
            expect(window.innerWidth).toBe(width);

            result.unmount();
          }
        }
      }
    });
  });
});
