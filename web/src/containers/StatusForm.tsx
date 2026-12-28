import { useId, useState } from 'react';
import { ApiError } from '../api/errors';
import { resolveLocale } from '../i18n/catalog';
import { useTranslate } from '../i18n/useText';
import { ModuleWriteButton } from '../modules/ModuleGate';
import { changeStatus, setContainerStatus, type Container } from './api';
import { Input, Label, Option, SelectBox } from '../kit/Elements/Elements';

/** `filled` needs a packaging run, and `retired` has its own form. */
const TARGETS = ['clean', 'out', 'dirty', 'maintenance'] as const;

const TEXTS = {
  en: {
    status: 'New status',
    submit: 'Change status',
    done: 'The status is changed.',
    forbidden: 'You do not have permission to change the status.',
  },
  tr: {
    status: 'Yeni durum',
    submit: 'Durumu değiştir',
    done: 'Durum değiştirildi.',
    forbidden: 'Durumu değiştirme yetkiniz yok.',
  },
};

/**
 * Changes the status of a container. After a scan the server finds the container by the scanned
 * code. Without a code (the detail view) the request names the container.
 */
export function StatusForm({
  workspaceId,
  code,
  container,
  onDone,
}: {
  workspaceId: string;
  code?: string;
  container: Container;
  onDone: (container: Container) => void;
}) {
  const t = useTranslate();
  const texts = resolveLocale().toLowerCase().startsWith('tr') ? TEXTS.tr : TEXTS.en;
  const statusId = useId();
  const noteId = useId();
  const options = TARGETS.filter((status) => status !== container.status);
  const [status, setStatus] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'done' | 'forbidden' | 'error' | null>(null);

  if (container.status === 'retired') return null;

  // The present status leaves the list after a change, so the selection can be stale.
  const selected = options.find((option) => option === status) ?? options[0];

  const change = (): void => {
    if (busy || !selected) return;
    setBusy(true);
    setResult(null);
    const text = note.trim();
    const body = { status: selected, ...(text ? { note: text } : {}) };
    const request =
      code === undefined
        ? setContainerStatus(workspaceId, container.id, body)
        : changeStatus(workspaceId, { code, ...body });
    request
      .then(
        (changed) => {
          setNote('');
          setResult('done');
          onDone(changed);
        },
        (cause: unknown) => {
          setResult(cause instanceof ApiError && cause.status === 403 ? 'forbidden' : 'error');
        },
      )
      .finally(() => setBusy(false));
  };

  return (
    <div className="containers__status-form">
      <Label htmlFor={statusId}>{texts.status}</Label>
      <SelectBox
        id={statusId}
        value={selected}
        disabled={busy}
        onChange={(event) => setStatus(event.target.value)}
      >
        {options.map((option) => (
          <Option key={option} value={option}>
            {t(`ui.containers.status_${option}`)}
          </Option>
        ))}
      </SelectBox>
      <Label htmlFor={noteId}>{t('ui.containers.col_note')}</Label>
      <Input
        id={noteId}
        value={note}
        maxLength={2000}
        disabled={busy}
        onChange={(event) => setNote(event.target.value)}
      />
      <ModuleWriteButton moduleId="production" onClick={change}>
        {texts.submit}
      </ModuleWriteButton>
      {result === 'done' && <p role="status">{texts.done}</p>}
      {result === 'forbidden' && <p role="alert">{texts.forbidden}</p>}
      {result === 'error' && <p role="alert">{t('ui.containers.action_error')}</p>}
    </div>
  );
}
