import type { components } from '../../../sozlesme/istemci/typescript/src/schema';

/** The presigned `PUT` of `attachment_create` and `scanned_document_create`. */
export type UploadInstructions = components['schemas']['UploadInstructions'];

/** Server limit for one file. Keep in step with `MAX_FILE_BYTES` in `sunucu/crates/api/src/files.rs`. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export type FileIssue = 'type' | 'size';

const EXTENSION_TYPES: Record<string, string> = {
  heic: 'image/heic',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  pdf: 'application/pdf',
  png: 'image/png',
  webp: 'image/webp',
};

/** The media type of a file. Some browsers give no type for HEIC; then the extension says it. */
export function mediaType(file: File): string {
  if (file.type) return file.type.toLowerCase();
  const extension = file.name.slice(file.name.lastIndexOf('.') + 1).toLowerCase();
  return EXTENSION_TYPES[extension] ?? '';
}

/** Why the server would refuse the file, or `null`. */
export function fileIssue(file: File, allowed: readonly string[]): FileIssue | null {
  if (!allowed.includes(mediaType(file))) return 'type';
  if (file.size < 1 || file.size > MAX_FILE_BYTES) return 'size';
  return null;
}

/** The SHA-256 of a file in hex; the upload is bound to it. */
export async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Sends the file straight to the object store. `XMLHttpRequest` is used because `fetch` reports no
 * upload progress. The presigned headers go as they are; no cookie goes with the request.
 */
export function putFile(
  upload: UploadInstructions,
  file: Blob,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(upload.method, upload.url);
    for (const [name, value] of Object.entries(upload.headers)) {
      // The browser sets these two itself and refuses a script value.
      if (['content-length', 'host'].includes(name.toLowerCase())) continue;
      request.setRequestHeader(name, value);
    }
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else reject(new Error(`Upload failed with status ${request.status}`));
    };
    request.onerror = () => reject(new Error('Upload failed'));
    request.send(file);
  });
}
