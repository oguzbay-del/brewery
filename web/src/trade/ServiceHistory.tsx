import { useCallback } from 'react';
import { formatDateTime } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { DataTable, StateView } from '../kit';
import { Heading, TextLink } from '../kit/Elements/Elements';
import { serviceTicketHash } from '../shell/screenLinks';
import { usePages } from './hooks';
import { listServiceHistory } from './operationsApi';
import { LoadState, MoreButton } from './parts';

/** The handovers, tickets, visits and cleanings of one customer. */
export function ServiceHistory({
  workspaceId,
  customerId,
}: {
  workspaceId: string;
  customerId: string;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const history = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listServiceHistory(workspaceId, customerId, cursor, signal),
      [workspaceId, customerId],
    ),
  );
  return (
    <section className="trade-section">
      <Heading level={2}>{t('ui.service.history')}</Heading>
      {history.status !== 'ready' ? (
        <LoadState load={history} />
      ) : (
        <DataTable
          aria-label={t('ui.service.history')}
          rows={history.data}
          emptyState={<StateView kind="empty" title={t('ui.service.empty_history')} />}
          columns={[
            {
              id: 'at',
              header: t('ui.service.day'),
              render: (row) => formatDateTime(row.occurred_at, locale),
            },
            {
              id: 'kind',
              header: t('ui.service.work'),
              render: (row) => t(`ui.service.history_${row.kind}`),
            },
            {
              id: 'title',
              header: t('ui.service.subject'),
              isRowHeader: true,
              render: (row) => {
                const text = [row.number, row.title].filter((part) => part).join(' · ');
                return row.kind === 'ticket' ? (
                  <TextLink href={serviceTicketHash(row.id)}>{text}</TextLink>
                ) : (
                  text
                );
              },
            },
          ]}
        />
      )}
      <MoreButton pages={history} />
    </section>
  );
}
