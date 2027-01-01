import { useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { NumberField, SelectField, TextField } from '../kit';
import { createSupplier, updateSupplier, type NewSupplier, type Supplier } from './api';
import { contactBodies, contactDrafts, ContactFields } from './ContactFields';
import { useSubmit } from './hooks';
import { CurrencyField, FormFrame } from './parts';
import { changedFields, invalid, optional, SUPPLIER_STATUSES } from './support';

/** The optional one-line texts of a supplier: field name and maximum length. */
const TEXTS = [
  ['trade_name', 300],
  ['tax_number', 50],
  ['tax_office', 200],
  ['email', 320],
  ['phone', 50],
  ['website', 300],
  ['address', 500],
  ['city', 100],
  ['notes', 2000],
] as const;
type TextName = (typeof TEXTS)[number][0];

function bodyOf(supplier: Supplier): Required<NewSupplier> {
  return {
    code: supplier.code,
    legal_name: supplier.legal_name,
    trade_name: supplier.trade_name ?? null,
    tax_number: supplier.tax_number ?? null,
    tax_office: supplier.tax_office ?? null,
    email: supplier.email ?? null,
    phone: supplier.phone ?? null,
    website: supplier.website ?? null,
    address: supplier.address ?? null,
    city: supplier.city ?? null,
    country: supplier.country ?? null,
    currency: supplier.currency,
    payment_term_days: supplier.payment_term_days,
    status: supplier.status,
    notes: supplier.notes ?? null,
    contacts: contactBodies(contactDrafts(supplier.contacts)),
  };
}

export function SupplierForm({
  workspaceId,
  supplier,
  onSaved,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  /** `null` for a new supplier. */
  supplier: Supplier | null;
  onSaved: (supplier: Supplier) => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [code, setCode] = useState(supplier?.code ?? '');
  const [legalName, setLegalName] = useState(supplier?.legal_name ?? '');
  const [texts, setTexts] = useState<Record<TextName, string>>(
    () =>
      Object.fromEntries(TEXTS.map(([field]) => [field, supplier?.[field] ?? ''])) as Record<
        TextName,
        string
      >,
  );
  const [country, setCountry] = useState(supplier?.country ?? '');
  const [currency, setCurrency] = useState(supplier?.currency ?? '');
  const [term, setTerm] = useState(supplier?.payment_term_days ?? 0);
  const [status, setStatus] = useState(supplier?.status ?? 'candidate');
  const [contacts, setContacts] = useState(() => contactDrafts(supplier?.contacts));

  const send = () => {
    const body: NewSupplier = {
      code: code.trim(),
      legal_name: legalName.trim(),
      ...(Object.fromEntries(TEXTS.map(([field]) => [field, optional(texts[field])])) as Record<
        TextName,
        string | null
      >),
      country: optional(country),
      currency: currency.trim(),
      payment_term_days: Number.isNaN(term) ? 0 : term,
      status,
      contacts: contactBodies(contacts),
    };
    void submit.save(
      () =>
        supplier
          ? updateSupplier(workspaceId, supplier, changedFields(bodyOf(supplier), body))
          : createSupplier(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };

  return (
    <FormFrame
      title={t(supplier ? 'ui.purchasing.edit_supplier' : 'ui.purchasing.new_supplier')}
      submit={submit}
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
        label={t('ui.purchasing.status')}
        value={status}
        onChange={setStatus}
        options={SUPPLIER_STATUSES.map((value) => ({
          value,
          label: t(`ui.purchasing.status_${value}`),
        }))}
      />
      <CurrencyField
        value={currency}
        onChange={setCurrency}
        isRequired
        {...invalid(error, '/currency', t)}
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
      {TEXTS.map(([field, maxLength]) => (
        <TextField
          key={field}
          label={t(`ui.purchasing.${field}`)}
          value={texts[field]}
          onChange={(value) => setTexts((now) => ({ ...now, [field]: value }))}
          maxLength={maxLength}
          {...invalid(error, `/${field}`, t)}
        />
      ))}
      <TextField
        label={t('ui.purchasing.country')}
        description={t('ui.purchasing.country_hint')}
        value={country}
        onChange={(value) => setCountry(value.toUpperCase())}
        maxLength={2}
        {...invalid(error, '/country', t)}
      />
      <ContactFields contacts={contacts} onChange={setContacts} error={error} />
    </FormFrame>
  );
}
