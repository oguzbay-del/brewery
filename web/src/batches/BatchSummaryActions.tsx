import { useId, useRef, useState } from 'react';
import { newUuid } from '../api/client';
import { ApiError } from '../api/errors';
import { fileIssue, mediaType, putFile, sha256Hex, type FileIssue } from '../files/upload';
import { useTranslate } from '../i18n/useText';
import { recipeHash, startBatchHash } from '../shell/screenLinks';
import { completeAttachment, createAttachment, createDraft, PHOTO_TYPES } from './batchActionsApi';
import { Heading, Input, Label, TextLink } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

export interface BatchActionCallbacks {
  create: typeof createAttachment;
  put: typeof putFile;
  complete: typeof completeAttachment;
  draft: typeof createDraft;
}

const SERVER_CALLBACKS: BatchActionCallbacks = {
  create: createAttachment,
  put: putFile,
  complete: completeAttachment,
  draft: createDraft,
};

export interface BatchSummaryActionsProps {
  workspaceId: string;
  batch: { id: string; code: string; recipeId: string; recipeVersionId: string };
  /** Permission `batch.record`; a photo needs it. The server checks the other actions. */
  canRecord: boolean;
  /** Runs after a photo is stored, so that the file list can read the server again. */
  onPhotoSaved?: () => void;
  callbacks?: BatchActionCallbacks;
}

type PhotoState =
  | { kind: 'idle' | 'saved' }
  | { kind: 'uploading'; percent: number }
  | { kind: 'refused'; issue: FileIssue }
  | { kind: 'failed'; denied: boolean };

type DraftState = 'idle' | 'working' | 'created' | 'exists' | 'locked' | 'denied' | 'error';

function draftFailure(error: unknown): DraftState {
  if (!(error instanceof ApiError)) return 'error';
  if (error.status === 403) return 'denied';
  const codes = error.errors.map((issue) => issue.code);
  if (codes.includes('draft_exists')) return 'exists';
  if (codes.includes('recipe_locked')) return 'locked';
  return 'error';
}

/** E15 (`pane-bs`): brew again, add a photo, and create a draft change of the recipe. */
export function BatchSummaryActions({
  workspaceId,
  batch,
  canRecord,
  onPhotoSaved,
  callbacks = SERVER_CALLBACKS,
}: BatchSummaryActionsProps) {
  const t = useTranslate();
  const titleId = useId();
  const inputId = useId();
  const [photo, setPhoto] = useState<PhotoState>({ kind: 'idle' });
  const [draft, setDraft] = useState<DraftState>('idle');
  // The same key on a second try gives the first draft, not a `draft_exists` refusal.
  const draftKey = useRef<string | null>(null);

  async function addPhoto(file: File): Promise<void> {
    const issue = fileIssue(file, PHOTO_TYPES);
    if (issue) {
      setPhoto({ kind: 'refused', issue });
      return;
    }
    setPhoto({ kind: 'uploading', percent: 0 });
    try {
      const created = await callbacks.create(
        workspaceId,
        {
          kind: 'photo',
          record_kind: 'batch',
          record_id: batch.id,
          content_type: mediaType(file),
          size_bytes: file.size,
          sha256: await sha256Hex(file),
        },
        newUuid(),
      );
      await callbacks.put(created.upload, file, (percent) =>
        setPhoto({ kind: 'uploading', percent }),
      );
      await callbacks.complete(workspaceId, created.attachment.id);
      setPhoto({ kind: 'saved' });
      onPhotoSaved?.();
    } catch (error) {
      setPhoto({ kind: 'failed', denied: error instanceof ApiError && error.status === 403 });
    }
  }

  async function makeDraft(): Promise<void> {
    draftKey.current ??= newUuid();
    setDraft('working');
    try {
      await callbacks.draft(
        workspaceId,
        batch.recipeId,
        {
          from_version_id: batch.recipeVersionId,
          change_note: t('ui.batch_actions.draft_note', { code: batch.code }),
        },
        draftKey.current,
      );
      setDraft('created');
    } catch (error) {
      setDraft(draftFailure(error));
    }
  }

  return (
    <section className="batches__actions" aria-labelledby={titleId}>
      <Heading level={3} id={titleId}>
        {t('ui.batch_actions.title')}
      </Heading>
      <TextLink className="batches__action" href={startBatchHash(batch.recipeId)}>
        {t('ui.batch_actions.brew_again')}
      </TextLink>
      {canRecord && (
        <Label className="batches__photo" htmlFor={inputId}>
          <span>{t('ui.batch_actions.add_photo')}</span>
          <Input
            id={inputId}
            type="file"
            accept={PHOTO_TYPES.join(',')}
            disabled={photo.kind === 'uploading'}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void addPhoto(file);
            }}
          />
        </Label>
      )}
      {photo.kind === 'uploading' && (
        <p role="status">{t('ui.batch_actions.photo_uploading', { percent: photo.percent })}</p>
      )}
      {photo.kind === 'saved' && <p role="status">{t('ui.batch_actions.photo_saved')}</p>}
      {photo.kind === 'refused' && (
        <p role="alert">
          {t(
            photo.issue === 'type' ? 'ui.batch_actions.photo_type' : 'ui.batch_actions.photo_size',
          )}
        </p>
      )}
      {photo.kind === 'failed' && (
        <p role="alert">
          {t(photo.denied ? 'ui.batch_actions.photo_denied' : 'ui.batch_actions.photo_error')}
        </p>
      )}
      <Button
        variant="secondary"
        type="button"
        isDisabled={draft === 'working' || draft === 'created'}
        onClick={() => void makeDraft()}
      >
        {t('ui.batch_actions.create_draft')}
      </Button>
      {draft === 'working' && <p role="status">{t('ui.batch_actions.draft_working')}</p>}
      {draft === 'created' && <p role="status">{t('ui.batch_actions.draft_created')}</p>}
      {(draft === 'exists' || draft === 'locked' || draft === 'denied' || draft === 'error') && (
        <p role="alert">{t(`ui.batch_actions.draft_${draft}`)}</p>
      )}
      {(draft === 'created' || draft === 'exists') && (
        <TextLink className="batches__action" href={recipeHash(batch.recipeId)}>
          {t('ui.batch_actions.open_recipe')}
        </TextLink>
      )}
    </section>
  );
}
