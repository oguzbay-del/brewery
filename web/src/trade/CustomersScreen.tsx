import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, DataTable, SearchField, SelectField, StateView } from '../kit';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { CUSTOMER_IMPORT_HASH, customerHash } from '../shell/screenLinks';
import { listCustomers, listVisits } from './api';
import { CustomerForm } from './CustomerForm';
import { usePages } from './hooks';
import { LoadState, MoreButton, RecordStatus, TradePage } from './parts';
import { usePeople } from './people';
import {
  CUSTOMER_KINDS,
  CUSTOMER_STATUSES,
  ownOnly,
  seesPersonal,
  type TradeAccess,
} from './support';

/** The follow-up tasks of all visits that are not complete. */
function OpenFollowUps({ workspaceId }: { workspaceId: string }) {
  const t = useTranslate();
  const locale = useLocale();
  const visits = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listVisits(workspaceId, { open_follow_up: true, cursor }, signal),
      [workspaceId],
    ),
  );
  // An empty list needs no section; the customers are the subject of the screen.
  if (visits.status === 'loading' || (visits.status === 'ready' && visits.data.length === 0)) {
    return null;
  }
  return (
    <section className="trade-section">
      <Heading level={2}>{t('ui.customer.open_follow_ups')}</Heading>
      {visits.status === 'error' ? (
        <LoadState load={visits} />
      ) : (
        <List className="trade-lines">
          {visits.data.map((visit) => (
            <ListItem key={visit.id} className="trade-line">
              <TextLink href={customerHash(visit.customer_id)}>{visit.customer_name}</TextLink>
              <span>{visit.follow_up}</span>
              {visit.follow_up_on && (
                <span>
                  {t('ui.customer.due_on', { date: formatDay(visit.follow_up_on, locale) })}
                </span>
              )}
            </ListItem>
          ))}
        </List>
      )}
      <MoreButton pages={visits} />
    </section>
  );
}

/** E65: the customer list. */
export function CustomersScreen({
  workspaceId,
  access,
  onOpen,
}: {
  workspaceId: string;
  access: TradeAccess;
  onOpen: (customerId: string) => void;
}) {
  const t = useTranslate();
  const people = usePeople(workspaceId, access, t);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const [kind, setKind] = useState('all');
  const [creating, setCreating] = useState(false);
  const customers = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listCustomers(
          workspaceId,
          {
            q,
            status: status === 'all' ? undefined : status,
            kind: kind === 'all' ? undefined : kind,
            cursor,
          },
          signal,
        ),
      [workspaceId, q, status, kind],
    ),
  );
  const canManage = access.canWrite && access.can('sales.manage');

  return (
    <TradePage
      title={t('ui.customer.title')}
      description={ownOnly(access) ? t('ui.customer.own_only') : undefined}
      actions={
        canManage &&
        !creating && (
          <>
            <TextLink href={CUSTOMER_IMPORT_HASH}>{t('ui.customer.import')}</TextLink>
            <Button onPress={() => setCreating(true)}>{t('ui.customer.new')}</Button>
          </>
        )
      }
    >
      {creating && (
        <CustomerForm
          workspaceId={workspaceId}
          customer={null}
          access={access}
          people={people}
          onSaved={(customer) => onOpen(customer.id)}
          onCancel={() => setCreating(false)}
          onStale={() => setCreating(false)}
        />
      )}
      <div className="trade-filters">
        <SearchField
          label={t('ui.customer.search')}
          clearLabel={t('ui.purchasing.clear')}
          value={text}
          onChange={setText}
          onSubmit={(value) => setQ(value.trim())}
          onClear={() => setQ('')}
        />
        <SelectField
          label={t('ui.purchasing.status')}
          value={status}
          onChange={setStatus}
          options={[
            { value: 'all', label: t('ui.purchasing.all') },
            ...CUSTOMER_STATUSES.map((value) => ({
              value,
              label: t(`ui.customer.status_${value}`),
            })),
          ]}
        />
        <SelectField
          label={t('ui.customer.kind')}
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: t('ui.purchasing.all') },
            ...CUSTOMER_KINDS.map((value) => ({ value, label: t(`ui.customer.kind_${value}`) })),
          ]}
        />
      </div>
      {customers.status !== 'ready' ? (
        <LoadState load={customers} />
      ) : (
        <DataTable
          aria-label={t('ui.customer.title')}
          rows={customers.data}
          emptyState={<StateView kind="empty" title={t('ui.customer.empty')} />}
          columns={[
            { id: 'code', header: t('ui.purchasing.code'), render: (row) => row.code },
            {
              id: 'name',
              header: t('ui.purchasing.legal_name'),
              isRowHeader: true,
              render: (row) => <TextLink href={customerHash(row.id)}>{row.legal_name}</TextLink>,
            },
            {
              id: 'kind',
              header: t('ui.customer.kind'),
              render: (row) => t(`ui.customer.kind_${row.kind}`),
            },
            {
              id: 'status',
              header: t('ui.purchasing.status'),
              render: (row) => <RecordStatus of="customer" status={row.status} />,
            },
            { id: 'city', header: t('ui.purchasing.city'), render: (row) => row.city ?? '—' },
          ]}
        />
      )}
      <MoreButton pages={customers} />
      {seesPersonal(access) && <OpenFollowUps workspaceId={workspaceId} />}
    </TradePage>
  );
}
