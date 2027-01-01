import { parseDate, type CalendarDate } from '@internationalized/date';
import { createContext, use, useState, type ReactNode } from 'react';
import { isForbidden } from '../api/errors';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import {
  Button,
  Callout,
  DatePicker,
  I18nProvider,
  StateView,
  StatusBadge,
  TextField,
} from '../kit';
import { DescList, Detail, FieldSet, Form, Heading, Term } from '../kit/Elements/Elements';
import { PageHeader } from '../kit/PageHeader/PageHeader';
import { useSubmit, type Pages, type Submit } from './hooks';
import {
  COMPLAINT_TONES,
  CUSTOMER_TONES,
  EQUIPMENT_TONES,
  errorKey,
  isUnknownResult,
  LOSS_TONES,
  LOT_TONES,
  ORDER_TONES,
  PACKAGING_TONES,
  REQUEST_TONES,
  RETURN_TONES,
  RUN_TONES,
  SALES_ORDER_TONES,
  SEVERITY_TONES,
  SHIPMENT_TONES,
  SUPPLIER_TONES,
  TASK_TONES,
  TICKET_TONES,
  VERSION_TONES,
  VISIT_TONES,
} from './support';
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
export function WriteError({
  error,
  unknownText,
  refusedText,
}: {
  error: unknown;
  /** The text for a write that got no answer. */
  unknownText?: string;
  /** A more exact text for a refused write; without it the text of the error code shows. */
  refusedText?: string;
}) {
  const t = useTranslate();
  if (!error) return null;
  if (unknownText && isUnknownResult(error)) {
    return <Callout tone="warning" role="alert" title={unknownText} />;
  }
  return <Callout tone="error" role="alert" title={refusedText ?? t(errorKey(error))} />;
}

/** A form met a newer version (412): the form keeps its values until the user loads the record. */
export function StaleDraft({ onLoad }: { onLoad: () => void }) {
  const t = useTranslate();
  return (
    <Callout
      tone="warning"
      role="alert"
      title={t('ui.purchasing.stale_draft')}
      action={
        <Button variant="secondary" onPress={onLoad}>
          {t('ui.purchasing.load_current')}
        </Button>
      }
    >
      {t('ui.purchasing.stale_draft_hint')}
    </Callout>
  );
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

const TONES = {
  customer: CUSTOMER_TONES,
  visit: VISIT_TONES,
  finished_stock: LOT_TONES,
  packaging_order: PACKAGING_TONES,
  sales_order: SALES_ORDER_TONES,
  complaint: COMPLAINT_TONES,
  customer_return: RETURN_TONES,
  request: REQUEST_TONES,
  shipment: SHIPMENT_TONES,
  keg_loss: LOSS_TONES,
  equipment: EQUIPMENT_TONES,
  ticket: TICKET_TONES,
  instruction_version: VERSION_TONES,
  checklist_task: TASK_TONES,
  checklist_run: RUN_TONES,
};

/** The status of a record of the sales and packaging screens. */
export function RecordStatus({ of, status }: { of: keyof typeof TONES; status: string }) {
  const t = useTranslate();
  return (
    <StatusBadge tone={TONES[of][status] ?? 'neutral'} label={t(`ui.${of}.status_${status}`)} />
  );
}

export function SeverityBadge({ severity }: { severity: string }) {
  const t = useTranslate();
  return (
    <StatusBadge
      tone={SEVERITY_TONES[severity] ?? 'neutral'}
      label={t(`ui.complaint.severity_${severity}`)}
    />
  );
}

/** The label and value pairs of a record. A pair without a value does not show. */
export function Facts({ fields }: { fields: [label: string, value: ReactNode][] }) {
  return (
    <DescList>
      {fields
        .filter(([, value]) => value != null && value !== '' && value !== false)
        .flatMap(([label, value]) => [
          <Term key={`${label}-term`}>{label}</Term>,
          <Detail key={label}>{value}</Detail>,
        ])}
    </DescList>
  );
}

/**
 * True while the form is locked. A disabled field set stops native controls only; the date
 * segments are editable elements, so `DayField` reads the lock itself.
 */
const FormLock = createContext(false);

/** The frame of a form: the title, the message of a failed write, Save and Cancel. */
export function FormFrame({
  title,
  submit,
  onSubmit,
  onCancel,
  saveLabel,
  unknownText,
  refusedText,
  once = false,
  children,
}: {
  title: string;
  submit: Submit;
  onSubmit: () => void;
  onCancel?: () => void;
  /** Default: Save. */
  saveLabel?: string;
  /** The text for a write that got no answer. */
  unknownText?: string;
  /** As in `WriteError`. */
  refusedText?: string;
  /**
   * For a write that must not happen twice: after a lost answer the values are locked and the
   * form stays, so the next try sends the same content with the same key.
   */
  once?: boolean;
  children?: ReactNode;
}) {
  const t = useTranslate();
  const locked = once && submit.unknown;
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
      {once ? (
        // Also locked while the write runs: an edit then would give the retry a new key.
        <FieldSet className="trade-fields" disabled={locked || submit.busy}>
          <FormLock value={locked || submit.busy}>{children}</FormLock>
        </FieldSet>
      ) : (
        children
      )}
      <WriteError
        error={submit.error}
        refusedText={refusedText}
        unknownText={unknownText ?? (once ? t('ui.sales.unknown_once') : undefined)}
      />
      <div className="trade-actions">
        <Button type="submit" isDisabled={submit.busy}>
          {locked ? t('ui.purchasing.retry') : (saveLabel ?? t('ui.purchasing.save'))}
        </Button>
        {onCancel && !locked && (
          <Button variant="secondary" isDisabled={submit.busy} onPress={onCancel}>
            {t('ui.purchasing.close_form')}
          </Button>
        )}
      </div>
    </Form>
  );
}

