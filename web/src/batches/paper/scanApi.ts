import type { components } from '../../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../../api/client';

export type NewScannedDocument = components['schemas']['NewScannedDocument'];
export type ScannedDocumentCreated = components['schemas']['ScannedDocumentCreated'];
export type ScannedDocument = components['schemas']['ScannedDocument'];

/** Keep in step with `DOCUMENT_TYPES` in `sunucu/crates/api/src/files.rs`. */
export const SCAN_TYPES = ['image/jpeg', 'image/png', 'image/heic', 'application/pdf'] as const;
/** The form type of a filled brew sheet; the iOS scan uses the same value. */
export const SCAN_FORM_TYPE = 'brew_log';

function base(workspaceId: string): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/scanned-documents`;
}

/** `scanned_document_create`: the record and the presigned upload. */
export function createScan(
  workspaceId: string,
  body: NewScannedDocument,
  idempotencyKey: string,
): Promise<ScannedDocumentCreated> {
  return apiFetch(base(workspaceId), { method: 'POST', body, idempotencyKey });
}

/** `scanned_document_complete`: the server checks the stored object. */
export function completeScan(workspaceId: string, documentId: string): Promise<ScannedDocument> {
  return apiFetch(`${base(workspaceId)}/${encodeURIComponent(documentId)}/complete`, {
    method: 'POST',
  });
}
