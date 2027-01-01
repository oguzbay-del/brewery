import { useCallback, useState } from 'react';
import { formatNumber } from '../i18n/numbers';
import { useTranslate } from '../i18n/useText';
import { DataTable, SearchField, StateView } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import {
  CHECKLIST_TEMPLATES_HASH,
  checklistTemplateHash,
  NEW_CHECKLIST_TEMPLATE_HASH,
} from '../shell/screenLinks';
import { ChecklistLinks } from './checklistParts';
import { listChecklistTemplates } from './checklistsApi';
import { usePages } from './hooks';
import { LoadState, MoreButton, TradePage } from './parts';
import type { TradeAccess } from './support';

/** E88: the checklist templates by name. */
export function ChecklistTemplatesScreen({
  workspaceId,
  access,
}: {
  workspaceId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const templates = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listChecklistTemplates(workspaceId, { q, cursor }, signal),
      [workspaceId, q],
    ),
  );
  return (
    <TradePage
      title={t('ui.checklists.title_templates')}
      actions={
        <>
          <ChecklistLinks current={CHECKLIST_TEMPLATES_HASH} />
          {access.canWrite && access.can('checklists.manage') && (
            <TextLink href={NEW_CHECKLIST_TEMPLATE_HASH}>
              {t('ui.checklists.new_template')}
            </TextLink>
          )}
        </>
      }
    >
      <SearchField
        label={t('ui.checklists.search')}
        clearLabel={t('ui.purchasing.clear')}
        value={text}
        onChange={setText}
        onSubmit={(value) => setQ(value.trim())}
        onClear={() => setQ('')}
      />
      {templates.status !== 'ready' ? (
        <LoadState load={templates} />
      ) : (
        <DataTable
          aria-label={t('ui.checklists.title_templates')}
          rows={templates.data}
          emptyState={<StateView kind="empty" title={t('ui.checklists.empty_templates')} />}
          columns={[
            { id: 'code', header: t('ui.checklists.code'), render: (row) => row.code },
            {
              id: 'name',
              header: t('ui.checklists.name'),
              isRowHeader: true,
              render: (row) => <TextLink href={checklistTemplateHash(row.id)}>{row.name}</TextLink>,
            },
            {
              id: 'steps',
              header: t('ui.checklists.step_count'),
              numeric: true,
              render: (row) => formatNumber(row.steps.length),
            },
            {
              id: 'active',
              header: t('ui.checklists.status'),
              render: (row) => t(row.active ? 'ui.checklists.active' : 'ui.checklists.inactive'),
            },
          ]}
        />
      )}
      <MoreButton pages={templates} />
    </TradePage>
  );
}
