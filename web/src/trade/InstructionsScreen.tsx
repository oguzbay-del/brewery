import { useCallback, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Button, DataTable, SearchField, StateView } from '../kit';
import { TextLink } from '../kit/Elements/Elements';
import { instructionHash, INSTRUCTIONS_HASH } from '../shell/screenLinks';
import { ChecklistLinks } from './checklistParts';
import { listInstructions } from './checklistsApi';
import { usePages } from './hooks';
import { InstructionForm } from './InstructionForm';
import { LoadState, MoreButton, TradePage } from './parts';
import type { TradeAccess } from './support';

/** E88: the work instructions by title. */
export function InstructionsScreen({
  workspaceId,
  access,
  onOpen,
}: {
  workspaceId: string;
  access: TradeAccess;
  onOpen: (instructionId: string) => void;
}) {
  const t = useTranslate();
  const [adding, setAdding] = useState(false);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const instructions = usePages(
    useCallback(
      (cursor: string | undefined, signal?: AbortSignal) =>
        listInstructions(workspaceId, { q, cursor }, signal),
      [workspaceId, q],
    ),
  );
  return (
    <TradePage
      title={t('ui.checklists.instructions')}
      actions={
        <>
          <ChecklistLinks current={INSTRUCTIONS_HASH} />
          {access.canWrite && access.can('checklists.manage') && !adding && (
            <Button onPress={() => setAdding(true)}>{t('ui.checklists.new_instruction')}</Button>
          )}
        </>
      }
    >
      {adding && (
        <InstructionForm
          workspaceId={workspaceId}
          instruction={null}
          onSaved={(instruction) => onOpen(instruction.id)}
          onCancel={() => setAdding(false)}
          onStale={() => setAdding(false)}
        />
      )}
      <SearchField
        label={t('ui.checklists.search_instructions')}
        clearLabel={t('ui.purchasing.clear')}
        value={text}
        onChange={setText}
        onSubmit={(value) => setQ(value.trim())}
        onClear={() => setQ('')}
      />
      {instructions.status !== 'ready' ? (
        <LoadState load={instructions} />
      ) : (
        <DataTable
          aria-label={t('ui.checklists.instructions')}
          rows={instructions.data}
          emptyState={<StateView kind="empty" title={t('ui.checklists.empty_instructions')} />}
          columns={[
            { id: 'code', header: t('ui.checklists.code'), render: (row) => row.code },
            {
              id: 'title',
              header: t('ui.checklists.instruction_title'),
              isRowHeader: true,
              render: (row) => <TextLink href={instructionHash(row.id)}>{row.title}</TextLink>,
            },
            {
              id: 'version',
              header: t('ui.checklists.approved_version'),
              render: (row) =>
                row.approved_version_no
                  ? t('ui.checklists.version_named', { n: row.approved_version_no })
                  : '—',
            },
            {
              id: 'active',
              header: t('ui.checklists.status'),
              render: (row) => t(row.active ? 'ui.checklists.active' : 'ui.checklists.inactive'),
            },
          ]}
        />
      )}
      <MoreButton pages={instructions} />
    </TradePage>
  );
}
