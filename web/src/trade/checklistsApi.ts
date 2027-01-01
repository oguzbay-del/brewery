import { apiFetch } from '../api/client';
import {
  create,
  patch,
  path,
  readAll,
  step,
  withQuery,
  type Page,
  type Query,
  type Schemas,
} from './api';

export type ChecklistTemplate = Schemas['ChecklistTemplate'];
export type NewChecklistTemplate = Schemas['NewChecklistTemplate'];
export type ChecklistStep = Schemas['ChecklistStep'];
export type ChecklistTrigger = Schemas['ChecklistTrigger'];
export type NewChecklistTrigger = Schemas['NewChecklistTrigger'];
export type ChecklistTask = Schemas['ChecklistTask'];
export type ChecklistRun = Schemas['ChecklistRun'];
export type ChecklistRunStep = Schemas['ChecklistRunStep'];
export type WorkInstruction = Schemas['WorkInstruction'];
export type NewWorkInstruction = Schemas['NewWorkInstruction'];
export type InstructionVersion = Schemas['InstructionVersion'];

// --- templates and triggers ------------------------------------------------------------------

export function listChecklistTemplates(
  ws: string,
  query: Query<'checklisttemplate_list'>,
  signal?: AbortSignal,
) {
  return apiFetch<Page<ChecklistTemplate>>(withQuery(path(ws, 'checklist-templates'), query), {
    signal,
  });
}

export function getChecklistTemplate(ws: string, id: string, signal?: AbortSignal) {
  return apiFetch<ChecklistTemplate>(path(ws, 'checklist-templates', id), { signal });
}

export function createChecklistTemplate(ws: string, body: NewChecklistTemplate, key: string) {
  return create<ChecklistTemplate>(path(ws, 'checklist-templates'), body, key);
}

export function updateChecklistTemplate(
  ws: string,
  before: ChecklistTemplate,
  body: Partial<NewChecklistTemplate>,
) {
  return patch<ChecklistTemplate>(path(ws, 'checklist-templates', before.id), body, before.version);
}

export function listTriggers(ws: string, templateId: string, signal?: AbortSignal) {
  return readAll((cursor) =>
    apiFetch<Page<ChecklistTrigger>>(
      withQuery(path(ws, 'checklist-triggers'), { template_id: templateId, limit: 200, cursor }),
      { signal },
    ),
  );
}

export function createTrigger(ws: string, body: NewChecklistTrigger, key: string) {
  return create<ChecklistTrigger>(path(ws, 'checklist-triggers'), body, key);
}

export function updateTrigger(
  ws: string,
  before: ChecklistTrigger,
  body: Partial<NewChecklistTrigger>,
) {
  return patch<ChecklistTrigger>(path(ws, 'checklist-triggers', before.id), body, before.version);
}

// --- work instructions -------------------------------------------------------------------------

export function listInstructions(
  ws: string,
  query: Query<'workinstruction_list'>,
  signal?: AbortSignal,
) {
  return apiFetch<Page<WorkInstruction>>(withQuery(path(ws, 'work-instructions'), query), {
    signal,
  });
}

export function getInstruction(ws: string, id: string, signal?: AbortSignal) {
  return apiFetch<WorkInstruction>(path(ws, 'work-instructions', id), { signal });
}

export function createInstruction(ws: string, body: NewWorkInstruction, key: string) {
  return create<WorkInstruction>(path(ws, 'work-instructions'), body, key);
}

export function updateInstruction(
  ws: string,
  before: WorkInstruction,
  body: Partial<Pick<WorkInstruction, 'code' | 'title' | 'description' | 'active'>>,
) {
  return patch<WorkInstruction>(path(ws, 'work-instructions', before.id), body, before.version);
}

/** Newest first. The server leaves the draft out for a user without `checklists.manage`. */
export async function listInstructionVersions(ws: string, id: string, signal?: AbortSignal) {
  const url = path(ws, 'work-instructions', id, 'versions');
  return (await apiFetch<Schemas['InstructionVersionList']>(url, { signal })).items;
}

export function createDraft(ws: string, instructionId: string, body: string, key: string) {
  const url = path(ws, 'work-instructions', instructionId, 'versions');
  return create<InstructionVersion>(url, { body }, key);
}

export function updateDraft(ws: string, before: InstructionVersion, body: string) {
  const url = path(ws, 'work-instructions', before.instruction_id, 'versions', before.id);
  return patch<InstructionVersion>(url, { body }, before.version);
}

export function stepVersion(ws: string, before: InstructionVersion, action: 'approve' | 'archive') {
  const url = path(ws, 'work-instructions', before.instruction_id, 'versions', before.id, 'status');
  return step<InstructionVersion>(url, before.version, { action });
}

// --- tasks and filled checklists -----------------------------------------------------------------

export function listChecklistTasks(
  ws: string,
  query: Query<'checklisttask_list'>,
  signal?: AbortSignal,
) {
  return apiFetch<Page<ChecklistTask>>(withQuery(path(ws, 'checklist-tasks'), query), { signal });
}

export function cancelChecklistTask(ws: string, before: ChecklistTask) {
  const url = path(ws, 'checklist-tasks', before.id, 'status');
  return step<ChecklistTask>(url, before.version, { action: 'cancel' });
}

export function listChecklistRuns(
  ws: string,
  query: Query<'checklistrun_list'>,
  signal?: AbortSignal,
) {
  return apiFetch<Page<ChecklistRun>>(withQuery(path(ws, 'checklist-runs'), query), { signal });
}

export function getChecklistRun(ws: string, id: string, signal?: AbortSignal) {
  return apiFetch<ChecklistRun>(path(ws, 'checklist-runs', id), { signal });
}
