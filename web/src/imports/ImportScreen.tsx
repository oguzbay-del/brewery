import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';

import { ApiError } from '../api/errors';
import { listEquipment, type Equipment } from '../equipment/api';
import './imports.css';
import {
  applyImport,
  createImport,
  errorMessage,
  getImport,
  IMPORT_FORMATS,
  newIdempotencyKey,
} from './api';
import type {
  ApplyBody,
  ApplyResult,
  ImportFormat,
  ImportPreview as ImportPreviewData,
} from './api';
import { lineKey, type LineChoice, type LineChoices } from './ImportMatches';
import ImportPreview from './ImportPreview';
import { formatTemplate, importText, type ImportText } from './text';
import { ExportAction } from '../exports/ExportAction';
import { Form, Heading, Input, Label, Option, SelectBox } from '../kit/Elements/Elements';
import { Button } from '../kit/Button/Button';

export type ImportScreenState = 'idle' | 'uploading' | 'preview' | 'applying' | 'done' | 'error';

export interface ImportScreenProps {
  workspaceId: string;
  /** False when the role or the module does not allow an import. */
  canWrite?: boolean;
}

/** The message for a failed request. An API error carries only a status, not a text to show. */
function failureText(error: unknown, strings: ImportText): string {
  if (error instanceof ApiError) return error.status === 403 ? strings.denied : strings.error;
  return errorMessage(error) || strings.error;
}

/**
 * The apply body. Each line carries the record that the screen shows (or `null`), so the server
 * links what the user saw and does not search again.
 */
function applyBody(
  preview: ImportPreviewData,
  choices: LineChoices,
  equipmentId: string,
): ApplyBody {
  if (!equipmentId && preview.recipes.every((recipe) => recipe.matches.length === 0)) return {};
  return {
    recipes: preview.recipes.map((recipe) => ({
      index: recipe.index,
      ...(equipmentId ? { equipment_id: equipmentId } : {}),
      ingredients: recipe.matches.map((line) => {
        const choice = choices[lineKey(recipe.index, line)];
        const shown = choice === undefined ? line.ingredient_id : choice?.id;
        return { section: line.section, index: line.index, ingredient_id: shown ?? null };
      }),
    })),
  };
}

/**
 * The line of an apply body whose ingredient the server does not find: it was deleted after the
 * preview. `null` for every other error.
 */
function goneLine(error: unknown, body: ApplyBody): string | null {
  if (!(error instanceof ApiError) || error.status !== 422) return null;
  for (const issue of error.errors) {
    const at = /^\/recipes\/(\d+)\/ingredients\/(\d+)\/ingredient_id$/.exec(issue.field);
    if (issue.code !== 'not_found' || !at) continue;
    const recipe = body.recipes?.[Number(at[1])];
    const line = recipe?.ingredients?.[Number(at[2])];
    if (recipe && line) return lineKey(recipe.index, line);
  }
  return null;
}

