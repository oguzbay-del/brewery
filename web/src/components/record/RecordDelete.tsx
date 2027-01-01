import { useState } from 'react';
import { ApiError } from '../../api/errors';
import { useTranslate } from '../../i18n/useText';
import { Button } from '../../kit/Button/Button';
import { Dialog } from '../../kit/Dialog/Dialog';
import { TextLink } from '../../kit/Elements/Elements';
import { useModuleAccess } from '../../modules/ModulesProvider';
import { DATA_HASH } from '../../shell/screenLinks';
import './record.css';

/** 409 codes that a second try cannot solve; each has its own text. */
const BLOCKERS = ['vessel_occupied', 'has_finished_lots'] as const;

export interface RecordDeleteProps {
  /** The module of the record. A module that the user cannot write hides the action. */
  moduleId: string;
  name: string;
  /** What the deletion does; the dialog shows it. */
  body: string;
  remove: () => Promise<void>;
  onDeleted: () => void;
  /** The server has a newer version. The host reads the record again. */
  onStale: () => void;
}

/** Deletes one record after a confirmation. The host sends the record version in `If-Match`. */
export function RecordDelete({
  moduleId,
  name,
  body,
  remove,
  onDeleted,
  onStale,
}: RecordDeleteProps) {
  const t = useTranslate();
  const access = useModuleAccess(moduleId);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<
    'denied' | 'stale' | 'failed' | 'vessel_occupied' | 'has_finished_lots' | null
  >(null);

  if (access !== 'on' && access !== 'unknown') return null;

  function confirm(): void {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    remove()
      .then(onDeleted, (error: unknown) => {
        const status = error instanceof ApiError ? error.status : null;
        const blocked = BLOCKERS.find(
          (code) => error instanceof ApiError && error.errors.some((issue) => issue.code === code),
        );
        if (blocked) {
          setFailure(blocked);
        } else if (status === 409 || status === 412) {
          setFailure('stale');
          onStale();
        } else {
          setFailure(status === 403 ? 'denied' : 'failed');
        }
      })
      .finally(() => setBusy(false));
  }

  return (
    <div className="record-action">
      <Button
        variant="secondary"
        isDisabled={busy}
        aria-label={t('ui.record.delete_label', { name })}
        onPress={() => setOpen(true)}
      >
        {t('ui.record.delete')}
      </Button>
      <Dialog
        variant="confirmation"
        isOpen={open}
        onOpenChange={setOpen}
        title={t('ui.record.delete_title', { name })}
        confirmLabel={t('ui.record.delete')}
        cancelLabel={t('ui.record.cancel')}
        onConfirm={confirm}
      >
        {body}
      </Dialog>
      {failure && (
        <p role="alert" className="record-action__error">
          {t(`ui.record.delete_${failure}`)}
        </p>
      )}
    </div>
  );
}

/** Says that a record was deleted, with a link to Settings > Data, where it can come back. */
export function DeletedNotice({ name }: { name: string }) {
  const t = useTranslate();
  return (
    <p role="status">
      {t('ui.record.deleted', { name })}{' '}
      <TextLink href={DATA_HASH}>{t('ui.record.open_deleted')}</TextLink>
    </p>
  );
}
