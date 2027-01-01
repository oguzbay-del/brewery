import { useCallback, useState } from 'react';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { DataTable, SelectField, StateView } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { complaintsHash } from '../shell/screenLinks';
import { getComplaintReport, type ComplaintReportRow } from './api';
import { useLoad } from './hooks';
import { DayField, LoadState, TradePage } from './parts';

const GROUPS = ['kind', 'product', 'lot', 'customer'] as const;

/** E85: the number of complaints and the time to close them, by kind, product, lot or customer. */
export function ComplaintReportScreen({ workspaceId }: { workspaceId: string }) {
  const t = useTranslate();
  const [group, setGroup] = useState<string>('kind');
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');
  const report = useLoad(
    useCallback(
      async (signal: AbortSignal) => ({
        group,
        rows: await getComplaintReport(workspaceId, { group_by: group, from, until }, signal),
      }),
      [workspaceId, group, from, until],
    ),
  );
  const nameOf = (row: ComplaintReportRow, by: string) => {
    if (row.key == null) return t('ui.complaint.unknown');
    if (by === 'kind') return t(`ui.complaint.kind_${row.key}`);
    return (
      row.label ?? t(by === 'customer' ? 'ui.complaint.customer_hidden' : 'ui.complaint.unknown')
    );
  };
  return (
    <TradePage
      title={t('ui.complaint.report')}
      actions={<TextLink href={complaintsHash()}>{t('ui.complaint.title')}</TextLink>}
    >
      <div className="trade-filters">
        <SelectField
          label={t('ui.complaint.group_by')}
          value={group}
          onChange={setGroup}
          options={GROUPS.map((value) => ({ value, label: t(`ui.complaint.group_${value}`) }))}
        />
        <DayField label={t('ui.complaint.from')} value={from} onChange={setFrom} />
        <DayField label={t('ui.complaint.until')} value={until} onChange={setUntil} />
      </div>
      {report.status !== 'ready' ? (
        <LoadState load={report} />
      ) : (
        <DataTable
          aria-label={t('ui.complaint.report')}
          rows={report.data.rows.map((row) => ({ ...row, id: row.key ?? 'unknown' }))}
          emptyState={<StateView kind="empty" title={t('ui.complaint.empty')} />}
          columns={[
            {
              id: 'name',
              header: t(`ui.complaint.group_${report.data.group}`),
              isRowHeader: true,
              render: (row) => nameOf(row, report.data.group),
            },
            {
              id: 'total',
              header: t('ui.complaint.total'),
              numeric: true,
              render: (row) => formatNumber(row.total),
            },
            {
              id: 'open',
              header: t('ui.complaint.open'),
              numeric: true,
              render: (row) => formatNumber(row.open),
            },
            {
              id: 'hours',
              header: t('ui.complaint.mean_hours'),
              numeric: true,
              render: (row) =>
                row.mean_resolution_hours == null
                  ? '—'
                  : formatNumber(row.mean_resolution_hours, { maximumFractionDigits: 1 }),
            },
          ]}
        />
      )}
    </TradePage>
  );
}
