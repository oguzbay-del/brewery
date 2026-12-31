import type { components } from '../../../sozlesme/istemci/typescript/src/schema';
import { apiFetch } from '../api/client';

type DownloadLink = components['schemas']['DownloadLink'];

/** The files of a batch: the attached photos (E15) or the scanned brew sheets (E05). */
export type StoredFileSource = 'attachments' | 'scanned-documents';

/** One row of `attachment_list` or `scanned_document_list`. */
export interface StoredFile {
  id: string;
  content_type: string;
  created_at: string;
  /** Only an attachment has a caption. */
  caption?: string | null;
}

export interface StoredFilePage {
  items: StoredFile[];
  next_cursor?: string | null;
}

function base(workspaceId: string, source: StoredFileSource): string {
  return `/v1/workspaces/${encodeURIComponent(workspaceId)}/${source}`;
}

/** `attachment_list` or `scanned_document_list`: the completed uploads of one batch. */
export function listBatchFiles(
  workspaceId: string,
  source: StoredFileSource,
  batchId: string,
  cursor?: string | null,
  signal?: AbortSignal,
): Promise<StoredFilePage> {
  const query = new URLSearchParams(
    source === 'attachments' ? { record_kind: 'batch', record_id: batchId } : { batch_id: batchId },
  );
  if (cursor) query.set('cursor', cursor);
  return apiFetch(`${base(workspaceId, source)}?${query.toString()}`, { signal });
}

/**
 * `attachment_download` or `scanned_document_download`, then the file itself. The link is short
 * lived, so each call asks for a new one. The content security policy allows the object store in
 * `connect-src` only; therefore the page shows a `blob:` copy and not the link.
 */
export async function downloadBatchFile(
  workspaceId: string,
  source: StoredFileSource,
  fileId: string,
  signal?: AbortSignal,
): Promise<Blob> {
  const link = await apiFetch<DownloadLink>(
    `${base(workspaceId, source)}/${encodeURIComponent(fileId)}/download`,
    { signal },
  );
  // The URL is presigned: no cookie and no API header goes to the object store.
  const response = await fetch(link.url, { credentials: 'omit', signal });
  if (!response.ok) throw new Error(`Download failed with status ${response.status}`);
  return new Blob([await response.arrayBuffer()], { type: link.content_type });
}
