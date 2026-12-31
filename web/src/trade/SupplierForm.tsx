import { useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Button, Checkbox, FieldGroup, NumberField, SelectField, TextField } from '../kit';
import { createSupplier, updateSupplier, type NewSupplier, type Supplier } from './api';
import { useSubmit } from './hooks';
import { CurrencyField, FormFrame } from './parts';
import { changedFields, invalid, optional, SUPPLIER_STATUSES } from './support';

interface ContactDraft {
  key: number;
  full_name: string;
  title: string;
  email: string;
  phone: string;
  is_primary: boolean;
}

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
    contacts: supplier.contacts.map((contact) => ({
      full_name: contact.full_name,
      title: contact.title ?? null,
      email: contact.email ?? null,
      phone: contact.phone ?? null,
      is_primary: contact.is_primary ?? false,
    })),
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
  const [contacts, setContacts] = useState<ContactDraft[]>(() =>
    (supplier?.contacts ?? []).map((contact, index) => ({
      key: index,
      full_name: contact.full_name,
      title: contact.title ?? '',
      email: contact.email ?? '',
      phone: contact.phone ?? '',
      is_primary: contact.is_primary ?? false,
    })),
  );
  const change = (key: number, next: Partial<ContactDraft>) =>
    setContacts((now) => now.map((item) => (item.key === key ? { ...item, ...next } : item)));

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
      contacts: contacts.map((contact) => ({
        full_name: contact.full_name.trim(),
        title: optional(contact.title),
        email: optional(contact.email),
        phone: optional(contact.phone),
        is_primary: contact.is_primary,
      })),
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
      {contacts.map((contact, index) => (
        <FieldGroup key={contact.key} legend={t('ui.purchasing.contact_named', { n: index + 1 })}>
          <TextField
            label={t('ui.purchasing.contact_name')}
            value={contact.full_name}
            onChange={(full_name) => change(contact.key, { full_name })}
            maxLength={200}
            isRequired
            {...invalid(error, `/contacts/${index}/full_name`, t)}
          />
          <TextField
            label={t('ui.purchasing.contact_title')}
            value={contact.title}
            onChange={(title) => change(contact.key, { title })}
            maxLength={200}
          />
          <TextField
            label={t('ui.purchasing.email')}
            value={contact.email}
            onChange={(email) => change(contact.key, { email })}
            maxLength={320}
          />
          <TextField
            label={t('ui.purchasing.phone')}
            value={contact.phone}
            onChange={(phone) => change(contact.key, { phone })}
            maxLength={50}
          />
          <Checkbox
            label={t('ui.purchasing.contact_primary')}
            isSelected={contact.is_primary}
            onChange={(primary) =>
              // A supplier has at most one main contact.
              setContacts((now) =>
                now.map((other) => ({
                  ...other,
                  is_primary: other.key === contact.key ? primary : other.is_primary && !primary,
                })),
              )
            }
          />
          <Button
            variant="secondary"
            onPress={() => setContacts((now) => now.filter((item) => item.key !== contact.key))}
          >
            {t('ui.purchasing.remove_contact')}
          </Button>
        </FieldGroup>
      ))}
      <div className="trade-actions">
        <Button
          variant="secondary"
          onPress={() =>
            setContacts((now) => [
              ...now,
              {
                key: Math.max(-1, ...now.map((item) => item.key)) + 1,
                full_name: '',
                title: '',
                email: '',
                phone: '',
                is_primary: now.length === 0,
              },
            ])
          }
        >
          {t('ui.purchasing.add_contact')}
        </Button>
      </div>
    </FormFrame>
  );
}
