import { useTranslate } from '../i18n/useText';
import { Button, Checkbox, FieldGroup, TextField } from '../kit';
import type { Supplier } from './api';
import { invalid, optional } from './support';

type Contact = Supplier['contacts'][number];

export interface ContactDraft {
  key: number;
  full_name: string;
  title: string;
  email: string;
  phone: string;
  is_primary: boolean;
}

export function contactDrafts(contacts: Contact[] = []): ContactDraft[] {
  return contacts.map((contact, index) => ({
    key: index,
    full_name: contact.full_name,
    title: contact.title ?? '',
    email: contact.email ?? '',
    phone: contact.phone ?? '',
    is_primary: contact.is_primary ?? false,
  }));
}

export function contactBodies(contacts: ContactDraft[]): Contact[] {
  return contacts.map((contact) => ({
    full_name: contact.full_name.trim(),
    title: optional(contact.title),
    email: optional(contact.email),
    phone: optional(contact.phone),
    is_primary: contact.is_primary,
  }));
}

/** The contact persons of a supplier or a customer. */
export function ContactFields({
  contacts,
  onChange,
  error,
}: {
  contacts: ContactDraft[];
  onChange: (contacts: ContactDraft[]) => void;
  error: unknown;
}) {
  const t = useTranslate();
  const change = (key: number, next: Partial<ContactDraft>) =>
    onChange(contacts.map((item) => (item.key === key ? { ...item, ...next } : item)));
  return (
    <>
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
              onChange(
                contacts.map((other) => ({
                  ...other,
                  is_primary: other.key === contact.key ? primary : other.is_primary && !primary,
                })),
              )
            }
          />
          <Button
            variant="secondary"
            onPress={() => onChange(contacts.filter((item) => item.key !== contact.key))}
          >
            {t('ui.purchasing.remove_contact')}
          </Button>
        </FieldGroup>
      ))}
      <div className="trade-actions">
        <Button
          variant="secondary"
          onPress={() =>
            onChange([
              ...contacts,
              {
                key: Math.max(-1, ...contacts.map((item) => item.key)) + 1,
                full_name: '',
                title: '',
                email: '',
                phone: '',
                is_primary: contacts.length === 0,
              },
            ])
          }
        >
          {t('ui.purchasing.add_contact')}
        </Button>
      </div>
    </>
  );
}
