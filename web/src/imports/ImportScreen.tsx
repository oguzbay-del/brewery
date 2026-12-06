import { useCallback, useRef, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';

import './imports.css';
import { applyImport, createImport, errorMessage, IMPORT_FORMATS, newIdempotencyKey } from './api';
import type {
  ApplyResult,
  ImportFormat,
  ImportMapping,
  ImportPreview as ImportPreviewData,
} from './api';
import ImportPreview from './ImportPreview';
import { formatTemplate, importText } from './text';

export type ImportScreenState = 'idle' | 'uploading' | 'preview' | 'applying' | 'done' | 'error';

export interface ImportScreenProps {
  workspaceId: string;
}

interface TargetField {
  value: string;
  label: string;
}

const TARGET_FIELDS: readonly TargetField[] = [
  { value: 'name', label: 'Recipe name' },
  { value: 'style', label: 'Style' },
  { value: 'equipment', label: 'Equipment' },
  { value: 'kind', label: 'Kind' },
  { value: 'ignore', label: 'Do not import' },
];

function normalizeColumn(column: string): string {
  return column.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function guessTarget(column: string): string {
  const normalized = normalizeColumn(column);
  if (normalized === 'name' || normalized === 'recipename' || normalized === 'title') {
    return 'name';
  }
  if (normalized === 'style') return 'style';
  if (normalized === 'equipment' || normalized === 'equipmentname') return 'equipment';
  if (normalized === 'kind' || normalized === 'type') return 'kind';
  return 'ignore';
}

function sourceColumns(preview: ImportPreviewData): string[] {
  const columns: string[] = [];
  const seen = new Set<string>();
  for (const recipe of preview.recipes) {
    const source: unknown = recipe.source;
    if (typeof source !== 'object' || source === null) continue;
    for (const column of Object.keys(source)) {
      if (seen.has(column)) continue;
      seen.add(column);
      columns.push(column);
    }
  }
  return columns;
}

function defaultMapping(columns: string[]): ImportMapping {
  const mapping: ImportMapping = {};
  for (const column of columns) {
    mapping[column] = guessTarget(column);
  }
  return mapping;
}

export default function ImportScreen({ workspaceId }: ImportScreenProps) {
  const strings = importText();

  const [state, setState] = useState<ImportScreenState>('idle');
  const [format, setFormat] = useState<ImportFormat>(IMPORT_FORMATS[0]);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreviewData | null>(null);
  const [applyResult, setApplyResult] = useState<ApplyResult | null>(null);
  const [mapping, setMapping] = useState<ImportMapping>({});
  const [mappingConfirmed, setMappingConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inputKey, setInputKey] = useState(0);
  const [retryOp, setRetryOp] = useState<'upload' | 'apply'>('upload');

  const createKeyRef = useRef<string | null>(null);
  const applyKeyRef = useRef<string | null>(null);

  const busy = state === 'uploading' || state === 'applying';
  const columns = preview ? sourceColumns(preview) : [];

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
    setApplyResult(null);
    setMapping({});
    setMappingConfirmed(false);
    applyKeyRef.current = null;
    setRetryOp('upload');
    setState('uploading');
    try {
      const result = await createImport(
        workspaceId,
        { format, file, sourceName: file.name },
        createKey,
      );
      const resultColumns = sourceColumns(result);
      applyKeyRef.current = newIdempotencyKey();
      setPreview(result);
      setMapping(defaultMapping(resultColumns));
      setMappingConfirmed(resultColumns.length === 0);
      setApplyResult(null);
      setState('preview');
    } catch (caught) {
      setError(errorMessage(caught) || strings.error);
      setState('error');
    }
  }, [file, format, strings, workspaceId]);

  const apply = useCallback(async () => {
    if (!preview || !mappingConfirmed) {
      return;
    }
    const applyKey = applyKeyRef.current ?? newIdempotencyKey();
    applyKeyRef.current = applyKey;

    setError(null);
    setRetryOp('apply');
    setState('applying');
    try {
      const result = await applyImport(workspaceId, preview.id, mapping, applyKey);
      setApplyResult(result);
      setState('done');
    } catch (caught) {
      setError(errorMessage(caught) || strings.error);
      setState('error');
    }
  }, [mapping, mappingConfirmed, preview, strings, workspaceId]);

  const reset = useCallback(() => {
    createKeyRef.current = null;
    applyKeyRef.current = null;
    setFile(null);
    setPreview(null);
    setApplyResult(null);
    setMapping({});
    setMappingConfirmed(false);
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
    setMapping({});
    setMappingConfirmed(false);
    setError(null);
    setState('idle');
  };

  const onFormatChange = (event: ChangeEvent<HTMLSelectElement>) => {
    createKeyRef.current = null;
    applyKeyRef.current = null;
    setFormat(event.target.value as ImportFormat);
    setPreview(null);
    setApplyResult(null);
    setMapping({});
    setMappingConfirmed(false);
    setError(null);
    setState('idle');
  };

  const onMappingChange = (column: string, value: string) => {
    setMapping((current) => ({ ...current, [column]: value }));
    setMappingConfirmed(false);
  };

  const onMappingConfirm = (event: ChangeEvent<HTMLInputElement>) => {
    setMappingConfirmed(event.target.checked);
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
        <h1 className="imports__title">{strings.title}</h1>
        <p className="imports__subtitle">{strings.subtitle}</p>
      </header>

      <form className="imports__form" data-testid="import-form" onSubmit={onSubmit}>
        <div className="imports__field">
          <label className="imports__label" htmlFor="import-format">
            {strings.formatLabel}
          </label>
          <select
            className="imports__select"
            id="import-format"
            value={format}
            disabled={busy}
            onChange={onFormatChange}
          >
            {IMPORT_FORMATS.map((value) => (
              <option key={value} value={value}>
                {strings.formats[value]}
              </option>
            ))}
          </select>
        </div>

        <div className="imports__field">
          <label className="imports__label" htmlFor="import-file">
            {strings.fileLabel}
          </label>
          <input
            className="imports__file"
            id="import-file"
            key={inputKey}
            type="file"
            accept=".xml,.json,.beerxml,.beerjson,.bsmx,.txt"
            disabled={busy}
            onChange={onFileChange}
          />
          <p className="imports__hint">{strings.fileHint}</p>
        </div>

        <div className="imports__actions">
          <button
            className="imports__button imports__button--primary"
            type="submit"
            disabled={busy}
          >
            {state === 'uploading' ? strings.uploading : strings.upload}
          </button>
          <button
            className="imports__button imports__button--ghost"
            type="button"
            onClick={reset}
            disabled={busy}
          >
            {strings.reset}
          </button>
        </div>
      </form>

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
            <button
              className="imports__button imports__button--danger"
              type="button"
              onClick={onRetry}
            >
              {strings.retry}
            </button>
          </div>
        )}
      </div>

      {preview && state !== 'idle' && state !== 'uploading' && (
        <>
          <section className="imports__mapping" data-testid="import-mapping">
            <header className="imports__mapping-header">
              <h2 className="imports__mapping-title">Match source columns</h2>
              <p className="imports__mapping-hint">
                Choose the recipe field for each source column. Confirm the mapping before you apply
                the import.
              </p>
            </header>

            {columns.length === 0 ? (
              <p className="imports__muted">No source columns found in the preview.</p>
            ) : (
              <div className="imports__mapping-table-wrap">
                <table className="imports__mapping-table">
                  <thead>
                    <tr>
                      <th scope="col">Source column</th>
                      <th scope="col">Recipe field</th>
                    </tr>
                  </thead>
                  <tbody>
                    {columns.map((column) => (
                      <tr key={column}>
                        <td className="imports__mapping-source">{column}</td>
                        <td>
                          <select
                            className="imports__mapping-select"
                            aria-label={`Map ${column}`}
                            value={mapping[column] ?? 'ignore'}
                            disabled={busy}
                            onChange={(event) => {
                              onMappingChange(column, event.target.value);
                            }}
                          >
                            {TARGET_FIELDS.map((field) => (
                              <option key={field.value} value={field.value}>
                                {field.label}
                              </option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <label className="imports__mapping-confirm">
              <input
                type="checkbox"
                data-testid="import-confirm-mapping"
                checked={mappingConfirmed}
                disabled={busy}
                onChange={onMappingConfirm}
              />
              I confirm this mapping.
            </label>
          </section>

          <ImportPreview
            preview={preview}
            strings={strings}
            busy={state === 'applying'}
            applied={state === 'done'}
            canApply={mappingConfirmed}
            onApply={() => {
              void apply();
            }}
          />
        </>
      )}
    </section>
  );
}
