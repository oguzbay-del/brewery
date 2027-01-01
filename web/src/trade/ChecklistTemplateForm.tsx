import { useCallback, useState } from 'react';
import { ApiError } from '../api/errors';
import { useTranslate } from '../i18n/useText';
import { Button, Checkbox, FieldGroup, NumberField, SelectField, TextField } from '../kit';
import { readAll } from './api';
import { AreaField } from './checklistParts';
import {
  createChecklistTemplate,
  listInstructions,
  updateChecklistTemplate,
  type ChecklistStep,
  type ChecklistTemplate,
  type NewChecklistTemplate,
} from './checklistsApi';
import { useLoad, useSubmit } from './hooks';
import { FormFrame, LoadState } from './parts';
import { NONE } from './references';
import { changedFields, invalid, optional, optionalNumber, withCurrent } from './support';

const KINDS = ['checkbox', 'number', 'choice', 'photo', 'signature'] as const;
const MAX_STEPS = 200;

interface StepDraft {
  key: number;
  kind: string;
  prompt: string;
  required: boolean;
  min: number;
  max: number;
  /** One option on each line. */
  options: string;
}

function draftOf(step: ChecklistStep, key: number): StepDraft {
  return {
    key,
    kind: step.kind,
    prompt: step.prompt,
    required: step.required ?? true,
    min: step.min_value ?? Number.NaN,
    max: step.max_value ?? Number.NaN,
    options: (step.options ?? []).join('\n'),
  };
}

function newStep(key: number): StepDraft {
  return draftOf({ kind: 'checkbox', prompt: '' } as ChecklistStep, key);
}

function stepOf(draft: StepDraft): ChecklistStep {
  const number = draft.kind === 'number';
  return {
    kind: draft.kind,
    prompt: draft.prompt.trim(),
    required: draft.required,
    min_value: number ? optionalNumber(draft.min) : null,
    max_value: number ? optionalNumber(draft.max) : null,
    options:
      draft.kind === 'choice'
        ? draft.options
            .split('\n')
            .map((option) => option.trim())
            .filter((option) => option)
        : [],
  };
}

function bodyOf(template: ChecklistTemplate): NewChecklistTemplate {
  return {
    code: template.code,
    name: template.name,
    description: template.description ?? null,
    instruction_id: template.instruction_id ?? null,
    active: template.active,
    steps: template.steps.map((step, index) => stepOf(draftOf(step, index))),
  };
}

