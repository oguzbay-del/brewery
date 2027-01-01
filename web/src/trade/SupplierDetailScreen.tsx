import { useCallback, useState } from 'react';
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
import { purchaseOrdersHash, SUPPLIERS_HASH } from '../shell/screenLinks';
import { getSupplier, type Supplier } from './api';
import { useLoad } from './hooks';
import { LoadState, StaleDraft, SupplierStatus, TradePage } from './parts';
import { SupplierDocuments } from './SupplierDocuments';
import { SupplierForm } from './SupplierForm';
import { SupplierPerformance } from './SupplierPerformance';
import { SupplierPrices } from './SupplierPrices';
import type { TradeAccess } from './support';

function SupplierSummary({ supplier }: { supplier: Supplier }) {
  const t = useTranslate();
  const fields: [string, string | number | null | undefined][] = [
    ['code', supplier.code],
    ['trade_name', supplier.trade_name],
    ['tax_number', supplier.tax_number],
    ['tax_office', supplier.tax_office],
    ['email', supplier.email],
    ['phone', supplier.phone],
    ['website', supplier.website],
    ['address', supplier.address],
    ['city', supplier.city],
    ['country', supplier.country],
    ['currency', supplier.currency],
    ['payment_term_days', supplier.payment_term_days],
    ['notes', supplier.notes],
  ];
  return (
    <>
      <DescList>
        <Term>{t('ui.purchasing.status')}</Term>
        <Detail>
          <SupplierStatus status={supplier.status} />
        </Detail>
        {fields
          .filter(([, value]) => value != null && value !== '')
          .flatMap(([field, value]) => [
            <Term key={`${field}-term`}>{t(`ui.purchasing.${field}`)}</Term>,
            <Detail key={field}>{value}</Detail>,
          ])}
      </DescList>
      <section className="trade-section">
        <Heading level={2}>{t('ui.purchasing.contacts')}</Heading>
        {supplier.contacts.length === 0 ? (
          <p className="trade-muted">{t('ui.purchasing.empty_contacts')}</p>
        ) : (
          <List className="trade-lines">
            {supplier.contacts.map((contact, index) => (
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
    </>
  );
}

/** E73: one supplier with contacts, performance, prices and documents. */
export function SupplierDetailScreen({
  workspaceId,
  supplierId,
  access,
}: {
  workspaceId: string;
  supplierId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const supplier = useLoad(
    useCallback(
      (signal: AbortSignal) => getSupplier(workspaceId, supplierId, signal),
      [workspaceId, supplierId],
    ),
  );
  const canManage = access.canWrite && access.can('purchasing.manage');
  const back = <TextLink href={SUPPLIERS_HASH}>{t('ui.purchasing.title_suppliers')}</TextLink>;

  if (supplier.status !== 'ready') {
    return (
      <TradePage title={t('ui.purchasing.supplier')} actions={back}>
        <LoadState load={supplier} />
      </TradePage>
    );
  }
  const close = (next: 'saved' | null, reload = next !== null) => {
    setEditing(false);
    setNotice(next);
    if (reload) supplier.reload();
  };
  return (
    <TradePage
      title={supplier.data.legal_name}
      actions={
        <>
          {back}
          {access.can('cost.view') && (
            <TextLink href={purchaseOrdersHash({ supplier: supplierId })}>
              {t('ui.purchasing.title_orders')}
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
        <SupplierForm
          workspaceId={workspaceId}
          supplier={supplier.data}
          onSaved={() => close('saved')}
          onCancel={() => close(null, notice === 'stale')}
          onStale={() => setNotice('stale')}
        />
      ) : (
        <SupplierSummary supplier={supplier.data} />
      )}
      <SupplierPerformance
        workspaceId={workspaceId}
        supplierId={supplierId}
        showsPrices={access.can('cost.view')}
      />
      {access.can('cost.view') && (
        <SupplierPrices workspaceId={workspaceId} supplier={supplier.data} canManage={canManage} />
      )}
      <SupplierDocuments workspaceId={workspaceId} supplierId={supplierId} canManage={canManage} />
    </TradePage>
  );
}
