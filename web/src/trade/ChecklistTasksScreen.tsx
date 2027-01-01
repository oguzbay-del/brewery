import { useCallback, useState } from 'react';
import { formatDateTime } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import {
  Button,
  Callout,
  DataTable,
  SelectField,
  StateView,
  StatusBadge,
  type DataTableColumn,
} from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { checklistRunHash, CHECKLIST_TASKS_HASH } from '../shell/screenLinks';
import { ChecklistLinks } from './checklistParts';
import { cancelChecklistTask, listChecklistTasks, type ChecklistTask } from './checklistsApi';
import { usePages } from './hooks';
import { LoadState, MoreButton, ReasonForm, RecordStatus, StaleDraft, TradePage } from './parts';
import { usePeople } from './people';
import type { TradeAccess } from './support';

const STATUSES = ['open', 'done', 'cancelled'] as const;

function taskName(task: ChecklistTask): string {
  return [task.template_name, task.subject].filter((text) => text).join(' · ');
}

/** The tasks that the triggers opened (E88, E90), the oldest first. The lists are filled on the iPad or iPhone (E89). */
export function ChecklistTasksScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const [status, setStatus] = useState<string>('open');
  const [open, setOpen] = useState<ChecklistTask | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const tasks = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listChecklistTasks(
          workspaceId,
          // The open tasks: late ones first. The closed ones: the newest first.
          { status, sort: status === 'open' ? 'due_at' : '-due_at', cursor },
          signal,
        ),
      [workspaceId, status],
    ),
  );
  const manages = access.can('checklists.manage');
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) tasks.reload();
  };
  const columns: DataTableColumn<ChecklistTask>[] = [
    {
      id: 'name',
      header: t('ui.checklists.checklist'),
      isRowHeader: true,
      // Without the manage right a started list is open only to the person who started it.
      render: (row) =>
        row.run_id && (manages || (row.completed_by && row.completed_by === access.userId)) ? (
          <TextLink href={checklistRunHash(row.run_id)}>{taskName(row)}</TextLink>
        ) : (
          taskName(row)
        ),
    },
    {
      id: 'due',
      header: t('ui.checklists.due'),
      render: (row) => (
        <>
          {formatDateTime(row.due_at, locale)}{' '}
          {row.overdue && <StatusBadge tone="error" label={t('ui.checklists.overdue')} />}
        </>
      ),
    },
    {
      id: 'person',
      header: t('ui.checklists.assignee'),
      render: (row) =>
        row.assigned_to ? people.name(row.assigned_to) : t('ui.checklists.anybody'),
    },
    {
      id: 'status',
      header: t('ui.checklists.status'),
      render: (row) => (
        <RecordStatus
          of="checklist_task"
          status={row.status === 'open' && row.run_id ? 'started' : row.status}
        />
      ),
    },
  ];
  if (manages && access.canWrite && status === 'open') {
    columns.push({
      id: 'actions',
      header: t('ui.purchasing.actions'),
      render: (row) =>
        !row.run_id && (
          <Button
            variant="secondary"
            size="sm"
            isDisabled={open !== null}
            aria-label={t('ui.checklists.cancel_task_named', { name: taskName(row) })}
            onPress={() => {
              setNotice(null);
              setOpen(row);
            }}
          >
            {t('ui.checklists.cancel_task')}
          </Button>
        ),
    });
  }
  return (
    <TradePage
      title={t('ui.checklists.tasks_title')}
      description={t('ui.checklists.fill_hint')}
      actions={<ChecklistLinks current={CHECKLIST_TASKS_HASH} />}
    >
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {open && (
        <ReasonForm
          key={open.id}
          title={t('ui.checklists.cancel_task_named', { name: taskName(open) })}
          hint={t('ui.checklists.cancel_hint')}
          write={() => cancelChecklistTask(workspaceId, open)}
          onDone={() => close('saved')}
          onStale={() => setNotice('stale')}
          onCancel={() => close(null, notice === 'stale')}
        />
      )}
      <SelectField
        label={t('ui.checklists.status')}
        value={status}
        onChange={(value) => {
          close(null);
          setStatus(value);
        }}
        options={STATUSES.map((value) => ({
          value,
          label: t(`ui.checklist_task.status_${value}`),
        }))}
      />
      {tasks.status !== 'ready' ? (
        <LoadState load={tasks} />
      ) : (
        <DataTable
          aria-label={t('ui.checklists.tasks_title')}
          rows={tasks.data}
          emptyState={<StateView kind="empty" title={t('ui.checklists.empty_tasks')} />}
          columns={columns}
        />
      )}
      <MoreButton pages={tasks} />
    </TradePage>
  );
}
