import { useCallback, useState } from 'react';
import { formatDateTime } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Checkbox, DataTable, SelectField, StateView, StatusBadge } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { checklistRunHash, CHECKLIST_HISTORY_HASH } from '../shell/screenLinks';
import { readAll } from './api';
import { ChecklistLinks } from './checklistParts';
import { listChecklistRuns, listChecklistTemplates } from './checklistsApi';
import { useLoad, usePages } from './hooks';
import { LoadState, MoreButton, RecordStatus, TradePage } from './parts';
import { usePeople } from './people';
import { RUN_STATUSES, type TradeAccess } from './support';

const ALL = 'all';

/** E90: the filled checklists, newest first. Without the manage right the server gives the own ones. */
export function ChecklistHistoryScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const [status, setStatus] = useState(ALL);
  const [template, setTemplate] = useState(ALL);
  const [deviation, setDeviation] = useState(false);
  const templates = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        readAll((cursor) => listChecklistTemplates(workspaceId, { limit: 200, cursor }, signal)),
      [workspaceId],
    ),
  );
  const runs = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listChecklistRuns(
          workspaceId,
          {
            status: status === ALL ? undefined : status,
            template_id: template === ALL ? undefined : template,
            deviation: deviation || undefined,
            cursor,
          },
          signal,
        ),
      [workspaceId, status, template, deviation],
    ),
  );
  const names = templates.status === 'ready' ? templates.data : [];
  return (
    <TradePage
      title={t('ui.checklists.history')}
      actions={<ChecklistLinks current={CHECKLIST_HISTORY_HASH} />}
    >
      <div className="trade-filters">
        <SelectField
          label={t('ui.checklists.template')}
          value={template}
          onChange={setTemplate}
          options={[
            { value: ALL, label: t('ui.purchasing.all') },
            ...names.map((row) => ({ value: row.id, label: row.name })),
          ]}
        />
        <SelectField
          label={t('ui.checklists.status')}
          value={status}
          onChange={setStatus}
          options={[
            { value: ALL, label: t('ui.purchasing.all') },
            ...RUN_STATUSES.map((value) => ({
              value,
              label: t(`ui.checklist_run.status_${value}`),
            })),
          ]}
        />
        <Checkbox
          label={t('ui.checklists.only_deviation')}
          isSelected={deviation}
          onChange={setDeviation}
        />
      </div>
      {runs.status !== 'ready' ? (
        <LoadState load={runs} />
      ) : (
        <DataTable
          aria-label={t('ui.checklists.history')}
          rows={runs.data}
          emptyState={<StateView kind="empty" title={t('ui.checklists.empty_history')} />}
          columns={[
            {
              id: 'name',
              header: t('ui.checklists.checklist'),
              isRowHeader: true,
              render: (row) => (
                <TextLink href={checklistRunHash(row.id)}>
                  {[row.template_name, row.subject].filter((text) => text).join(' · ')}
                </TextLink>
              ),
            },
            {
              id: 'started',
              header: t('ui.checklists.started_at'),
              render: (row) => formatDateTime(row.created_at, locale),
            },
            {
              id: 'person',
              header: t('ui.checklists.started_by'),
              render: (row) => people.name(row.created_by),
            },
            {
              id: 'completed',
              header: t('ui.checklists.completed_at'),
              render: (row) => (row.completed_at ? formatDateTime(row.completed_at, locale) : '—'),
            },
            {
              id: 'status',
              header: t('ui.checklists.status'),
              render: (row) => (
                <>
                  <RecordStatus of="checklist_run" status={row.status} />{' '}
                  {row.deviation_suggested && (
                    <StatusBadge tone="warning" label={t('ui.checklists.out_of_limits')} />
                  )}
                </>
              ),
            },
          ]}
        />
      )}
      <MoreButton pages={runs} />
    </TradePage>
  );
}
