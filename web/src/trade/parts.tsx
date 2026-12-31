import type { ReactNode } from 'react';
import { isForbidden } from '../api/errors';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, I18nProvider, StateView, StatusBadge, TextField } from '../kit';
import { Form, Heading } from '../kit/Elements/Elements';
import { PageHeader } from '../kit/PageHeader/PageHeader';
import type { Pages, Submit } from './hooks';
import { errorKey, ORDER_TONES, SUPPLIER_TONES } from './support';
import './trade.css';

/** The frame of a trade screen: the heading, and the locale of the number fields. */
export function TradePage({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
}) {
  return (
    <I18nProvider locale={useLocale()}>
      <section className="trade-page">
        <PageHeader title={title} description={description} actions={actions} />
        {children}
      </section>
    </I18nProvider>
  );
}

/** Loading, or a failed load. A refused load has no retry, because it would fail again. */
export function LoadState({
  load,
}: {
  load: { status: 'loading' } | { status: 'error'; error: unknown; reload: () => void };
}) {
  const t = useTranslate();
  if (load.status === 'loading') {
    return <StateView kind="loading" title={t('ui.purchasing.loading')} />;
  }
  return (
    <StateView
      kind="error"
      title={t('ui.purchasing.error_title')}
      description={t(errorKey(load.error))}
      action={
        isForbidden(load.error) ? undefined : (
          <Button variant="secondary" onPress={load.reload}>
            {t('ui.purchasing.retry')}
          </Button>
        )
      }
    />
  );
}

/** The message of a failed write. */
export function WriteError({ error }: { error: unknown }) {
  const t = useTranslate();
  if (!error) return null;
  return <Callout tone="error" role="alert" title={t(errorKey(error))} />;
}

export function MoreButton({ pages }: { pages: Pages<unknown> }) {
  const t = useTranslate();
  if (!pages.more) return null;
  return (
    <div className="trade-actions">
      {pages.moreFailed && <Callout tone="error" title={t('ui.purchasing.more_error')} />}
      <Button variant="secondary" isDisabled={pages.moreBusy} onPress={pages.more}>
        {t('ui.purchasing.load_more')}
      </Button>
    </div>
  );
}

export function SupplierStatus({ status }: { status: string }) {
  const t = useTranslate();
  return (
    <StatusBadge
      tone={SUPPLIER_TONES[status] ?? 'neutral'}
      label={t(`ui.purchasing.status_${status}`)}
    />
  );
}

export function OrderStatus({ status }: { status: string }) {
  const t = useTranslate();
  return (
    <StatusBadge
      tone={ORDER_TONES[status] ?? 'neutral'}
      label={t(`ui.purchasing.order_${status}`)}
    />
  );
}

/** The frame of a form: the title, the message of a failed write, Save and Cancel. */
export function FormFrame({
  title,
  submit,
  onSubmit,
  onCancel,
  saveLabel,
  children,
}: {
  title: string;
  submit: Submit;
  onSubmit: () => void;
  onCancel?: () => void;
  /** Default: Save. */
  saveLabel?: string;
  children?: ReactNode;
}) {
  const t = useTranslate();
  return (
    <Form
      className="trade-form"
      aria-label={title}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <Heading level={2}>{title}</Heading>
      {children}
      <WriteError error={submit.error} />
      <div className="trade-actions">
        <Button type="submit" isDisabled={submit.busy}>
          {saveLabel ?? t('ui.purchasing.save')}
        </Button>
        {onCancel && (
          <Button variant="secondary" isDisabled={submit.busy} onPress={onCancel}>
            {t('ui.purchasing.close_form')}
          </Button>
        )}
      </div>
    </Form>
  );
}

/** A calendar day. The browser draws the picker. */
export function DayField({
  label,
  value,
  onChange,
  ...props
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  isRequired?: boolean;
  isInvalid?: boolean;
  validationBehavior?: 'aria';
  errorMessage?: string;
}) {
  return <TextField type="date" label={label} value={value} onChange={onChange} {...props} />;
}

/** An ISO currency code. The server takes three capital letters. */
export function CurrencyField({
  value,
  onChange,
  ...props
}: {
  value: string;
  onChange: (value: string) => void;
  isRequired?: boolean;
  isInvalid?: boolean;
  validationBehavior?: 'aria';
  errorMessage?: string;
}) {
  const t = useTranslate();
  return (
    <TextField
      label={t('ui.purchasing.currency')}
      description={t('ui.purchasing.currency_hint')}
      value={value}
      onChange={(text) => onChange(text.toUpperCase())}
      maxLength={3}
      {...props}
    />
  );
}
