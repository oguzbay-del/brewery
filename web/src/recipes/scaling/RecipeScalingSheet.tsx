import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { StateView } from '../../kit';
import { getRecipeVersion, previewRecipeScale, type ScalePreview } from './api';
import './recipe-scaling.css';

type SourceVersion = { batch_volume_l: number; status: string };
type SectionName = 'fermentables' | 'hops' | 'yeasts' | 'miscs' | 'water_additions';

export interface RecipeScalingLabels {
  title: string;
  sourceVolume: string;
  targetVolume: string;
  volumeUnit: string;
  preview: string;
  cancel: string;
  apply: string;
  loading: string;
  error: string;
  retry: string;
  invalidTarget: string;
  readOnly: string;
  ingredients: string;
  sections: Record<SectionName, string>;
  summary: string;
  noSummary: string;
  kilogramUnit: string;
  literUnit: string;
  packUnit: string;
}

export interface RecipeScalingSheetProps {
  workspaceId: string;
  versionId: string;
  labels: RecipeScalingLabels;
  readOnly?: boolean;
  onCancel: () => void;
  onApply: (preview: ScalePreview) => void;
  renderSummary: (summary: unknown) => ReactNode;
}

type SourceState =
  | { key: string; kind: 'loading' | 'error' }
  | { key: string; kind: 'ready'; source: SourceVersion };

type PreviewState =
  | { key: string; kind: 'idle' | 'pending' | 'error' }
  | { key: string; kind: 'ready'; preview: ScalePreview };

