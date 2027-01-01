import { useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { NumberField, SelectField, TextField } from '../kit';
import { createCustomer, updateCustomer, type Customer, type NewCustomer } from './api';
import { contactBodies, contactDrafts, ContactFields } from './ContactFields';
import { useSubmit } from './hooks';
import { DayField, FormFrame } from './parts';
import type { People } from './people';
import {
  changedFields,
  CUSTOMER_KINDS,
  CUSTOMER_STATUSES,
  invalid,
  optional,
  withCurrent,
  type TradeAccess,
} from './support';

/** Select value of "no sales person". */
const NOBODY = 'nobody';

/** The optional one-line texts of a customer: field name, label key and maximum length. */
const TEXTS = [
  ['trade_name', 'ui.purchasing.trade_name', 300],
  ['tax_number', 'ui.purchasing.tax_number', 50],
  ['tax_office', 'ui.purchasing.tax_office', 200],
  ['email', 'ui.purchasing.email', 320],
  ['phone', 'ui.purchasing.phone', 50],
  ['address', 'ui.purchasing.address', 500],
  ['city', 'ui.purchasing.city', 100],
  ['alcohol_licence_no', 'ui.customer.licence_no', 100],
  ['notes', 'ui.purchasing.notes', 2000],
] as const;
type TextName = (typeof TEXTS)[number][0];

function bodyOf(customer: Customer): Required<NewCustomer> {
  return {
    code: customer.code,
    kind: customer.kind,
    legal_name: customer.legal_name,
    trade_name: customer.trade_name ?? null,
    tax_number: customer.tax_number ?? null,
    tax_office: customer.tax_office ?? null,
    email: customer.email ?? null,
    phone: customer.phone ?? null,
    address: customer.address ?? null,
    city: customer.city ?? null,
    country: customer.country ?? null,
    payment_term_days: customer.payment_term_days,
    sales_rep_id: customer.sales_rep_id ?? null,
    alcohol_licence_no: customer.alcohol_licence_no ?? null,
    alcohol_licence_expires_on: customer.alcohol_licence_expires_on ?? null,
    status: customer.status,
    block_reason: customer.block_reason ?? null,
    notes: customer.notes ?? null,
    keg_limit: customer.keg_limit ?? null,
    contacts: contactBodies(contactDrafts(customer.contacts)),
  };
}

export function CustomerForm({
  workspaceId,
  customer,
  access,
  people,
  onSaved,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  /** `null` for a new customer. */
  customer: Customer | null;
  access: TradeAccess;
  people: People;
  onSaved: (customer: Customer) => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  // Only the office changes the kind, opens a closed shipping and gives a customer to a person.
  const office = access.can('sales.approve');
  const [code, setCode] = useState(customer?.code ?? '');
  const [legalName, setLegalName] = useState(customer?.legal_name ?? '');
  const [kind, setKind] = useState(customer?.kind ?? '');
  const [status, setStatus] = useState(customer?.status ?? 'candidate');
  const [blockReason, setBlockReason] = useState(customer?.block_reason ?? '');
  const [rep, setRep] = useState(customer?.sales_rep_id ?? NOBODY);
  const [texts, setTexts] = useState<Record<TextName, string>>(
    () =>
      Object.fromEntries(TEXTS.map(([field]) => [field, customer?.[field] ?? ''])) as Record<
        TextName,
        string
      >,
  );
  const [licenceEnd, setLicenceEnd] = useState(customer?.alcohol_licence_expires_on ?? '');
  const [country, setCountry] = useState(customer?.country ?? '');
  const [term, setTerm] = useState(customer?.payment_term_days ?? 0);
  const [kegLimit, setKegLimit] = useState(customer?.keg_limit ?? Number.NaN);
  const [contacts, setContacts] = useState(() => contactDrafts(customer?.contacts));

  const send = () => {
    const body: NewCustomer = {
      code: code.trim(),
      kind,
      legal_name: legalName.trim(),
      ...(Object.fromEntries(TEXTS.map(([field]) => [field, optional(texts[field])])) as Record<
        TextName,
        string | null
      >),
      country: optional(country),
      payment_term_days: Number.isNaN(term) ? 0 : term,
      // The server gives a new customer of field sales to the person who saves it.
      sales_rep_id: rep === NOBODY ? null : rep,
      alcohol_licence_expires_on: optional(licenceEnd),
      status,
      block_reason: status === 'blocked' ? optional(blockReason) : null,
      contacts: contactBodies(contacts),
      // Only the sales office sets the limit; the server refuses it from other roles.
      ...(office ? { keg_limit: Number.isNaN(kegLimit) ? null : kegLimit } : {}),
    };
    void submit.save(
      () =>
        customer
          ? updateCustomer(workspaceId, customer, changedFields(bodyOf(customer), body))
          : createCustomer(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };

  return (
    <FormFrame
      title={t(customer ? 'ui.customer.edit' : 'ui.customer.new')}
      submit={submit}
      // A changed code after a lost answer would make a second customer.
      once={customer === null}
      onSubmit={send}
      onCancel={onCancel}
    >
      <TextField
        label={t('ui.purchasing.code')}
        value={code}
        onChange={setCode}
        maxLength={50}
        isRequired
        {...invalid(error, '/code', t)}
      />
      <TextField
        label={t('ui.purchasing.legal_name')}
        value={legalName}
        onChange={setLegalName}
        maxLength={300}
        isRequired
        {...invalid(error, '/legal_name', t)}
      />
      <SelectField
        label={t('ui.customer.kind')}
        isRequired
        isDisabled={customer !== null && !office}
        value={kind || null}
        onChange={setKind}
        options={CUSTOMER_KINDS.map((value) => ({ value, label: t(`ui.customer.kind_${value}`) }))}
        {...invalid(error, '/kind', t)}
      />
      <SelectField
        label={t('ui.purchasing.status')}
        isDisabled={customer?.status === 'blocked' && !office}
        value={status}
        onChange={setStatus}
        options={CUSTOMER_STATUSES.map((value) => ({
          value,
          label: t(`ui.customer.status_${value}`),
        }))}
      />
      {customer && !office && <p className="trade-muted">{t('ui.customer.office_only')}</p>}
      {status === 'blocked' && (
        <TextField
          label={t('ui.customer.block_reason')}
          description={t('ui.customer.block_hint')}
          value={blockReason}
          onChange={setBlockReason}
          maxLength={500}
          isRequired
          {...invalid(error, '/block_reason', t)}
        />
      )}
      {office && (
        <SelectField
          label={t('ui.customer.sales_rep')}
          value={rep}
          onChange={setRep}
          options={withCurrent(
            [{ value: NOBODY, label: t('ui.customer.nobody') }, ...people.options],
            rep,
            people.name(rep),
          )}
          {...invalid(error, '/sales_rep_id', t)}
        />
      )}
      {TEXTS.map(([field, label, maxLength]) => (
        <TextField
          key={field}
          label={t(label)}
          value={texts[field]}
          onChange={(value) => setTexts((now) => ({ ...now, [field]: value }))}
          maxLength={maxLength}
          {...invalid(error, `/${field}`, t)}
        />
      ))}
      <DayField
        label={t('ui.customer.licence_expires_on')}
        value={licenceEnd}
        onChange={setLicenceEnd}
      />
      <TextField
        label={t('ui.purchasing.country')}
        description={t('ui.purchasing.country_hint')}
        value={country}
        onChange={(value) => setCountry(value.toUpperCase())}
        maxLength={2}
        {...invalid(error, '/country', t)}
      />
      <NumberField
        label={t('ui.purchasing.payment_term_days')}
        minValue={0}
        maxValue={3650}
        step={1}
        value={term}
        onChange={setTerm}
        {...invalid(error, '/payment_term_days', t)}
      />
      {office && (
        <NumberField
          label={t('ui.customer.keg_limit')}
          minValue={0}
          step={1}
          value={kegLimit}
          onChange={setKegLimit}
          {...invalid(error, '/keg_limit', t)}
        />
      )}
      <ContactFields contacts={contacts} onChange={setContacts} error={error} />
    </FormFrame>
  );
}
