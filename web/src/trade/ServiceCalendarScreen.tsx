import { useCallback, useState } from 'react';
import { formatDay } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, DataTable, StateView, StatusBadge } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import {
  CLEANING_PLANS_HASH,
  SERVICE_EQUIPMENT_HASH,
  SERVICE_TICKETS_HASH,
  serviceTicketHash,
} from '../shell/screenLinks';
import { useLoad } from './hooks';
import { listServiceCalendar } from './operationsApi';
import { DayField, LoadState, TradePage } from './parts';
import { usePeople } from './people';
import { dayFromToday, type TradeAccess } from './support';

/** E83: the planned visits and the due cleanings, by day. */
export function ServiceCalendarScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  // Late work is before today, so the first view starts earlier.
  const [from, setFrom] = useState(() => dayFromToday(-30));
  const [until, setUntil] = useState(() => dayFromToday(30));
  const calendar = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        from && until ? listServiceCalendar(workspaceId, from, until, signal) : Promise.resolve([]),
      [workspaceId, from, until],
    ),
  );
  return (
    <TradePage
      title={t('ui.service.title')}
      actions={
        <>
          <TextLink href={SERVICE_TICKETS_HASH}>{t('ui.service.tickets')}</TextLink>
          <TextLink href={CLEANING_PLANS_HASH}>{t('ui.service.plans')}</TextLink>
          <TextLink href={SERVICE_EQUIPMENT_HASH}>{t('ui.service.equipment')}</TextLink>
        </>
      }
    >
      <div className="trade-filters">
        <DayField label={t('ui.complaint.from')} value={from} onChange={setFrom} />
        <DayField label={t('ui.complaint.until')} value={until} onChange={setUntil} />
        <Button
          variant="secondary"
          onPress={() => {
            setFrom(dayFromToday(0));
            setUntil(dayFromToday(6));
          }}
        >
          {t('ui.service.next_days')}
        </Button>
      </div>
      <p className="trade-muted">{t('ui.service.range_hint')}</p>
      {calendar.status !== 'ready' ? (
        <LoadState load={calendar} />
      ) : (
        <DataTable
          aria-label={t('ui.service.title')}
          rows={calendar.data.map((row) => ({
            ...row,
            record: row.id,
            id: `${row.kind}:${row.id}`,
          }))}
          emptyState={<StateView kind="empty" title={t('ui.service.empty_calendar')} />}
          columns={[
            {
              id: 'day',
              header: t('ui.service.day'),
              render: (row) => (
                <>
                  {formatDay(row.day, locale)}{' '}
                  {row.overdue && <StatusBadge tone="error" label={t('ui.service.overdue')} />}
                </>
              ),
            },
            {
              id: 'title',
              header: t('ui.service.work'),
              isRowHeader: true,
              render: (row) =>
                row.kind === 'ticket' ? (
                  <TextLink href={serviceTicketHash(row.record)}>{row.title}</TextLink>
                ) : (
                  `${t('ui.service.kind_cleaning')}: ${row.title}`
                ),
            },
            {
              id: 'customer',
              header: t('ui.customer.customer'),
              render: (row) => row.customer_name,
            },
            {
              id: 'person',
              header: t('ui.service.technician'),
              render: (row) => (row.assigned_to ? people.name(row.assigned_to) : '—'),
            },
          ]}
        />
      )}
    </TradePage>
  );
}
