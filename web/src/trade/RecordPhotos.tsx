import { useCallback, useState } from 'react';
import { formatDateTime } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { Button } from '../kit';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import { getPhotoLink, listPhotos, readAll } from './api';
import { PhotoInput } from './files';
import { useLoad } from './hooks';
import { LoadState, WriteError } from './parts';

/** The photos of a record, for example a complaint (E85) or a purchase request (E74). */
export function RecordPhotos({
  workspaceId,
  recordKind,
  recordId,
  canAdd,
}: {
  workspaceId: string;
  recordKind: string;
  recordId: string;
  canAdd: boolean;
}) {
  const t = useTranslate();
  const locale = useLocale();
  const [failed, setFailed] = useState<unknown>(null);
  const [links, setLinks] = useState<Record<string, string>>({});
  const photos = useLoad(
    useCallback(
      (signal: AbortSignal) =>
        readAll((cursor) => listPhotos(workspaceId, recordKind, recordId, cursor, signal)),
      [workspaceId, recordKind, recordId],
    ),
  );
  const open = async (id: string) => {
    setFailed(null);
    try {
      const link = await getPhotoLink(workspaceId, id);
      setLinks((now) => ({ ...now, [id]: link.url }));
    } catch (error) {
      setFailed(error);
    }
  };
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
      {failed !== null && <WriteError error={failed} />}
      {canAdd && (
        <PhotoInput
          workspaceId={workspaceId}
          recordKind={recordKind}
          recordId={recordId}
          label={t('ui.complaint.add_photo')}
          onUploaded={photos.reload}
        />
      )}
    </section>
  );
}
