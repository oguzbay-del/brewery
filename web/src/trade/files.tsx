import { useId, useRef, useState } from 'react';
import { newUuid } from '../api/client';
import { completeAttachment, createAttachment, PHOTO_TYPES } from '../batches/batchActionsApi';
import { fileIssue, mediaType, putFile, sha256Hex, type FileIssue } from '../files/upload';
import { useTranslate } from '../i18n/useText';
import { Button, Callout } from '../kit';
import { Input, Label, TextLink } from '../kit/Elements/Elements';
import { getPhotoLink } from './api';
import { WriteError } from './parts';

/** Sends one picture to a record, and offers the same file again after a failure. */
export function PhotoInput({
  workspaceId,
  recordKind,
  recordId,
  label,
  onUploaded,
}: {
  workspaceId: string;
  recordKind: string;
  recordId: string;
  label: string;
  onUploaded: (attachmentId: string) => void;
}) {
  const t = useTranslate();
  const inputId = useId();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<FileIssue | null>(null);
  const [failed, setFailed] = useState<{ error: unknown; file: File } | null>(null);
  // One key for each file, so that a second try makes no second record. The same key gives the
  // same upload link again, so a new key is necessary after that link expires.
  const keys = useRef(new WeakMap<File, { value: string; expiresAt?: number }>());
  const upload = async (file: File) => {
    const issue = fileIssue(file, PHOTO_TYPES);
    setFailed(null);
    setRefused(issue);
    if (issue) return;
    setBusy(true);
    let key = keys.current.get(file);
    if (!key || (key.expiresAt !== undefined && key.expiresAt <= Date.now())) {
      key = { value: newUuid() };
      keys.current.set(file, key);
    }
    try {
      const created = await createAttachment(
        workspaceId,
        {
          kind: 'photo',
          record_kind: recordKind,
          record_id: recordId,
          content_type: mediaType(file),
          sha256: await sha256Hex(file),
          size_bytes: file.size,
        },
        key.value,
      );
      key.expiresAt = Date.parse(created.upload.expires_at);
      await putFile(created.upload, file, () => undefined);
      await completeAttachment(workspaceId, created.attachment.id);
      onUploaded(created.attachment.id);
    } catch (error) {
      setFailed({ error, file });
    } finally {
      setBusy(false);
    }
  };
  const retry = failed?.file;
  return (
    <>
      {refused && (
        <Callout
          tone="error"
          role="alert"
          title={t(
            refused === 'type' ? 'ui.complaint.photo_type_error' : 'ui.complaint.photo_size_error',
          )}
        />
      )}
      {failed && <WriteError error={failed.error} />}
      <div className="trade-actions">
        {retry && !busy && (
          <Button variant="secondary" onPress={() => void upload(retry)}>
            {t('ui.purchasing.retry')}
          </Button>
        )}
        <Label htmlFor={inputId}>{label}</Label>
        <Input
          id={inputId}
          type="file"
          accept={PHOTO_TYPES.join(',')}
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // The same file can be chosen again after a failure.
            event.target.value = '';
            if (file) void upload(file);
          }}
        />
        {busy && <span role="status">{t('ui.complaint.photo_sending')}</span>}
      </div>
    </>
  );
}

/** A stored file of a record: the link of the server is short-lived, so it loads on demand. */
export function FileLink({
  workspaceId,
  fileId,
  label,
}: {
  workspaceId: string;
  fileId: string;
  label: string;
}) {
  const t = useTranslate();
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState<unknown>(null);
  const open = async () => {
    setFailed(null);
    try {
      setUrl((await getPhotoLink(workspaceId, fileId)).url);
    } catch (error) {
      setFailed(error);
    }
  };
  if (url) {
    return (
      <TextLink href={url} target="_blank" rel="noreferrer">
        {`${t('ui.complaint.open_photo')}: ${label}`}
      </TextLink>
    );
  }
  return (
    <>
      <Button variant="secondary" size="sm" onPress={() => void open()}>
        {label}
      </Button>
      {failed !== null && <WriteError error={failed} />}
    </>
  );
}

/** Saves a file of the server on the device of the user. */
export function DownloadButton({
  label,
  name,
  load,
}: {
  label: string;
  /** The file name. */
  name: string;
  load: () => Promise<Blob>;
}) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<unknown>(null);
  const save = async () => {
    setBusy(true);
    setFailed(null);
    try {
      const url = URL.createObjectURL(await load());
      const link = document.createElement('a');
      link.href = url;
      link.download = name;
      link.click();
      URL.revokeObjectURL(url);
    } catch (error) {
      setFailed(error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant="secondary" size="sm" isDisabled={busy} onPress={() => void save()}>
        {label}
      </Button>
      {failed !== null && <WriteError error={failed} />}
    </>
  );
}
