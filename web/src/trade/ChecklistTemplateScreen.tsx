import { useCallback, useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Button, Callout } from '../kit';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { CHECKLIST_TEMPLATES_HASH, instructionHash } from '../shell/screenLinks';
import { stepLimits } from './checklistText';
import { getChecklistTemplate } from './checklistsApi';
import { ChecklistTemplateForm } from './ChecklistTemplateForm';
import { ChecklistTriggers } from './ChecklistTriggers';
import { useLoad } from './hooks';
import { Facts, LoadState, StaleDraft, TradePage } from './parts';
import type { TradeAccess } from './support';

/** E88: one template with its steps and its triggers. */
export function ChecklistTemplateScreen({
  workspaceId,
  templateId,
  access,
}: {
  workspaceId: string;
  templateId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const [editing, setEditing] = useState(false);
  const [notice, setNotice] = useState<'saved' | 'stale' | null>(null);
  const load = useLoad(
    useCallback(
      (signal: AbortSignal) => getChecklistTemplate(workspaceId, templateId, signal),
      [workspaceId, templateId],
    ),
  );
  const back = (
    <TextLink href={CHECKLIST_TEMPLATES_HASH}>{t('ui.checklists.title_templates')}</TextLink>
  );
  if (load.status !== 'ready') {
    return (
      <TradePage title={t('ui.checklists.template')} actions={back}>
        <LoadState load={load} />
      </TradePage>
    );
  }
  const template = load.data;
  const close = (next: 'saved' | null, reload = next !== null) => {
    setEditing(false);
    setNotice(next);
    if (reload) load.reload();
  };
  return (
    <TradePage
      title={template.name}
      actions={
        <>
          {back}
          {access.canWrite && access.can('checklists.manage') && !editing && (
            <Button
              onPress={() => {
                setNotice(null);
                setEditing(true);
              }}
            >
              {t('ui.purchasing.edit')}
            </Button>
          )}
        </>
      }
    >
      {notice === 'saved' && <Callout tone="success" title={t('ui.purchasing.saved')} />}
      {notice === 'stale' && <StaleDraft onLoad={() => close(null, true)} />}
      {editing ? (
        <ChecklistTemplateForm
          workspaceId={workspaceId}
          template={template}
          onSaved={() => close('saved')}
          onCancel={() => close(null, notice === 'stale')}
          onStale={() => setNotice('stale')}
        />
      ) : (
        <>
          <Facts
            fields={[
              [t('ui.checklists.code'), template.code],
              [t('ui.checklists.description'), template.description],
              [
                t('ui.checklists.instruction'),
                template.instruction_id && (
                  <TextLink key="instruction" href={instructionHash(template.instruction_id)}>
                    {t('ui.checklists.instruction_open')}
                  </TextLink>
                ),
              ],
              [
                t('ui.checklists.status'),
                t(template.active ? 'ui.checklists.active' : 'ui.checklists.inactive'),
              ],
            ]}
          />
          <section className="trade-section">
            <Heading level={2}>{t('ui.checklists.step_count')}</Heading>
            <List className="trade-lines">
              {template.steps.map((step, index) => (
                <ListItem key={index} className="trade-line">
                  <strong>{`${index + 1}. ${step.prompt}`}</strong>
                  <span>{t(`ui.checklists.kind_${step.kind}`)}</span>
                  {step.required && <span>{t('ui.checklists.required')}</span>}
                  {stepLimits(step, t) && <span>{stepLimits(step, t)}</span>}
                  {step.kind === 'choice' && <span>{step.options?.join(', ')}</span>}
                </ListItem>
              ))}
            </List>
          </section>
        </>
      )}
      <ChecklistTriggers workspaceId={workspaceId} templateId={templateId} access={access} />
    </TradePage>
  );
}