/** E88: the template and its steps. The server checks the steps and the limits. */
export function ChecklistTemplateForm({
  workspaceId,
  template,
  onSaved,
  onCancel,
  onStale,
}: {
  workspaceId: string;
  /** `null` for a new template. */
  template: ChecklistTemplate | null;
  onSaved: (template: ChecklistTemplate) => void;
  onCancel: () => void;
  onStale: () => void;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [code, setCode] = useState(template?.code ?? '');
  const [name, setName] = useState(template?.name ?? '');
  const [description, setDescription] = useState(template?.description ?? '');
  const [instruction, setInstruction] = useState(template?.instruction_id ?? NONE);
  const [active, setActive] = useState(template?.active ?? true);
  const [steps, setSteps] = useState<StepDraft[]>(() =>
    template ? template.steps.map(draftOf) : [newStep(0)],
  );
  const instructions = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        readAll((cursor) => listInstructions(workspaceId, { limit: 200, cursor }, signal)),
      [workspaceId],
    ),
  );
  const rows = instructions.status === 'ready' ? instructions.data : [];

  const change = (key: number, next: Partial<StepDraft>) =>
    setSteps((now) => now.map((step) => (step.key === key ? { ...step, ...next } : step)));
  const move = (index: number, by: -1 | 1) =>
    setSteps((now) => {
      const next = [...now];
      const [step] = next.splice(index, 1);
      if (step) next.splice(index + by, 0, step);
      return next;
    });
  const send = () => {
    const body: NewChecklistTemplate = {
      code: code.trim(),
      name: name.trim(),
      description: optional(description),
      instruction_id: instruction === NONE ? null : instruction,
      active,
      steps: steps.map(stepOf),
    };
    void submit.save(
      () =>
        template
          ? updateChecklistTemplate(workspaceId, template, changedFields(bodyOf(template), body))
          : createChecklistTemplate(workspaceId, body, submit.keyFor(body)),
      onSaved,
      onStale,
    );
  };
  /** An error of one option belongs to the field that holds all options. */
  const optionsError = (index: number) => {
    const at = `/steps/${index}/options`;
    const issue =
      error instanceof ApiError
        ? error.errors.find((item) => item.field === at || item.field?.startsWith(`${at}/`))
        : undefined;
    if (!issue?.field) return {};
    return issue.code === 'duplicate'
      ? { isInvalid: true, errorMessage: t('ui.checklists.error_duplicate_option') }
      : invalid(error, issue.field, t);
  };
  return (
    <FormFrame
      title={t(template ? 'ui.checklists.template' : 'ui.checklists.new_template')}
      once={!template}
      submit={submit}
      onSubmit={send}
      onCancel={onCancel}
    >
      <TextField
        label={t('ui.checklists.code')}
        value={code}
        onChange={setCode}
        maxLength={100}
        isRequired
        {...invalid(error, '/code', t)}
      />
      <TextField
        label={t('ui.checklists.name')}
        value={name}
        onChange={setName}
        maxLength={200}
        isRequired
        {...invalid(error, '/name', t)}
      />
      <AreaField
        label={t('ui.checklists.description')}
        value={description}
        onChange={setDescription}
        maxLength={2000}
        rows={2}
        {...invalid(error, '/description', t)}
      />
      {instructions.status === 'error' ? (
        <LoadState load={instructions} />
      ) : (
        <SelectField
          label={t('ui.checklists.instruction')}
          value={instruction}
          onChange={setInstruction}
          options={withCurrent(
            [
              { value: NONE, label: t('ui.checklists.no_instruction') },
              ...rows
                .filter((row) => row.active)
                .map((row) => ({ value: row.id, label: `${row.code} · ${row.title}` })),
            ],
            instruction,
            rows.find((row) => row.id === instruction)?.title ?? t('ui.purchasing.selected_record'),
          )}
          {...invalid(error, '/instruction_id', t)}
        />
      )}
      {instruction !== NONE && <p className="trade-muted">{t('ui.checklists.instruction_hint')}</p>}
      <Checkbox label={t('ui.checklists.active')} isSelected={active} onChange={setActive} />
      <p className="trade-muted">{t('ui.checklists.steps_hint')}</p>
      {steps.map((step, index) => {
        const title = t('ui.checklists.step_named', { n: index + 1 });
        const field = (key: string) => invalid(error, `/steps/${index}/${key}`, t);
        return (
          <FieldGroup key={step.key} legend={title}>
            <AreaField
              label={t('ui.checklists.prompt')}
              value={step.prompt}
              onChange={(prompt) => change(step.key, { prompt })}
              maxLength={500}
              rows={2}
              isRequired
              {...field('prompt')}
            />
            <SelectField
              label={t('ui.checklists.kind')}
              value={step.kind}
              onChange={(kind) => change(step.key, { kind })}
              options={KINDS.map((kind) => ({
                value: kind,
                label: t(`ui.checklists.kind_${kind}`),
              }))}
              {...field('kind')}
            />
            {step.kind === 'number' && (
              <>
                <NumberField
                  label={t('ui.checklists.min_value')}
                  value={step.min}
                  onChange={(min) => change(step.key, { min })}
                  formatOptions={{ maximumFractionDigits: 10 }}
                  {...field('min_value')}
                />
                <NumberField
                  label={t('ui.checklists.max_value')}
                  value={step.max}
                  onChange={(max) => change(step.key, { max })}
                  formatOptions={{ maximumFractionDigits: 10 }}
                  {...field('max_value')}
                />
              </>
            )}
            {step.kind === 'choice' && (
              <AreaField
                label={t('ui.checklists.options')}
                value={step.options}
                onChange={(options) => change(step.key, { options })}
                maxLength={12_000}
                rows={4}
                isRequired
                {...optionsError(index)}
              />
            )}
            <Checkbox
              label={t('ui.checklists.required')}
              isSelected={step.required}
              onChange={(required) => change(step.key, { required })}
            />
            <div className="trade-actions">
              <Button
                variant="secondary"
                size="sm"
                isDisabled={index === 0}
                aria-label={`${t('ui.checklists.move_up')}: ${title}`}
                onPress={() => move(index, -1)}
              >
                {t('ui.checklists.move_up')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                isDisabled={index === steps.length - 1}
                aria-label={`${t('ui.checklists.move_down')}: ${title}`}
                onPress={() => move(index, 1)}
              >
                {t('ui.checklists.move_down')}
              </Button>
              {steps.length > 1 && (
                <Button
                  variant="secondary"
                  size="sm"
                  aria-label={`${t('ui.checklists.remove_step')}: ${title}`}
                  onPress={() => setSteps((now) => now.filter((other) => other.key !== step.key))}
                >
                  {t('ui.checklists.remove_step')}
                </Button>
              )}
            </div>
          </FieldGroup>
        );
      })}
      <div className="trade-actions">
        <Button
          variant="secondary"
          isDisabled={steps.length >= MAX_STEPS}
          onPress={() =>
            setSteps((now) => [...now, newStep(Math.max(...now.map((step) => step.key)) + 1)])
          }
        >
          {t('ui.checklists.add_step')}
        </Button>
      </div>
    </FormFrame>
  );
}
