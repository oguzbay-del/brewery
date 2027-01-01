import { useCallback, useState } from 'react';
import { formatDateTime } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, Callout } from '../kit';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { INSTRUCTIONS_HASH } from '../shell/screenLinks';
import {
  getInstruction,
  listInstructionVersions,
  stepVersion,
  type InstructionVersion,
} from './checklistsApi';
import { useLoad } from './hooks';
import { DraftForm, InstructionForm } from './InstructionForm';
import { Facts, LoadState, ReasonForm, RecordStatus, StaleDraft, TradePage } from './parts';
import { usePeople } from './people';
import { RecordPhotos } from './RecordPhotos';
import type { TradeAccess } from './support';

type Open =
  | { action: 'card' }
  | { action: 'new' }
  | { action: 'draft' | 'approve' | 'archive'; version: InstructionVersion };

/** E88: one instruction with its versions. Only a draft changes its text and its photos. */
export function InstructionScreen({
  workspaceId,
  instructionId,
  access,
}: {
  workspaceId: string;
  instructionId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const [open, setOpen] = useState<Open | null>(null);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const load = useLoad(
    useCallback(
      async (signal: AbortSignal) => {
        const [instruction, versions] = await Promise.all([
          getInstruction(workspaceId, instructionId, signal),
          listInstructionVersions(workspaceId, instructionId, signal),
        ]);
        return { instruction, versions };
      },
      [workspaceId, instructionId],
    ),
  );
  const back = <TextLink href={INSTRUCTIONS_HASH}>{t('ui.checklists.instructions')}</TextLink>;
  if (load.status !== 'ready') {
    return (
      <TradePage title={t('ui.checklists.instruction')} actions={back}>
        <LoadState load={load} />
      </TradePage>
    );
  }
  const { instruction, versions } = load.data;
  const manages = access.canWrite && access.can('checklists.manage');
  const close = (next: 'saved' | null, reload = next !== null) => {
    setOpen(null);
    setNotice(next);
    if (reload) load.reload();
  };
  const start = (next: Open) => {
    setNotice(null);
    setOpen(next);
  };
  const form = {
    workspaceId,
    onSaved: () => close('saved'),
    onCancel: () => close(null, notice === 'stale'),
    onStale: () => setNotice('stale'),
  };
  const openForm = () => {
    if (!open) return null;
    if (open.action === 'card') return <InstructionForm {...form} instruction={instruction} />;
    if (open.action === 'new' || open.action === 'draft') {
      const draft = open.action === 'draft' ? open.version : null;
      return (
        <DraftForm
          {...form}
          instructionId={instructionId}
          draft={draft}
          // A new version starts from the newest text.
          initialText={(draft ?? versions[0])?.body ?? ''}
        />
      );
    }
    const { action, version } = open;
    return (
      <ReasonForm
        title={`${t(`ui.checklists.${action}`)}: ${t('ui.checklists.version_named', { n: version.version_no })}`}
        hint={t(`ui.checklists.${action}_hint`)}
        write={() => stepVersion(workspaceId, version, action)}
        onDone={form.onSaved}
        onStale={form.onStale}
        onCancel={form.onCancel}
      />
    );
  };
  return (
    <TradePage title={instruction.title} actions={back}>
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {openForm()}
      {manages && !open && (
        <div className="trade-actions">
          <Button variant="secondary" onPress={() => start({ action: 'card' })}>
            {t('ui.purchasing.edit')}
          </Button>
          {!versions.some((version) => version.status === 'draft') && (
            <Button variant="secondary" onPress={() => start({ action: 'new' })}>
              {t('ui.checklists.new_draft')}
            </Button>
          )}
        </div>
      )}
      {open?.action !== 'card' && (
        <Facts
          fields={[
            [t('ui.checklists.code'), instruction.code],
            [t('ui.checklists.description'), instruction.description],
            [
              t('ui.checklists.status'),
              t(instruction.active ? 'ui.checklists.active' : 'ui.checklists.inactive'),
            ],
          ]}
        />
      )}
      <section className="trade-section">
        <Heading level={2}>{t('ui.checklists.versions')}</Heading>
        <List className="trade-cards">
          {versions.map((version) => (
            <ListItem key={version.id} className="trade-card">
              <div className="trade-card__header">
                <Heading level={3}>
                  {t('ui.checklists.version_named', { n: version.version_no })}
                </Heading>
                <RecordStatus of="instruction_version" status={version.status} />
              </div>
              {version.approved_at && (
                <p className="trade-muted">
                  {`${t('ui.checklists.approved_at')}: ${formatDateTime(version.approved_at, locale)} · ${people.name(version.approved_by)}`}
                </p>
              )}
              <p className="trade-text">{version.body}</p>
              <RecordPhotos
                workspaceId={workspaceId}
                recordKind="work_instruction_version"
                recordId={version.id}
                canAdd={manages && version.status === 'draft'}
              />
              {manages && !open && version.status !== 'archived' && (
                <div className="trade-actions">
                  {version.status === 'draft' ? (
                    <>
                      <Button onPress={() => start({ action: 'approve', version })}>
                        {t('ui.checklists.approve')}
                      </Button>
                      <Button
                        variant="secondary"
                        onPress={() => start({ action: 'draft', version })}
                      >
                        {t('ui.checklists.edit_draft')}
                      </Button>
                    </>
                  ) : (
                    <Button
                      variant="secondary"
                      onPress={() => start({ action: 'archive', version })}
                    >
                      {t('ui.checklists.archive')}
                    </Button>
                  )}
                </div>
              )}
            </ListItem>
          ))}
        </List>
      </section>
    </TradePage>
  );
}
