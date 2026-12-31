import { useCallback, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Callout, NumberField } from '../kit';
import { getApprovalSettings, setApprovalSettings, type ApprovalSettings } from './api';
import { useLoad, useSubmit } from './hooks';
import { CurrencyField, FormFrame, LoadState, TradePage } from './parts';
import { invalid, money, type TradeAccess } from './support';

function LimitForm({
  workspaceId,
  settings,
  onSaved,
}: {
  workspaceId: string;
  settings: ApprovalSettings | null;
  onSaved: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const [limit, setLimit] = useState(settings?.auto_approve_limit ?? 0);
  const [currency, setCurrency] = useState(settings?.base_currency ?? '');
  const send = async () => {
    const done = await submit.run(() =>
      setApprovalSettings(workspaceId, {
        auto_approve_limit: Number.isNaN(limit) ? 0 : limit,
        base_currency: currency.trim(),
      }),
    );
    if (done) onSaved();
  };
  return (
    <FormFrame
      title={t('ui.purchasing.approval_limit')}
      submit={submit}
      onSubmit={() => void send()}
    >
      <NumberField
        label={t('ui.purchasing.approval_limit')}
        description={t('ui.purchasing.approval_limit_hint')}
        minValue={0}
        value={limit}
        onChange={setLimit}
        formatOptions={{ maximumFractionDigits: 4 }}
        {...invalid(submit.error, '/auto_approve_limit', t)}
      />
      <CurrencyField
        value={currency}
        onChange={setCurrency}
        isRequired
        {...invalid(submit.error, '/base_currency', t)}
      />
    </FormFrame>
  );
}

/** Settings: the limit under which a purchase order needs no approval (#2265, SA-01). */
export function ApprovalSettingsScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const [saved, setSaved] = useState(false);
  const settings = useLoad(
    useCallback((signal: AbortSignal) => getApprovalSettings(workspaceId, signal), [workspaceId]),
  );
  return (
    <TradePage
      title={t('ui.purchasing.title_approval_settings')}
      description={t('ui.purchasing.approval_settings_body')}
    >
      {saved && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {settings.status !== 'ready' ? (
        <LoadState load={settings} />
      ) : (
        <>
          <p className="trade-muted">
            {settings.data && settings.data.auto_approve_limit > 0
              ? t('ui.purchasing.approval_current', {
                  limit: money(settings.data.auto_approve_limit, settings.data.base_currency),
                })
              : t('ui.purchasing.approval_always')}
          </p>
          {access.canWrite && (
            <LimitForm
              workspaceId={workspaceId}
              settings={settings.data}
              onSaved={() => {
                setSaved(true);
                settings.reload();
              }}
            />
          )}
        </>
      )}
    </TradePage>
  );
}
