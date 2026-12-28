/**
 * Subscription and payment details panel. Screen E35, concept pane-sub.
 *
 * The parent owns the data and the requests. The parent calls GET /v1/billing.
 * When the user selects an action, the parent calls POST /v1/billing/checkout
 * or POST /v1/billing/portal. The parent opens the link from the server
 * response. This component builds no payment URL and handles no card data.
 */

import { useId } from 'react';

import './SubscriptionDetails.css';
import { DescList, Detail, Heading, Term } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

/** View state of the subscription card. The parent owns the data and the requests. */
export type SubscriptionStatus = 'loading' | 'error' | 'empty' | 'ready';

/** Where the subscription was bought. App Store subscriptions have no web billing action. */
export type SubscriptionSource = 'web' | 'app_store';

/** Action that can be pending. */
export type SubscriptionAction = 'checkout' | 'portal';

/**
 * Localized text for the card. Every visible string comes from the caller
 * (text catalog in the parent). The component has no literal user-facing text.
 */
export interface SubscriptionDetailsLabels {
  /** Card title. It is also the accessible name of the section. */
  title: string;
  /** Loading state text. */
  loading: string;
  /** Error state title. */
  errorTitle: string;
  /** Retry button text. The button shows only when the caller passes onRetry. */
  retry: string;
  /** Empty state title. */
  emptyTitle: string;
  /** Empty state body text. */
  emptyBody: string;
  /** Term for the plan name. */
  plan: string;
  /** Term for the subscription state. */
  state: string;
  /** Term for the trial end date. */
  trialEnd: string;
  /** Term for the seat count. */
  seats: string;
  /** Checkout button text. */
  checkout: string;
  /** Portal button text. */
  portal: string;
  /** Status text that shows while an action is pending. */
  pending: string;
  /** Notice text for the billing_unavailable case. The parent sets it on a 503. */
  billingUnavailable: string;
  /** Notice text for the already_subscribed case. The parent sets it on a 409. */
  alreadySubscribed: string;
  /** Notice text for the App Store source. */
  appStoreNotice: string;
}

/** Already formatted values. The parent formats dates, seats and the plan name. */
export interface SubscriptionDetailsValues {
  /** Localized plan name. */
  planName: string;
  /** Localized subscription state. */
  state: string;
  /** Formatted trial end date. The row is hidden when the value is absent. */
  trialEnd?: string;
  /** Formatted seat count. The row is hidden when the value is absent. */
  seats?: string;
}

/**
 * Permission and availability gate for one action.
 * An absent or unknown flag means "no action". The component fails closed.
 */
export interface SubscriptionActionGate {
  /** The caller permits this action. Default false. */
  permission?: boolean;
  /** The caller reports the action as available. Default false. */
  available?: boolean;
}

export interface SubscriptionDetailsProps {
  /** View state. */
  status: SubscriptionStatus;
  /** Localized text. */
  labels: SubscriptionDetailsLabels;
  /** Already formatted values. Required for the ready state. */
  values?: SubscriptionDetailsValues;
  /** Source of the subscription. Default 'web'. */
  source?: SubscriptionSource;
  /** Checkout gate. */
  checkout?: SubscriptionActionGate;
  /** Portal gate. */
  portal?: SubscriptionActionGate;
  /** Action that is pending. Disables the controls. Default null. */
  pendingAction?: SubscriptionAction | null;
  /** Show the billing_unavailable notice. Default false. */
  billingUnavailable?: boolean;
  /** Show the already_subscribed notice and hide checkout. Default false. */
  alreadySubscribed?: boolean;
  /**
   * Checkout handler. The checkout control shows only when this handler exists.
   * The parent sends POST /v1/billing/checkout and opens the link from the
   * response. The component builds no payment URL.
   */
  onCheckout?: () => void;
  /**
   * Portal handler. The portal control shows only when this handler exists.
   * The parent sends POST /v1/billing/portal and opens the link from the
   * response. The component builds no payment URL.
   */
  onPortal?: () => void;
  /** Retry handler for the error state. */
  onRetry?: () => void;
}

