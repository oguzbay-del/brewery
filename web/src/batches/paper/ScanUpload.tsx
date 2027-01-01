import { useEffect, useId, useRef, useState } from 'react';
import { newUuid } from '../../api/client';
import { ApiError } from '../../api/errors';
import { fileIssue, mediaType, putFile, sha256Hex, type FileIssue } from '../../files/upload';
import { useTranslate } from '../../i18n/useText';
import { Callout } from '../../kit';
import { completeScan, createScan, SCAN_FORM_TYPE, SCAN_TYPES } from './scanApi';
import { Heading, Input, Label, TextLink, Progress } from '../../kit/Elements/Elements';
import { Button } from '../../kit/Button/Button';

export interface ScanCallbacks {
  create: typeof createScan;
  put: typeof putFile;
  complete: typeof completeScan;
}

const SERVER_CALLBACKS: ScanCallbacks = {
  create: createScan,
  put: putFile,
  complete: completeScan,
};

type Phase =
  | { kind: 'idle' }
  | { kind: 'uploading'; percent: number }
  | { kind: 'checking' }
  | { kind: 'saved'; file: File; url: string | null }
  | { kind: 'refused'; issue: FileIssue }
  | { kind: 'failed'; denied: boolean; file: File };

/** A HEIC picture and a PDF do not show in an image element of every browser; they get a link. */
const PREVIEW_TYPES = ['image/jpeg', 'image/png'];

/**
 * E05: the filled brew sheet goes to the batch as a scanned document. The file is shown next to
 * the step table, so that the user checks the values before the user saves them.
 */
export function ScanUpload({
  workspaceId,
  batchId,
  onSaved,
  callbacks = SERVER_CALLBACKS,
}: {
  workspaceId: string;
  batchId: string;
  /** Runs after a scan is stored, so that the list of scans can read the server again. */
  onSaved?: () => void;
  callbacks?: ScanCallbacks;
}) {
  const t = useTranslate();
  const titleId = useId();
  const inputId = useId();
  const helpId = useId();
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' });
  // One key for each selected file, so that a second try does not make a second record. The same
  // key gives the same presigned URL again, so a new key is necessary after that URL expires.
  const keys = useRef(new WeakMap<File, { value: string; expiresAt?: number }>());
  const previewUrl = phase.kind === 'saved' ? phase.url : null;

  useEffect(() => {
    if (!previewUrl) return undefined;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  async function upload(file: File): Promise<void> {
    const issue = fileIssue(file, SCAN_TYPES);
    if (issue) {
      setPhase({ kind: 'refused', issue });
      return;
    }
    setPhase({ kind: 'uploading', percent: 0 });
    let key = keys.current.get(file);
    if (!key || (key.expiresAt !== undefined && key.expiresAt <= Date.now())) {
      key = { value: newUuid() };
      keys.current.set(file, key);
    }
    try {
      const created = await callbacks.create(
        workspaceId,
        {
          batch_id: batchId,
          content_type: mediaType(file),
          form_type: SCAN_FORM_TYPE,
          sha256: await sha256Hex(file),
          size_bytes: file.size,
        },
        key.value,
      );
      key.expiresAt = Date.parse(created.upload.expires_at);
      await callbacks.put(created.upload, file, (percent) =>
        setPhase({ kind: 'uploading', percent }),
      );
      setPhase({ kind: 'checking' });
      await callbacks.complete(workspaceId, created.document.id);
      setPhase({ kind: 'saved', file, url: URL.createObjectURL?.(file) ?? null });
      onSaved?.();
    } catch (error) {
      setPhase({
        kind: 'failed',
        denied: error instanceof ApiError && error.status === 403,
        file,
      });
    }
  }

  const busy = phase.kind === 'uploading' || phase.kind === 'checking';

  return (
    <section className="scan-upload" aria-labelledby={titleId}>
      <Heading level={2} id={titleId}>
        {t('ui.brew_scan.title')}
      </Heading>
      <p id={helpId}>{t('ui.brew_scan.help')}</p>
      <Label className="scan-upload__file" htmlFor={inputId}>
        <span>{t('ui.brew_scan.choose')}</span>
        <Input
          id={inputId}
          type="file"
          accept={SCAN_TYPES.join(',')}
          aria-describedby={helpId}
          disabled={busy}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // The same file can be chosen again after a failure.
            event.target.value = '';
            if (file) void upload(file);
          }}
        />
      </Label>
      {phase.kind === 'uploading' && (
        <div role="status">
          <p>{t('ui.brew_scan.uploading', { percent: phase.percent })}</p>
          <Progress max={100} value={phase.percent} aria-label={t('ui.brew_scan.title')} />
        </div>
      )}
      {phase.kind === 'checking' && <p role="status">{t('ui.brew_scan.checking')}</p>}
      {phase.kind === 'refused' && (
        <Callout
          tone="error"
          title={t(phase.issue === 'type' ? 'ui.brew_scan.type_error' : 'ui.brew_scan.size_error')}
        />
      )}
      {phase.kind === 'failed' && (
        <Callout
          tone="error"
          title={t(phase.denied ? 'ui.brew_scan.denied' : 'ui.brew_scan.error')}
          action={
            phase.denied ? undefined : (
              <Button variant="secondary" type="button" onClick={() => void upload(phase.file)}>
                {t('ui.brew_scan.retry')}
              </Button>
            )
          }
        />
      )}
      {phase.kind === 'saved' && (
        <>
          <p role="status">{t('ui.brew_scan.saved')}</p>
          {phase.url && PREVIEW_TYPES.includes(mediaType(phase.file)) ? (
            <img className="scan-upload__preview" src={phase.url} alt={t('ui.brew_scan.preview')} />
          ) : null}
          {phase.url && (
            <TextLink
              className="scan-upload__link"
              href={phase.url}
              target="_blank"
              rel="noreferrer"
            >
              {t('ui.brew_scan.open')}
            </TextLink>
          )}
        </>
      )}
    </section>
  );
}
