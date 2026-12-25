import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

export type NewAttachment = components['schemas']['NewAttachment'];
export type AttachmentCreated = components['schemas']['AttachmentCreated'];
export type Attachment = components['schemas']['Attachment'];
export type NewDraft = components['schemas']['NewDraft'];

/** The picture types of `ATTACHMENT_TYPES` in `sunucu/crates/api/src/files.rs`. */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/heic', 'image/webp'] as const;

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}`;
}

/** `attachment_create`: the record and the presigned upload. */
export function createAttachment(
  workspaceId: string,
  body: NewAttachment,
  idempotencyKey: string,
): Promise<AttachmentCreated> {
  return apiFetch(`${base(workspaceId)}/attachments`, { method: 'POST', body, idempotencyKey });
}

/** `attachment_complete`: the server checks the stored object. */
export function completeAttachment(workspaceId: string, attachmentId: string): Promise<Attachment> {
  return apiFetch(`${base(workspaceId)}/attachments/${encodeURIComponent(attachmentId)}/complete`, {
    method: 'POST',
  });
}

/** `recipe_version_create`: a new draft that copies the version of the batch. */
export function createDraft(
  workspaceId: string,
  recipeId: string,
  body: NewDraft,
  idempotencyKey: string,
): Promise<{ id: string }> {
  return apiFetch(`${base(workspaceId)}/recipes/${encodeURIComponent(recipeId)}/versions`, {
    method: 'POST',
    body,
    idempotencyKey,
  });
}