const sectionNames: SectionName[] = ['fermentables', 'hops', 'yeasts', 'miscs', 'water_additions'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseSourceVersion(value: unknown): SourceVersion {
  if (
    !isRecord(value) ||
    typeof value.batch_volume_l !== 'number' ||
    !Number.isFinite(value.batch_volume_l) ||
    value.batch_volume_l <= 0 ||
    typeof value.status !== 'string'
  ) {
    throw new Error('Invalid recipe version response');
  }
  return { batch_volume_l: value.batch_volume_l, status: value.status };
}

function parseScalePreview(value: unknown): ScalePreview {
  if (
    !isRecord(value) ||
    typeof value.factor !== 'number' ||
    !Number.isFinite(value.factor) ||
    typeof value.batch_volume_l !== 'number' ||
    !Number.isFinite(value.batch_volume_l) ||
    !sectionNames.every((section) => Array.isArray(value[section])) ||
    !('summary' in value)
  ) {
    throw new Error('Invalid recipe scale response');
  }
  return value as unknown as ScalePreview;
}

function lineName(line: Record<string, unknown>): string {
  if (typeof line.name === 'string') return line.name;
  if (typeof line.agent === 'string') return line.agent;
  return '';
}

function lineQuantity(line: Record<string, unknown>, labels: RecipeScalingLabels): string {
  if (typeof line.amount_kg === 'number') return `${line.amount_kg} ${labels.kilogramUnit}`;
  if (typeof line.amount === 'number') {
    return `${line.amount} ${line.is_liquid === true ? labels.literUnit : labels.kilogramUnit}`;
  }
  if (typeof line.packs === 'number') return `${line.packs} ${labels.packUnit}`;
  return '';
}

export default function RecipeScalingSheet(props: RecipeScalingSheetProps) {
  const key = JSON.stringify([props.workspaceId, props.versionId]);
  return <RecipeScalingSheetForVersion key={key} {...props} />;
}

function RecipeScalingSheetForVersion({
  workspaceId,
  versionId,
  labels,
  readOnly = false,
  onCancel,
  onApply,
  renderSummary,
}: RecipeScalingSheetProps) {
  const id = useId();
  const key = JSON.stringify([workspaceId, versionId]);
  const [sourceRetry, setSourceRetry] = useState(0);
  const sourceKey = `${key}:${sourceRetry}`;
  const [sourceState, setSourceState] = useState<SourceState>({
    key: sourceKey,
    kind: 'loading',
  });
  const [targetVolume, setTargetVolume] = useState('');
  const [previewState, setPreviewState] = useState<PreviewState>({ key, kind: 'idle' });
  const requestId = useRef(0);
  const sourceRequest = useRef<AbortController | null>(null);
  const scaleRequest = useRef<AbortController | null>(null);

  useEffect(() => {
    const request = new AbortController();
    sourceRequest.current = request;
    getRecipeVersion(workspaceId, versionId, request.signal).then(
      (value) => {
        if (!request.signal.aborted) {
          try {
            setSourceState({ key: sourceKey, kind: 'ready', source: parseSourceVersion(value) });
          } catch {
            setSourceState({ key: sourceKey, kind: 'error' });
          }
        }
      },
      () => {
        if (!request.signal.aborted) setSourceState({ key: sourceKey, kind: 'error' });
      },
    );
    return () => {
      request.abort();
      if (sourceRequest.current === request) sourceRequest.current = null;
    };
  }, [sourceKey, versionId, workspaceId]);

  useEffect(
    () => () => {
      requestId.current += 1;
      scaleRequest.current?.abort();
    },
    [key],
  );

  const source =
    sourceState.key === sourceKey && sourceState.kind === 'ready' ? sourceState.source : null;
  const currentPreview =
    previewState.key === `${key}:${targetVolume}` && previewState.kind === 'ready'
      ? previewState.preview
      : null;
  const effectiveReadOnly = readOnly || (source !== null && source.status !== 'draft');
  const targetNumber = Number(targetVolume);
  const targetIsValid =
    targetVolume.trim() !== '' && Number.isFinite(targetNumber) && targetNumber > 0;

  function invalidatePreview() {
    requestId.current += 1;
    scaleRequest.current?.abort();
    scaleRequest.current = null;
    setPreviewState({ key: `${key}:${targetVolume}`, kind: 'idle' });
  }

  function changeTarget(value: string) {
    requestId.current += 1;
    scaleRequest.current?.abort();
    scaleRequest.current = null;
    setTargetVolume(value);
    setPreviewState({ key: `${key}:${value}`, kind: 'idle' });
  }

  function submitPreview(event?: FormEvent) {
    event?.preventDefault();
    if (!source || !targetIsValid) return;

    scaleRequest.current?.abort();
    const request = new AbortController();
    scaleRequest.current = request;
    const currentRequestId = ++requestId.current;
    const previewKey = `${key}:${targetVolume}`;
    setPreviewState({ key: previewKey, kind: 'pending' });
    previewRecipeScale(
      workspaceId,
      versionId,
      { batch_volume_l: targetNumber },
      request.signal,
    ).then(
      (value) => {
        if (request.signal.aborted || currentRequestId !== requestId.current) return;
        try {
          setPreviewState({ key: previewKey, kind: 'ready', preview: parseScalePreview(value) });
        } catch {
          setPreviewState({ key: previewKey, kind: 'error' });
        }
      },
      () => {
        if (!request.signal.aborted && currentRequestId === requestId.current) {
          setPreviewState({ key: previewKey, kind: 'error' });
        }
      },
    );
  }

  function cancel() {
    sourceRequest.current?.abort();
    invalidatePreview();
    onCancel();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === 'Escape') {
      event.preventDefault();
      cancel();
    }
  }

  function applyPreview() {
    if (currentPreview && !effectiveReadOnly) onApply(currentPreview);
  }

  const currentSourceState =
    sourceState.key === sourceKey ? sourceState : ({ key: sourceKey, kind: 'loading' } as const);
  const currentPreviewState =
    previewState.key === `${key}:${targetVolume}`
      ? previewState
      : ({ key: `${key}:${targetVolume}`, kind: 'idle' } as const);

  return (
    <section
      className="recipe-scaling"
      role="dialog"
      aria-labelledby={`${id}-title`}
      onKeyDown={handleKeyDown}
    >
      <header className="recipe-scaling__header">
        <h2 id={`${id}-title`}>{labels.title}</h2>
        <button type="button" onClick={cancel}>
          {labels.cancel}
        </button>
      </header>
      {currentSourceState.kind === 'loading' && <StateView kind="loading" title={labels.loading} />}
      {currentSourceState.kind === 'error' && (
        <StateView
          kind="error"
          title={labels.error}
          action={
            <button type="button" onClick={() => setSourceRetry((retry) => retry + 1)}>
              {labels.retry}
            </button>
          }
        />
      )}
      {source && (
        <form className="recipe-scaling__content" onSubmit={submitPreview}>
          {effectiveReadOnly && (
            <p className="recipe-scaling__notice" role="status" aria-live="polite">
              {labels.readOnly}
            </p>
          )}
          <div className="recipe-scaling__volumes">
            <p>
              <span>{labels.sourceVolume}</span>
              <output>
                {source.batch_volume_l} {labels.volumeUnit}
              </output>
            </p>
            <div className="recipe-scaling__field">
              <label htmlFor={`${id}-target-volume`}>{labels.targetVolume}</label>
              <div className="recipe-scaling__target">
                <input
                  id={`${id}-target-volume`}
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={targetVolume}
                  aria-invalid={targetVolume !== '' && !targetIsValid}
                  aria-describedby={`${id}-validation`}
                  onChange={(event) => changeTarget(event.target.value)}
                />
                <span>{labels.volumeUnit}</span>
              </div>
            </div>
          </div>
          <p id={`${id}-validation`} className="recipe-scaling__validation" aria-live="polite">
            {targetVolume !== '' && !targetIsValid ? labels.invalidTarget : ''}
          </p>
          <div className="recipe-scaling__actions">
            <button
              type="submit"
              disabled={!targetIsValid || currentPreviewState.kind === 'pending'}
            >
              {labels.preview}
            </button>
            <button
              type="button"
              disabled={!currentPreview || effectiveReadOnly}
              onClick={applyPreview}
            >
              {labels.apply}
            </button>
          </div>
          {currentPreviewState.kind === 'pending' && (
            <StateView kind="loading" title={labels.loading} />
          )}
          {currentPreviewState.kind === 'error' && (
            <StateView
              kind="error"
              title={labels.error}
              action={
                <button type="button" onClick={() => submitPreview()}>
                  {labels.retry}
                </button>
              }
            />
          )}
          {currentPreview && (
            <section className="recipe-scaling__results" aria-live="polite">
              <h3>{labels.ingredients}</h3>
              <p>
                {currentPreview.batch_volume_l} {labels.volumeUnit}
              </p>
              {sectionNames.map((section) => (
                <section key={section} aria-label={labels.sections[section]}>
                  <h4>{labels.sections[section]}</h4>
                  <ul>
                    {currentPreview[section].map((line, index) => {
                      const record = line as unknown as Record<string, unknown>;
                      const name = lineName(record);
                      const quantity = lineQuantity(record, labels);
                      return (
                        <li key={('id' in line && line.id) || `${section}-${index}`}>
                          <span>{name}</span>
                          {quantity && <span>{quantity}</span>}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
              <section aria-label={labels.summary}>
                <h4>{labels.summary}</h4>
                {currentPreview.summary === null ? (
                  <p>{labels.noSummary}</p>
                ) : (
                  renderSummary(currentPreview.summary)
                )}
              </section>
            </section>
          )}
        </form>
      )}
    </section>
  );
}
