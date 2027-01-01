import { useState } from 'react';
import { useTranslate } from '../i18n/useText';
import { Checkbox, TextField } from '../kit';
import { AreaField } from './checklistParts';
import {
  createDraft,
  createInstruction,
  updateDraft,
  updateInstruction,
  type InstructionVersion,
  type WorkInstruction,
} from './checklistsApi';
import { useSubmit } from './hooks';
import { FormFrame } from './parts';
import { changedFields, invalid, optional } from './support';

const MAX_TEXT = 20_000;

interface FormProps<T> {
  workspaceId: string;
  onSaved: (value: T) => void;
  onCancel: () => void;
  onStale: () => void;
}

/** The card of an instruction. A new one also has the text of its first draft. */
export function InstructionForm({
  workspaceId,
  instruction,
  onSaved,
  onCancel,
  onStale,
}: FormProps<WorkInstruction> & { instruction: WorkInstruction | null }) {
  const t = useTranslate();
  const submit = useSubmit();
  const { error } = submit;
  const [code, setCode] = useState(instruction?.code ?? '');
  const [title, setTitle] = useState(instruction?.title ?? '');
  const [description, setDescription] = useState(instruction?.description ?? '');
  const [active, setActive] = useState(instruction?.active ?? true);
  const [text, setText] = useState('');
  const send = () => {
    const card = { code: code.trim(), title: title.trim(), description: optional(description) };
    const write = () => {
      if (instruction) {
        const { code, title, description, active: before } = instruction;
        return updateInstruction(
          workspaceId,
          instruction,
          changedFields({ code, title, description, active: before }, { ...card, active }),
        );
      }
      const body = { ...card, body: text };
      return createInstruction(workspaceId, body, submit.keyFor(body));
    };
    void submit.save(write, onSaved, onStale);
  };
  return (
    <FormFrame
      title={t(instruction ? 'ui.checklists.instruction' : 'ui.checklists.new_instruction')}
      once={!instruction}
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
        label={t('ui.checklists.instruction_title')}
        value={title}
        onChange={setTitle}
        maxLength={200}
        isRequired
        {...invalid(error, '/title', t)}
      />
      <AreaField
        label={t('ui.checklists.description')}
        value={description}
        onChange={setDescription}
        maxLength={2000}
        rows={2}
        {...invalid(error, '/description', t)}
      />
      {instruction ? (
        <Checkbox label={t('ui.checklists.active')} isSelected={active} onChange={setActive} />
      ) : (
        <AreaField
          label={t('ui.checklists.instruction_text')}
          value={text}
          onChange={setText}
          maxLength={MAX_TEXT}
          rows={12}
          isRequired
          {...invalid(error, '/body', t)}
        />
      )}
    </FormFrame>
  );
}

/** The text of a draft: a new version, or the change of the draft. */
export function DraftForm({
  workspaceId,
  instructionId,
  draft,
  initialText,
  onSaved,
  onCancel,
  onStale,
}: FormProps<InstructionVersion> & {
  instructionId: string;
  /** `null` for a new version. */
  draft: InstructionVersion | null;
  initialText: string;
}) {
  const t = useTranslate();
  const submit = useSubmit();
  const [text, setText] = useState(initialText);
  return (
    <FormFrame
      title={t(draft ? 'ui.checklists.edit_draft' : 'ui.checklists.new_draft')}
      once={!draft}
      submit={submit}
      onSubmit={() =>
        void submit.save(
          () =>
            draft
              ? updateDraft(workspaceId, draft, text)
              : createDraft(workspaceId, instructionId, text, submit.keyFor(text)),
          onSaved,
          onStale,
        )
      }
      onCancel={onCancel}
    >
      <AreaField
        label={t('ui.checklists.instruction_text')}
        value={text}
        onChange={setText}
        maxLength={MAX_TEXT}
        rows={12}
        isRequired
        {...invalid(submit.error, '/body', t)}
      />
    </FormFrame>
  );
}