export function SubscriptionDetails({
  status,
  labels,
  values,
  source = 'web',
  checkout,
  portal,
  pendingAction = null,
  billingUnavailable = false,
  alreadySubscribed = false,
  onCheckout,
  onPortal,
  onRetry,
}: SubscriptionDetailsProps) {
  const titleId = useId();

  const ready = status === 'ready';
  const appStore = source === 'app_store';
  const pending = ready && pendingAction !== null;
  const showNotices = ready && !appStore && (billingUnavailable || alreadySubscribed);

  const canCheckout =
    ready &&
    !appStore &&
    !alreadySubscribed &&
    checkout !== undefined &&
    checkout.permission === true &&
    checkout.available === true &&
    onCheckout !== undefined;

  const canPortal =
    ready &&
    !appStore &&
    portal !== undefined &&
    portal.permission === true &&
    portal.available === true &&
    onPortal !== undefined;

  const trialEnd = values?.trialEnd ?? '';
  const seats = values?.seats ?? '';

  return (
    <section
      className="subscription-details"
      aria-labelledby={titleId}
      aria-busy={status === 'loading' || pending}
    >
      <Heading level={3} className="subscription-details__title" id={titleId}>
        {labels.title}
      </Heading>

      {status === 'loading' ? (
        <p className="subscription-details__status" role="status">
          {labels.loading}
        </p>
      ) : null}

      {status === 'error' ? (
        <div className="subscription-details__alert" role="alert">
          <p className="subscription-details__alert-title">{labels.errorTitle}</p>
          {onRetry !== undefined ? (
            <Button
              variant="secondary"
              type="button"
              className="subscription-details__button"
              onClick={() => onRetry()}
            >
              {labels.retry}
            </Button>
          ) : null}
        </div>
      ) : null}

      {status === 'empty' ? (
        <div className="subscription-details__empty">
          <p className="subscription-details__empty-title">{labels.emptyTitle}</p>
          <p className="subscription-details__status">{labels.emptyBody}</p>
        </div>
      ) : null}

      {ready && values !== undefined ? (
        <DescList className="subscription-details__list">
          <div className="subscription-details__row">
            <Term className="subscription-details__term">{labels.plan}</Term>
            <Detail className="subscription-details__value">{values.planName}</Detail>
          </div>
          <div className="subscription-details__row">
            <Term className="subscription-details__term">{labels.state}</Term>
            <Detail className="subscription-details__value">{values.state}</Detail>
          </div>
          {trialEnd !== '' ? (
            <div className="subscription-details__row">
              <Term className="subscription-details__term">{labels.trialEnd}</Term>
              <Detail className="subscription-details__value">{trialEnd}</Detail>
            </div>
          ) : null}
          {seats !== '' ? (
            <div className="subscription-details__row">
              <Term className="subscription-details__term">{labels.seats}</Term>
              <Detail className="subscription-details__value">{seats}</Detail>
            </div>
          ) : null}
        </DescList>
      ) : null}

      {showNotices ? (
        <div className="subscription-details__notices">
          {billingUnavailable ? (
            <p className="subscription-details__notice" role="status">
              {labels.billingUnavailable}
            </p>
          ) : null}
          {alreadySubscribed ? (
            <p className="subscription-details__notice" role="status">
              {labels.alreadySubscribed}
            </p>
          ) : null}
        </div>
      ) : null}

      {pending ? (
        <p className="subscription-details__status" role="status">
          {labels.pending}
        </p>
      ) : null}

      {ready && appStore ? (
        <p className="subscription-details__notice">{labels.appStoreNotice}</p>
      ) : null}

      {canCheckout || canPortal ? (
        <div className="subscription-details__actions">
          {canCheckout ? (
            <Button
              variant="primary"
              type="button"
              className="subscription-details__button subscription-details__button--primary"
              isDisabled={pending}
              onClick={() => onCheckout?.()}
            >
              {labels.checkout}
            </Button>
          ) : null}
          {canPortal ? (
            <Button
              variant="secondary"
              type="button"
              className="subscription-details__button"
              isDisabled={pending}
              onClick={() => onPortal?.()}
            >
              {labels.portal}
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
