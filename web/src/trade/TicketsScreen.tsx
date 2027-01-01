import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, DataTable, SearchField, SelectField, StateView } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { SERVICE_CALENDAR_HASH, serviceTicketHash } from '../shell/screenLinks';
import { usePages } from './hooks';
import { listTickets } from './operationsApi';
import { LoadState, MoreButton, RecordStatus, TradePage } from './parts';
import { usePeople } from './people';
import { TICKET_STATUSES, type TradeAccess } from './support';
import { TicketForm } from './TicketForm';

/** E83: the service tickets, newest first. */
export function TicketsScreen({
  workspaceId,
  access,
  onOpen,
}: {
  workspaceId: string;
  access: TradeAccess;
  onOpen: (ticketId: string) => void;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('all');
  const tickets = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listTickets(
          workspaceId,
          { q, status: status === 'all' ? undefined : status, cursor },
          signal,
        ),
      [workspaceId, q, status],
    ),
  );
  return (
    <TradePage
      title={t('ui.service.tickets')}
      actions={
        <>
          <TextLink href={SERVICE_CALENDAR_HASH}>{t('ui.service.title')}</TextLink>
          {access.canWrite && access.can('service.manage') && !adding && (
            <Button onPress={() => setAdding(true)}>{t('ui.service.new_ticket')}</Button>
          )}
        </>
      }
    >
      {adding && (
        <TicketForm
          workspaceId={workspaceId}
          access={access}
          ticket={null}
          onSaved={(ticket) => onOpen(ticket.id)}
          onCancel={() => setAdding(false)}
          onStale={() => setAdding(false)}
        />
      )}
      <div className="trade-filters">
        <SearchField
          label={t('ui.service.search_tickets')}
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
            ...TICKET_STATUSES.map((value) => ({ value, label: t(`ui.ticket.status_${value}`) })),
          ]}
        />
      </div>
      {tickets.status !== 'ready' ? (
        <LoadState load={tickets} />
      ) : (
        <DataTable
          aria-label={t('ui.service.tickets')}
          rows={tickets.data}
          emptyState={<StateView kind="empty" title={t('ui.service.empty_tickets')} />}
          columns={[
            {
              id: 'number',
              header: t('ui.service.ticket_number'),
              isRowHeader: true,
              render: (row) => (
                <TextLink href={serviceTicketHash(row.id)}>{row.ticket_number}</TextLink>
              ),
            },
            { id: 'subject', header: t('ui.service.subject'), render: (row) => row.subject },
            {
              id: 'customer',
              header: t('ui.customer.customer'),
              render: (row) => row.customer_name,
            },
            {
              id: 'planned',
              header: t('ui.service.planned_on'),
              render: (row) => (row.planned_on ? formatDay(row.planned_on, locale) : '—'),
            },
            {
              id: 'person',
              header: t('ui.service.technician'),
              render: (row) => (row.assigned_to ? people.name(row.assigned_to) : '—'),
            },
            {
              id: 'status',
              header: t('ui.purchasing.status'),
              render: (row) => <RecordStatus of="ticket" status={row.status} />,
            },
          ]}
        />
      )}
      <MoreButton pages={tickets} />
    </TradePage>
  );
}
