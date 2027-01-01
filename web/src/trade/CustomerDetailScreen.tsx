import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, Callout, StatusBadge } from '../kit';
import {
  DescList,
  Detail,
  Heading,
  List,
  ListItem,
  Term,
  TextLink,
} from '../kit/Elements/Elements';
import {
  complaintsHash,
  customerKegsHash,
  CUSTOMERS_HASH,
  salesOrdersHash,
} from '../shell/screenLinks';
import { getCustomer, type Customer } from './api';
import { CustomerForm } from './CustomerForm';
import { CustomerVisits } from './CustomerVisits';
import { DeliveryPoints } from './DeliveryPoints';
import { useLoad } from './hooks';
import { OrderTemplates } from './OrderTemplates';
import { LoadState, RecordStatus, StaleDraft, TradePage } from './parts';
import { usePeople, type People } from './people';
import { ServiceHistory } from './ServiceHistory';
import { seesPersonal, today, type TradeAccess } from './support';

function CustomerSummary({
  customer,
  personal,
  people,
}: {
  customer: Customer;
  /** False for a role that only reads: the server sends no contact data and no notes. */
  personal: boolean;
  people: People;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const licenceEnd = customer.alcohol_licence_expires_on;
  const fields: [string, string | number | null | undefined][] = [
    ['ui.purchasing.code', customer.code],
    ['ui.customer.kind', t(`ui.customer.kind_${customer.kind}`)],
    ['ui.purchasing.trade_name', customer.trade_name],
    ['ui.customer.sales_rep', people.name(customer.sales_rep_id)],
    ['ui.purchasing.tax_number', customer.tax_number],
    ['ui.purchasing.tax_office', customer.tax_office],
    ['ui.purchasing.email', customer.email],
    ['ui.purchasing.phone', customer.phone],
    ['ui.purchasing.address', customer.address],
    ['ui.purchasing.city', customer.city],
    ['ui.purchasing.country', customer.country],
    ['ui.purchasing.payment_term_days', customer.payment_term_days],
    ['ui.customer.licence_no', customer.alcohol_licence_no],
    ['ui.customer.licence_expires_on', licenceEnd && formatDay(licenceEnd, locale)],
    ['ui.purchasing.notes', customer.notes],
  ];
  return (
    <>
      {customer.status === 'blocked' && (
        <Callout tone="error" title={t('ui.customer.blocked_title')}>
          {customer.block_reason}
        </Callout>
      )}
      {licenceEnd && licenceEnd < today() && (
        <Callout tone="warning" title={t('ui.customer.licence_expired')} />
      )}
      {!personal && <Callout tone="info" title={t('ui.customer.personal_hidden')} />}
      <DescList>
        <Term>{t('ui.purchasing.status')}</Term>
        <Detail>
          <RecordStatus of="customer" status={customer.status} />
        </Detail>
        {fields
          .filter(([, value]) => value != null && value !== '')
          .flatMap(([label, value]) => [
            <Term key={`${label}-term`}>{t(label)}</Term>,
            <Detail key={label}>{value}</Detail>,
          ])}
      </DescList>
      {personal && (
        <section className="trade-section">
          <Heading level={2}>{t('ui.purchasing.contacts')}</Heading>
          {customer.contacts.length === 0 ? (
            <p className="trade-muted">{t('ui.purchasing.empty_contacts')}</p>
          ) : (
            <List className="trade-lines">
              {customer.contacts.map((contact, index) => (
                <ListItem key={index} className="trade-line">
                  <strong>{contact.full_name}</strong>
                  {contact.is_primary && (
                    <StatusBadge tone="info" label={t('ui.purchasing.contact_primary')} />
                  )}
                  {[contact.title, contact.email, contact.phone]
                    .filter((text) => text)
                    .map((text) => (
                      <span key={text}>{text}</span>
                    ))}
                </ListItem>
              ))}
            </List>
          )}
        </section>
      )}
    </>
  );
}

/** E65: one customer with contacts, delivery points and visits. */
export function CustomerDetailScreen({
  workspaceId,
  customerId,
  access,
  onOrder,
}: {
  workspaceId: string;
  customerId: string;
  access: TradeAccess;
  /** Opens the draft that a template made. */
  onOrder: (orderId: string) => void;
}) {
  const t = useTranslate();
  const people = usePeople(workspaceId, access, t);
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const customer = useLoad(
    useCallback(
      (signal: AbortSignal) => getCustomer(workspaceId, customerId, signal),
      [workspaceId, customerId],
    ),
  );
  const canManage = access.canWrite && access.can('sales.manage');
  const personal = seesPersonal(access);
  const back = <TextLink href={CUSTOMERS_HASH}>{t('ui.customer.title')}</TextLink>;

  if (customer.status !== 'ready') {
    return (
      <TradePage title={t('ui.customer.customer')} actions={back}>
        <LoadState load={customer} />
      </TradePage>
    );
  }
  const close = (next: 'saved' | null, reload = next !== null) => {
    setEditing(false);
    setNotice(next);
    if (reload) customer.reload();
  };
  return (
    <TradePage
      title={customer.data.legal_name}
      actions={
        <>
          {back}
          <TextLink href={salesOrdersHash({ customer: customerId })}>
            {t('ui.sales_order.title')}
          </TextLink>
          {access.can('field.view') && (
            <TextLink href={customerKegsHash({ customer: customerId })}>
              {t('ui.keg_tracking.kegs')}
            </TextLink>
          )}
          {access.can('complaints.view') && (
            <TextLink href={complaintsHash({ customer: customerId })}>
              {t('ui.complaint.title')}
            </TextLink>
          )}
          {canManage && !editing && (
            <Button
              variant="secondary"
              onPress={() => {
                setNotice(null);
                setEditing(true);
              }}
            >
              {t('ui.purchasing.edit')}
            </Button>
          )}
        </>
      }
    >
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {editing ? (
        <CustomerForm
          workspaceId={workspaceId}
          customer={customer.data}
          access={access}
          people={people}
          onSaved={() => close('saved')}
          onCancel={() => close(null, notice === 'stale')}
          onStale={() => setNotice('stale')}
        />
      ) : (
        <CustomerSummary customer={customer.data} personal={personal} people={people} />
      )}
      {access.can('sales.manage') && (
        <OrderTemplates
          workspaceId={workspaceId}
          customerId={customerId}
          canWrite={access.canWrite}
          onOrder={onOrder}
        />
      )}
      <DeliveryPoints workspaceId={workspaceId} customerId={customerId} canManage={canManage} />
      {personal && (
        <CustomerVisits
          workspaceId={workspaceId}
          customerId={customerId}
          canManage={canManage}
          canAssign={access.can('sales.approve')}
          userId={access.userId}
          people={people}
        />
      )}
      {access.can('service.view') && (
        <ServiceHistory workspaceId={workspaceId} customerId={customerId} />
      )}
    </TradePage>
  );
}
