import { useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { NumberField, SelectField, TextField } from '../kit';
import { newSalesOrderHash } from '../shell/screenLinks';
import { TextLink } from '../kit/Elements/Elements';
import type { NewCompensation } from './api';
import { useSubmit } from './hooks';
import { CurrencyField, FormFrame } from './parts';
import { invalid, money, optional, type TradeAccess, type Translate } from './support';

interface Compensated {
  compensation_kind: string;
  compensation_amount?: number | null;
  compensation_currency?: string | null;
  compensation_note?: string | null;
}

const KINDS = ['none', 'replacement', 'credit'] as const;

/** The compensation as facts. The server hides the credit and the note from a role without prices. */
export function compensationFacts(record: Compensated, t: Translate): [string, string | null][] {
  const credit = record.compensation_amount;
  return [
    [
      t('ui.complaint.compensation'),
      record.compensation_kind === 'none'
        ? null
        : t(`ui.complaint.compensation_${record.compensation_kind}`),
    ],
    [
      t('ui.complaint.credit_amount'),
      credit != null && record.compensation_currency
        ? money(credit, record.compensation_currency)
        : null,
    ],
    [t('ui.complaint.compensation_note'), record.compensation_note ?? null],
  ];
}

/** The link to the new order of a replacement. */
export function ReplacementLink({
  record,
  customerId,
  access,
}: {
  record: Compensated;
  customerId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  if (
    record.compensation_kind !== 'replacement' ||
    !access.canWrite ||
    !access.can('sales.manage')
  ) {
    return null;
  }
  return (
    <TextLink href={newSalesOrderHash(customerId)}>{t('ui.complaint.replacement_order')}</TextLink>
  );
}

/** The compensation of a complaint or of a return: information for the accounting. */
export function CompensationForm<T>({
  record,
  write,
  onDone,
  onCancel,
  onStale,
}: {
  record: Compensated;
  write: (body: NewCompensation) => Promise<T>;
  onDone: () => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [kind, setKind] = useState(record.compensation_kind);
  const [amount, setAmount] = useState(record.compensation_amount ?? Number.NaN);
  const [currency, setCurrency] = useState(record.compensation_currency ?? '');
  const [note, setNote] = useState(record.compensation_note ?? '');
  const credit = kind === 'credit';
  const send = () => {
    const body: NewCompensation = {
      kind,
      amount: credit ? amount : null,
      currency: credit ? currency.trim() : null,
      note: optional(note),
    };
    void submit.save(() => write(body), onDone, onStale);
  };
  return (
    <FormFrame
      title={t('ui.complaint.compensation')}
      submit={submit}
      unknownText={t('ui.sales.unknown_step')}
      onSubmit={send}
      onCancel={onCancel}
    >
      <p className="trade-muted">{t('ui.complaint.compensation_hint')}</p>
      <SelectField
        label={t('ui.complaint.compensation')}
        value={kind}
        onChange={setKind}
        options={KINDS.map((value) => ({ value, label: t(`ui.complaint.compensation_${value}`) }))}
        {...invalid(error, '/kind', t)}
      />
      {credit && (
        <>
          <NumberField
            label={t('ui.complaint.credit_amount')}
            minValue={0}
            isRequired
            value={amount}
            onChange={setAmount}
            formatOptions={{ maximumFractionDigits: 4 }}
            {...invalid(error, '/amount', t)}
          />
          <CurrencyField
            value={currency}
            onChange={setCurrency}
            isRequired
            {...invalid(error, '/currency', t)}
          />
        </>
      )}
      <TextField
        label={t('ui.complaint.compensation_note')}
        value={note}
        onChange={setNote}
        maxLength={500}
      />
    </FormFrame>
  );
}
