import { useCallback, type ReactNode } from 'react';
import { formatDateTime } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Callout, StatusBadge } from '../kit';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { CHECKLIST_HISTORY_HASH, checklistTemplateHash } from '../shell/screenLinks';
import { plainNumber, stepLimits } from './checklistText';
import {
  getChecklistRun,
  getChecklistTemplate,
  listInstructionVersions,
  type ChecklistRun,
  type ChecklistRunStep,
} from './checklistsApi';
import { FileLink } from './files';
import { useLoad } from './hooks';
import { Facts, LoadState, RecordStatus, TradePage } from './parts';
import { usePeople } from './people';
import { RecordPhotos } from './RecordPhotos';
import type { TradeAccess, Translate } from './support';

/**
 * The text of the instruction version that the checklist used. The record has no id of the
 * instruction, so the template gives it. `null` when the template uses another one now.
 */
async function usedVersion(ws: string, run: ChecklistRun, signal: AbortSignal) {
  if (!run.instruction_version_id) return null;
  const template = await getChecklistTemplate(ws, run.template_id, signal);
  if (!template.instruction_id) return null;
  const versions = await listInstructionVersions(ws, template.instruction_id, signal);
  return versions.find((version) => version.id === run.instruction_version_id) ?? null;
}

function UsedInstruction({ workspaceId, run }: { workspaceId: string; run: ChecklistRun }) {
  const t = useTranslate();
  const version = useLoad(
    useCallback((signal: AbortSignal) => usedVersion(workspaceId, run, signal), [workspaceId, run]),
  );
  if (version.status !== 'ready') return <LoadState load={version} />;
  if (!version.data) return null;
  return (
    <section className="trade-section">
      <Heading level={2}>{t('ui.checklists.instruction')}</Heading>
      <p className="trade-text">{version.data.body}</p>
      <RecordPhotos
        workspaceId={workspaceId}
        recordKind="work_instruction_version"
        recordId={version.data.id}
        canAdd={false}
      />
    </section>
  );
}

function answerOf(step: ChecklistRunStep, workspaceId: string, t: Translate): ReactNode {
  if (step.checked != null) {
    return t(step.checked ? 'ui.checklists.done' : 'ui.checklists.not_done');
  }
  if (step.number != null) return plainNumber(step.number);
  if (step.text) return step.text;
  if (step.attachment_id) {
    return (
      <FileLink
        workspaceId={workspaceId}
        fileId={step.attachment_id}
        label={t('ui.checklists.photo', { step: step.prompt })}
      />
    );
  }
  return t('ui.checklists.no_answer');
}

/** E90: one filled checklist. It is a record: the web changes nothing in it. */
export function ChecklistRunScreen({
  workspaceId,
  runId,
  access,
}: {
  workspaceId: string;
  runId: string;
  access: TradeAccess;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const people = usePeople(workspaceId, access, t);
  const load = useLoad(
    useCallback(
      (signal: AbortSignal) => getChecklistRun(workspaceId, runId, signal),
      [workspaceId, runId],
    ),
  );
  const back = <TextLink href={CHECKLIST_HISTORY_HASH}>{t('ui.checklists.history')}</TextLink>;
  if (load.status !== 'ready') {
    return (
      <TradePage title={t('ui.checklists.checklist')} actions={back}>
        <LoadState load={load} />
      </TradePage>
    );
  }
  const run = load.data;
  return (
    <TradePage title={run.template_name} actions={back}>
      {run.deviation_suggested && <Callout tone="warning" title={t('ui.checklists.deviation')} />}
      <Facts
        fields={[
          [
            t('ui.checklists.status'),
            <RecordStatus key="status" of="checklist_run" status={run.status} />,
          ],
          [t('ui.checklists.subject'), run.subject],
          [
            t('ui.checklists.template'),
            <TextLink key="template" href={checklistTemplateHash(run.template_id)}>
              {run.template_name}
            </TextLink>,
          ],
          [
            t('ui.checklists.instruction'),
            run.instruction_version_no &&
              [
                run.instruction_title,
                t('ui.checklists.version_named', { n: run.instruction_version_no }),
              ]
                .filter((text) => text)
                .join(' · '),
          ],
          [
            t('ui.checklists.started_at'),
            `${formatDateTime(run.created_at, locale)} · ${people.name(run.created_by)}`,
          ],
          [
            t('ui.checklists.completed_at'),
            run.completed_at &&
              `${formatDateTime(run.completed_at, locale)} · ${people.name(run.completed_by)}`,
          ],
        ]}
      />
      <section className="trade-section">
        <Heading level={2}>{t('ui.checklists.answers')}</Heading>
        <List className="trade-lines">
          {run.steps.map((step) => (
            <ListItem key={step.id} className="trade-line">
              <strong>{`${step.position}. ${step.prompt}`}</strong>
              <span>{answerOf(step, workspaceId, t)}</span>
              {stepLimits(step, t) && <span>{stepLimits(step, t)}</span>}
              {step.deviation_suggested && (
                <StatusBadge tone="warning" label={t('ui.checklists.out_of_limits')} />
              )}
              {step.answered_at && (
                <span className="trade-muted">
                  {`${formatDateTime(step.answered_at, locale)} · ${people.name(step.answered_by)}`}
                </span>
              )}
            </ListItem>
          ))}
        </List>
      </section>
      <UsedInstruction workspaceId={workspaceId} run={run} />
    </TradePage>
  );
}
