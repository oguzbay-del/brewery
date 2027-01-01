import { useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../api/errors';
import { formatDateTime } from '../i18n/dates';
import { useLocale } from '../i18n/locale';
import { Button, StateView } from '../kit';
import { Heading, List, ListItem, TextLink } from '../kit/Elements/Elements';
import {
  downloadBatchFile,
  listBatchFiles,
  type StoredFile,
  type StoredFileSource,
} from './storedFilesApi';
import { storedFilesText, type StoredFilesText } from './text';
import './storedFiles.css';

export interface StoredFilesCallbacks {
  list: typeof listBatchFiles;
  download: typeof downloadBatchFile;
}

const SERVER_CALLBACKS: StoredFilesCallbacks = {
  list: listBatchFiles,
  download: downloadBatchFile,
};

/** Every supported browser shows these types in an image element. Other types get a download. */
const PREVIEW_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const EXTENSIONS: Record<string, string> = {
  'application/pdf': '.pdf',
  'image/heic': '.heic',
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

export interface StoredFilesProps {
  workspaceId: string;
  batchId: string;
  source: StoredFileSource;
  headingLevel: 2 | 3;
  callbacks?: StoredFilesCallbacks;
}

type Load =
  | { kind: 'loading' | 'error' | 'denied' }
  | { kind: 'ready'; items: StoredFile[]; cursor: string | null; more: 'idle' | 'busy' | 'error' };

type Preview =
  | { kind: 'closed' | 'opening' | 'failed' | 'denied' }
  | { kind: 'open'; url: string; type: string };

function isDenied(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

function FileRow({
  file,
  name,
  text,
  load,
}: {
  file: StoredFile;
  name: string;
  text: StoredFilesText;
  load: (signal: AbortSignal) => Promise<Blob>;
}) {
  const [preview, setPreview] = useState<Preview>({ kind: 'closed' });
  const request = useRef<AbortController | null>(null);
  const url = preview.kind === 'open' ? preview.url : null;

  useEffect(() => () => request.current?.abort(), []);
  useEffect(() => {
    if (!url) return undefined;
    return () => URL.revokeObjectURL(url);
  }, [url]);

  function open(): void {
    // The button stays enabled, so that it keeps the focus while the file opens.
    if (preview.kind === 'opening') return;
    const controller = new AbortController();
    request.current = controller;
    setPreview({ kind: 'opening' });
    load(controller.signal).then(
      (blob) => {
        if (controller.signal.aborted) return;
        setPreview({ kind: 'open', url: URL.createObjectURL(blob), type: blob.type });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setPreview({ kind: isDenied(error) ? 'denied' : 'failed' });
      },
    );
  }

  const isOpen = preview.kind === 'open';
  return (
    <ListItem className="stored-files__item">
      <span className="stored-files__name">{name}</span>
      <Button
        variant="secondary"
        aria-label={`${isOpen ? text.hide : text.show}: ${name}`}
        aria-expanded={isOpen}
        aria-busy={preview.kind === 'opening'}
        onPress={isOpen ? () => setPreview({ kind: 'closed' }) : open}
      >
        {isOpen ? text.hide : text.show}
      </Button>
      {preview.kind === 'opening' && <p role="status">{text.opening}</p>}
      {preview.kind === 'failed' && <p role="alert">{text.openError}</p>}
      {preview.kind === 'denied' && <p role="alert">{text.denied}</p>}
      {isOpen && (
        <>
          {PREVIEW_TYPES.includes(preview.type) ? (
            <img className="stored-files__preview" src={preview.url} alt={name} />
          ) : (
            <p role="status">{text.noPreview}</p>
          )}
          {/* `download`: a stored file never opens as a page of the app origin. */}
          <TextLink
            className="stored-files__download"
            href={preview.url}
            download={`${file.id}${EXTENSIONS[preview.type] ?? ''}`}
            aria-label={`${text.download}: ${name}`}
          >
            {text.download}
          </TextLink>
        </>
      )}
    </ListItem>
  );
}

/**
 * E15 and E05: the uploaded photos or the scanned brew sheets of a batch. The list shows no
 * picture by itself, because a file can have 25 MB; the user opens each file.
 */
export function StoredFiles({
  workspaceId,
  batchId,
  source,
  headingLevel,
  callbacks = SERVER_CALLBACKS,
}: StoredFilesProps) {
  const locale = useLocale();
  const text = storedFilesText(locale);
  const titleId = useId();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const moreRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    callbacks.list(workspaceId, source, batchId, null, controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return;
        setLoad({
          kind: 'ready',
          items: page.items,
          cursor: page.next_cursor ?? null,
          more: 'idle',
        });
      },
      (error: unknown) => {
        if (!controller.signal.aborted) setLoad({ kind: isDenied(error) ? 'denied' : 'error' });
      },
    );
    return () => {
      controller.abort();
      moreRequest.current?.abort();
    };
  }, [attempt, batchId, callbacks, source, workspaceId]);

  function loadMore(): void {
    if (load.kind !== 'ready' || !load.cursor) return;
    const controller = new AbortController();
    moreRequest.current = controller;
    setLoad({ ...load, more: 'busy' });
    callbacks.list(workspaceId, source, batchId, load.cursor, controller.signal).then(
      (page) => {
        if (controller.signal.aborted) return;
        setLoad({
          kind: 'ready',
          items: [...load.items, ...page.items],
          cursor: page.next_cursor ?? null,
          more: 'idle',
        });
      },
      () => {
        if (!controller.signal.aborted) setLoad({ ...load, more: 'error' });
      },
    );
  }

  const isScan = source === 'scanned-documents';
  return (
    <section className="stored-files" aria-labelledby={titleId}>
      <Heading level={headingLevel} id={titleId}>
        {isScan ? text.scansTitle : text.photosTitle}
      </Heading>
      {load.kind === 'loading' && <p role="status">{text.loading}</p>}
      {load.kind === 'denied' && <StateView kind="error" title={text.denied} />}
      {load.kind === 'error' && (
        <StateView
          kind="error"
          title={text.error}
          action={
            <Button
              variant="secondary"
              onPress={() => {
                setLoad({ kind: 'loading' });
                setAttempt((value) => value + 1);
              }}
            >
              {text.retry}
            </Button>
          }
        />
      )}
      {load.kind === 'ready' && load.items.length === 0 && (
        <p>{isScan ? text.scansEmpty : text.photosEmpty}</p>
      )}
      {load.kind === 'ready' && load.items.length > 0 && (
        <List className="stored-files__list">
          {load.items.map((file) => (
            <FileRow
              key={file.id}
              file={file}
              name={`${file.caption || (isScan ? text.scan : text.photo)} · ${formatDateTime(file.created_at, locale)}`}
              text={text}
              load={(signal) => callbacks.download(workspaceId, source, file.id, signal)}
            />
          ))}
        </List>
      )}
      {load.kind === 'ready' && load.more === 'error' && <p role="alert">{text.error}</p>}
      {load.kind === 'ready' && load.cursor && (
        <Button variant="secondary" isDisabled={load.more === 'busy'} onPress={loadMore}>
          {text.more}
        </Button>
      )}
    </section>
  );
}