/** One step of a record, with a reason when the step has one. */
export function ReasonForm<T>({
  title,
  hint,
  reason: asks,
  reasonLabel,
  write,
  onDone,
  onStale,
  onCancel,
}: {
  title: string;
  hint?: string;
  /** Default: the step has no reason. */
  reason?: 'optional' | 'required';
  reasonLabel?: string;
  write: (reason: string | null) => Promise<T>;
  onDone: (value: T) => void;
  onStale: () => void;
  onCancel: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const [reason, setReason] = useState('');
  return (
    <FormFrame
      title={title}
      saveLabel={title}
      submit={submit}
      unknownText={t('ui.sales.unknown_step')}
      onSubmit={() => void submit.save(() => write(reason.trim() || null), onDone, onStale)}
      onCancel={onCancel}
    >
      {hint && <p className="trade-muted">{hint}</p>}
      {asks && (
        <TextField
          label={reasonLabel ?? t('ui.purchasing.reason')}
          value={reason}
          onChange={setReason}
          maxLength={500}
          isRequired={
            asks === 'required' || errorKey(submit.error) === 'ui.purchasing.error_reason'
          }
        />
      )}
    </FormFrame>
  );
}

function toDay(value: string): CalendarDate | null {
  try {
    return value ? parseDate(value) : null;
  } catch {
    return null;
  }
}

/** A calendar day with the Kit date picker. The value is `YYYY-MM-DD`, or empty. */
export function DayField({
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
  const t = useTranslate();
  return (
    <DatePicker
      openLabel={t('ui.purchasing.open_calendar')}
      previousLabel={t('ui.purchasing.previous_month')}
      nextLabel={t('ui.purchasing.next_month')}
      value={toDay(value)}
      onChange={(day) => onChange(day ? day.toString() : '')}
      isDisabled={use(FormLock)}
      {...props}
    />
  );
}

/** An ISO currency code. The server takes three capital letters. */
export function CurrencyField({
  value,
  onChange,
  ...props
}: {
  description?: string;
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
