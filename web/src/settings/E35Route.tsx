import { useEffect, useState } from 'react';
import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import type { BillingPlan, BillingView } from '../api/billing';
import { apiFetch } from '../api/client';
import { LegalLinks } from '../components/LegalLinks';
import { useLocale } from '../i18n/locale';
import { subscriptionDetailsLabels } from '../i18n/productScreenLabels';
import { useTranslate } from '../i18n/useText';
import { SubscriptionDetails } from './SubscriptionDetails';
import { useBilling } from './useBilling';
import { useBillingActions } from './useBillingActions';
import { Heading } from '../kit/Elements/Elements';

type SessionInfo = components['schemas']['SessionInfo'];

export interface E35RouteProps {
  workspaceId: string;
  /** Plan of a new checkout. Without a mode there is no checkout. */
  mode?: BillingPlan;
  /** The `billing.manage` permission. */
  canManage: boolean;
}

export function E35Route(props: E35RouteProps) {
  const [attempt, setAttempt] = useState(0);
  return (
    <E35Content
      key={`${props.workspaceId}:${attempt}`}
      {...props}
      onRetry={() => setAttempt((value) => value + 1)}
    />
  );
}

/** The billing calls take the CSRF token of the session. Empty until the server sends it. */
function useCsrfToken(): string {
  const [token, setToken] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    apiFetch<SessionInfo>('/v1/me/session', { signal: controller.signal }).then(
      (info) => {
        if (!controller.signal.aborted) setToken(info.session?.csrf_token ?? '');
      },
      // Without a token the screen shows no action.
      () => undefined,
    );
    return () => controller.abort();
  }, []);
  return token;
}

function E35Content({
  workspaceId,
  mode,
  canManage,
  onRetry,
}: E35RouteProps & { onRetry: () => void }) {
  const translate = useTranslate();
  const locale = useLocale();
  const billing = useBilling(workspaceId);
  const token = useCsrfToken();
  const data: BillingView | undefined = billing.status === 'ready' ? billing.data : undefined;
  const paddleEnvironment = data?.paddle_environment;
  const paddle =
    data?.paddle_client_token &&
    (paddleEnvironment === 'sandbox' || paddleEnvironment === 'production')
      ? { token: data.paddle_client_token, environment: paddleEnvironment }
      : null;
  const actions = useBillingActions(workspaceId, token, paddle);
  const subscription = data?.subscription;
  const appStore = data?.active_source === 'app_store' || actions.problem === 'other_source_active';
  const permitted = canManage && !actions.denied && token !== '';

  const planName = () => {
    if (subscription?.plan_key) return translate(`ui.subscription.plan_${subscription.plan_key}`);
    return translate(
      subscription?.access_source === 'trial'
        ? 'ui.subscription.source_trial'
        : 'ui.subscription.plan_none',
    );
  };

  return (
    <>
      <Heading level={1}>{translate('ui.nav.subscription')}</Heading>
      <SubscriptionDetails
        status={billing.status}
        labels={subscriptionDetailsLabels(translate)}
        values={
          subscription && {
            planName: planName(),
            state: translate(`ui.subscription.access_${subscription.access as 'full'}`),
            trialEnd:
              subscription.access_source === 'trial' && subscription.trial_ends_at
                ? new Date(subscription.trial_ends_at).toLocaleDateString(locale, {
                    dateStyle: 'medium',
                  })
                : undefined,
            seats: subscription.seats?.toLocaleString(locale),
          }
        }
        source={appStore ? 'app_store' : 'web'}
        checkout={{
          permission: permitted,
          // With a live subscription the server refuses a second checkout.
          available:
            data?.web_billing_available === true && !data.active_source && mode !== undefined,
        }}
        portal={{
          permission: permitted,
          available:
            data?.web_billing_available === true &&
            subscription?.subscriptions.some((entry) => entry.source === 'web') === true,
        }}
        pendingAction={actions.pending ? 'checkout' : null}
        billingUnavailable={
          actions.problem === 'billing_unavailable' || data?.web_billing_available === false
        }
        alreadySubscribed={actions.problem === 'already_subscribed'}
        // The server takes one seat when the request names no other number.
        onCheckout={mode && (() => void actions.checkout(mode, 1))}
        onPortal={() => void actions.portal()}
        onRetry={onRetry}
      />
      <LegalLinks />
      {actions.denied ? <p role="alert">{translate('ui.subscription.action_denied')}</p> : null}
      {actions.problem === 'unknown' ? (
        <p role="alert">{translate('ui.subscription.action_error')}</p>
      ) : null}
    </>
  );
}