export default function ImportScreen({ workspaceId, canWrite = true }: ImportScreenProps) {
  const strings = importText();

  const [state, setState] = useState<ImportScreenState>('idle');
  const [format, setFormat] = useState<ImportFormat>(IMPORT_FORMATS[0]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreviewData | null>(null);
  const [applyResult, setApplyResult] = useState<ApplyResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [retryOp, setRetryOp] = useState<'upload' | 'apply'>('upload');

  const [choices, setChoices] = useState<LineChoices>({});
  /** Lines whose record was deleted after the preview, until the user chooses again. */
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());

  /** The equipment of the workspace for the recipes; empty: the equipment of the file. */
  const [equipmentId, setEquipmentId] = useState('');
  const [profiles, setProfiles] = useState<Equipment[]>([]);
  const hasPreview = preview !== null;
  // Without the list the import takes the equipment of the file, as before.
  useEffect(() => {
    if (!hasPreview) return;
    const controller = new AbortController();
    listEquipment(workspaceId, controller.signal).then(
      (list) => {
        if (!controller.signal.aborted) setProfiles(list.items);
      },
      () => undefined,
    );
    return () => controller.abort();
  }, [workspaceId, hasPreview]);

  const createKeyRef = useRef<string | null>(null);
  const applyKeyRef = useRef<string | null>(null);

  const busy = state === 'uploading' || state === 'applying';

  const upload = useCallback(async () => {
    if (!file) {
      setError(strings.emptyFile);
      setState('error');
      return;
    }
    const createKey = createKeyRef.current ?? newIdempotencyKey();
    createKeyRef.current = createKey;

    setError(null);
    setPreview(null);
    setChoices({});
    setGone(new Set());
    setEquipmentId('');
    setApplyResult(null);
    applyKeyRef.current = null;
    setRetryOp('upload');
    setState('uploading');
    try {
      const result = await createImport(
        workspaceId,
        { format, file, sourceName: file.name },
        createKey,
      );
      applyKeyRef.current = newIdempotencyKey();
      setPreview(result);
      setApplyResult(null);
      setState('preview');
    } catch (caught) {
      setError(failureText(caught, strings));
      setState('error');
    }
  }, [file, format, strings, workspaceId]);

  const apply = useCallback(async () => {
    if (!preview) {
      return;
    }
    const applyKey = applyKeyRef.current ?? newIdempotencyKey();
    applyKeyRef.current = applyKey;

    setError(null);
    setRetryOp('apply');
    setState('applying');
    const body = applyBody(preview, choices, equipmentId);
    try {
      const result = await applyImport(workspaceId, preview.id, applyKey, body);
      setApplyResult(result);
      setState('done');
    } catch (caught) {
      const line = goneLine(caught, body);
      try {
        if (line !== null) {
          // The same body would fail again: read the matches again and mark the line.
          setPreview(await getImport(workspaceId, preview.id));
          applyKeyRef.current = null;
          setChoices((old) => {
            const next = { ...old };
            delete next[line];
            return next;
          });
          setGone((old) => new Set(old).add(line));
          setState('preview');
          return;
        }
      } catch {
        // The preview could not be read: show the failure of the apply.
      }
      setError(failureText(caught, strings));
      setState('error');
    }
  }, [choices, equipmentId, preview, strings, workspaceId]);

  const choose = useCallback((key: string, choice: LineChoice | undefined) => {
    // Another body is another request, so it needs its own key.
    applyKeyRef.current = null;
    setGone((old) => {
      const next = new Set(old);
      next.delete(key);
      return next;
    });
    setChoices((old) => {
      const next = { ...old };
      if (choice === undefined) delete next[key];
      else next[key] = choice;
      return next;
    });
  }, []);

  const reset = useCallback(() => {
    createKeyRef.current = null;
    applyKeyRef.current = null;
    setFile(null);
    setPreview(null);
    setApplyResult(null);
    setError(null);
    setState('idle');
    setInputKey((value) => value + 1);
  }, []);

  const onFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    const selected: File | null = files && files.length > 0 ? (files[0] ?? null) : null;
    createKeyRef.current = null;
    applyKeyRef.current = null;
    setFile(selected);
    setPreview(null);
    setError(null);
    setState('idle');
  };

  const onFormatChange = (event: ChangeEvent<HTMLSelectElement>) => {
    createKeyRef.current = null;
    applyKeyRef.current = null;
    setFormat(event.target.value as ImportFormat);
    setPreview(null);
    setApplyResult(null);
    setError(null);
    setState('idle');
  };

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void upload();
  };

  const onRetry = () => {
    if (retryOp === 'apply' && preview) {
      void apply();
      return;
    }
    void upload();
  };

  return (
    <section className="imports" data-testid="import-screen" data-state={state}>
      <header className="imports__header">
        <Heading level={1} className="imports__title">
          {strings.title}
        </Heading>
        <p className="imports__subtitle">{strings.subtitle}</p>
      </header>

      {!canWrite && (
        <p className="imports__status" role="status">
          {strings.denied}
        </p>
      )}

      <Form className="imports__form" data-testid="import-form" onSubmit={onSubmit}>
        <div className="imports__field">
          <Label className="imports__label" htmlFor="import-format">
            {strings.formatLabel}
          </Label>
          <SelectBox
            className="imports__select"
            id="import-format"
            value={format}
            disabled={busy || !canWrite}
            onChange={onFormatChange}
          >
            {IMPORT_FORMATS.map((value) => (
              <Option key={value} value={value}>
                {strings.formats[value]}
              </Option>
            ))}
          </SelectBox>
        </div>

        <div className="imports__field">
          <Label className="imports__label" htmlFor="import-file">
            {strings.fileLabel}
          </Label>
          <Input
            className="imports__file"
            id="import-file"
            key={inputKey}
            type="file"
            accept=".xml,.json,.beerxml,.beerjson,.bsmx,.txt"
            disabled={busy || !canWrite}
            onChange={onFileChange}
          />
          <p className="imports__hint">{strings.fileHint}</p>
        </div>

        <div className="imports__actions">
          <Button
            // The preview has the next step (import), so the upload is not the main action then.
            variant={preview ? 'secondary' : 'primary'}
            className={preview ? 'imports__button' : 'imports__button imports__button--primary'}
            type="submit"
            isDisabled={busy || !canWrite}
          >
            {state === 'uploading' ? strings.uploading : strings.upload}
          </Button>
          <Button
            variant="secondary"
            className="imports__button imports__button--ghost"
            type="button"
            onClick={reset}
            isDisabled={busy}
          >
            {strings.reset}
          </Button>
        </div>
      </Form>

      <div className="imports__status-area">
        {state === 'uploading' && (
          <p className="imports__status" role="status">
            {strings.uploading}
          </p>
        )}
        {state === 'applying' && (
          <p className="imports__status" role="status">
            {strings.applying}
          </p>
        )}
        {state === 'done' && preview && (
          <p className="imports__done" role="status">
            {strings.done}{' '}
            {formatTemplate(strings.doneDetail, {
              count: applyResult?.recipes.length ?? preview.recipes.length,
            })}
          </p>
        )}
        {state === 'error' && (
          <div className="imports__error" role="alert">
            <p className="imports__error-message">{error ?? strings.error}</p>
            <Button
              variant="secondary"
              className="imports__button imports__button--danger"
              type="button"
              onClick={onRetry}
            >
              {strings.retry}
            </Button>
          </div>
        )}
      </div>

      {preview && state !== 'idle' && state !== 'uploading' && (
        <ImportPreview
          workspaceId={workspaceId}
          choices={choices}
          gone={gone}
          onChoose={choose}
          equipmentProfiles={profiles}
          equipmentId={equipmentId}
          onEquipmentChange={(next) => {
            // Another body is another request, so it needs its own key.
            applyKeyRef.current = null;
            setEquipmentId(next);
          }}
          preview={preview}
          strings={strings}
          busy={state === 'applying'}
          applied={state === 'done'}
          canWrite={canWrite}
          onApply={() => {
            void apply();
          }}
        />
      )}
      <ExportAction workspaceId={workspaceId} scope="workspace" />
    </section>
  );
}
