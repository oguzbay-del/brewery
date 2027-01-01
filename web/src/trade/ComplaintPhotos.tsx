import { useCallback, useId, useRef, useState } from 'react';
import { newUuid } from '../api/client';
import { completeAttachment, createAttachment, PHOTO_TYPES } from '../batches/batchActionsApi';
import { fileIssue, mediaType, putFile, sha256Hex, type FileIssue } from '../files/upload';
import { formatDateTime } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button, Callout } from '../kit';
import { Heading, Input, Label, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { getPhotoLink, listComplaintPhotos, readAll } from './api';
import { useLoad } from './hooks';
import { LoadState, WriteError } from './parts';

/** E85: the photos of a complaint. */
export function ComplaintPhotos({
  workspaceId,
  complaintId,
  canAdd,
}: {
  workspaceId: string;
  complaintId: string;
  canAdd: boolean;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const inputId = useId();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<FileIssue | null>(null);
  const [failed, setFailed] = useState<{ error: unknown; file?: File } | null>(null);
  const [links, setLinks] = useState<Record<string, string>>({});
  // One key for each file, so that a second try makes no second record. The same key gives the
  // same upload link again, so a new key is necessary after that link expires.
  const keys = useRef(new WeakMap<File, { value: string; expiresAt?: number }>());
  const photos = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        readAll((cursor) => listComplaintPhotos(workspaceId, complaintId, cursor, signal)),
      [workspaceId, complaintId],
    ),
  );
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
          record_kind: 'complaint',
          record_id: complaintId,
          content_type: mediaType(file),
          sha256: await sha256Hex(file),
          size_bytes: file.size,
        },
        key.value,
      );
      key.expiresAt = Date.parse(created.upload.expires_at);
      await putFile(created.upload, file, () => undefined);
      await completeAttachment(workspaceId, created.attachment.id);
      photos.reload();
    } catch (error) {
      setFailed({ error, file });
    } finally {
      setBusy(false);
    }
  };
  const open = async (id: string) => {
    setFailed(null);
    try {
      const link = await getPhotoLink(workspaceId, id);
      setLinks((now) => ({ ...now, [id]: link.url }));
    } catch (error) {
      setFailed({ error });
    }
  };
  const retry = failed?.file;
  // A record without `uploaded_at` has no file.
  const rows = photos.status === 'ready' ? photos.data.filter((photo) => photo.uploaded_at) : [];
  return (
    <section className="trade-section">
      <Heading level={2}>{t('ui.complaint.photos')}</Heading>
      {photos.status !== 'ready' ? (
        <LoadState load={photos} />
      ) : rows.length === 0 ? (
        <p className="trade-muted">{t('ui.complaint.no_photos')}</p>
      ) : (
        <List className="trade-lines">
          {rows.map((photo, index) => {
            const name = t('ui.complaint.photo_named', { n: index + 1 });
            const link = links[photo.id];
            return (
              <ListItem key={photo.id} className="trade-line">
                <strong>{name}</strong>
                <span>{formatDateTime(photo.created_at, locale)}</span>
                {photo.caption && <span>{photo.caption}</span>}
                {link ? (
                  <TextLink href={link} target="_blank" rel="noreferrer">
                    {t('ui.complaint.open_photo')}
                  </TextLink>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    aria-label={`${t('ui.complaint.get_photo')}: ${name}`}
                    onPress={() => void open(photo.id)}
                  >
                    {t('ui.complaint.get_photo')}
                  </Button>
                )}
              </ListItem>
            );
          })}
        </List>
      )}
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
      {canAdd && (
        <div className="trade-actions">
          {retry && !busy && (
            <Button variant="secondary" onPress={() => void upload(retry)}>
              {t('ui.purchasing.retry')}
            </Button>
          )}
          <Label htmlFor={inputId}>{t('ui.complaint.add_photo')}</Label>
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
      )}
    </section>
  );
}
