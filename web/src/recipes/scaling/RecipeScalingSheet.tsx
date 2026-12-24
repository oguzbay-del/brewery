import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { ApiError } from '../../api/errors';
import { StateView } from '../../kit';
import { getRecipeVersion, previewRecipeScale, type ScalePreview, type SourceVersion } from './api';
import './recipe-scaling.css';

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
  forbidden: string;
  empty: string;
  ingredients: string;
  sections: Record<SectionName, string>;
  summary: string;
  noSummary: string;
  kilogramUnit: string;
  literUnit: string;
  packUnit: string;
  applying: string;
  applyError: string;
}

export interface RecipeScalingSheetProps {
  workspaceId: string;
  versionId: string;
  labels: RecipeScalingLabels;
  readOnly?: boolean;
  onCancel: () => void;
  onApply: (preview: ScalePreview, idempotencyKey: string) => void | Promise<void>;
  renderSummary: (summary: unknown) => ReactNode;
}

type SourceState =
  | { key: string; kind: 'loading' | 'error' | 'forbidden' }
  | { key: string; kind: 'ready'; source: SourceVersion };

type PreviewState =
  | { key: string; kind: 'idle' | 'pending' | 'error' | 'invalid' | 'forbidden' }
  | { key: string; kind: 'ready'; preview: ScalePreview };

type ApplyState = {
  key: string;
  kind: 'idle' | 'pending' | 'error' | 'done';
};

const sectionNames: SectionName[] = ['fermentables', 'hops', 'yeasts', 'miscs', 'water_additions'];

function lineName(line: Record<string, unknown>): string {
  if (typeof line.name === 'string') return line.name;
  if (typeof line.agent === 'string') return line.agent;
  return '';
}

function lineQuantity(
  section: SectionName,
  line: Record<string, unknown>,
  labels: RecipeScalingLabels,
): string {
  if (section === 'yeasts' && line.use_packages !== false && typeof line.packs === 'number') {
    return `${line.packs}\u00A0${labels.packUnit}`;
  }
  if (typeof line.amount_kg === 'number') {
    const isExtract = section === 'hops' && line.form === 'co2_extract';
    return `${line.amount_kg}\u00A0${isExtract || (section === 'hops' && line.form === 'isomerized_extract') ? labels.literUnit : labels.kilogramUnit}`;
  }
  if (typeof line.amount === 'number') {
    return `${line.amount}\u00A0${line.is_liquid === true ? labels.literUnit : labels.kilogramUnit}`;
  }
  if (typeof line.packs === 'number') return `${line.packs}\u00A0${labels.packUnit}`;
  return '';
}

function isForbidden(error: unknown): boolean {
  return error instanceof ApiError && error.status === 403;
}

function isTargetInvalid(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    error.status === 422 &&
    error.errors.some(
      (issue) =>
        issue.code === 'out_of_range' &&
        (issue.field === '/factor' || issue.field === '/batch_volume_l'),
    )
  );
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
  const [applyState, setApplyState] = useState<ApplyState>({ key, kind: 'idle' });
  const requestId = useRef(0);
  const sourceRequest = useRef<AbortController | null>(null);
  const scaleRequest = useRef<AbortController | null>(null);
  const activePreviewKey = useRef<string | null>(null);
  const applyInFlight = useRef(false);
  const applyIntent = useRef<{ key: string; idempotencyKey: string } | null>(null);
  const dialog = useRef<HTMLElement | null>(null);
  const targetInput = useRef<HTMLInputElement | null>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  useEffect(() => {
    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialog.current?.focus();
    return () => previousFocus.current?.focus();
  }, []);

  useEffect(() => {
    const request = new AbortController();
    sourceRequest.current = request;
    getRecipeVersion(workspaceId, versionId, request.signal).then(
      (value) => {
        if (!request.signal.aborted) {
          setSourceState({ key: sourceKey, kind: 'ready', source: value });
        }
      },
      (error: unknown) => {
        if (!request.signal.aborted) {
          setSourceState({
            key: sourceKey,
            kind: isForbidden(error) ? 'forbidden' : 'error',
          });
        }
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
      activePreviewKey.current = null;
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
  const previewKey = `${key}:${targetVolume}`;
  const targetNumber = Number(targetVolume);
  const targetIsValid =
    targetVolume.trim() !== '' && Number.isFinite(targetNumber) && targetNumber > 0;

  function invalidatePreview() {
    requestId.current += 1;
    scaleRequest.current?.abort();
    scaleRequest.current = null;
    activePreviewKey.current = null;
    setPreviewState({ key: previewKey, kind: 'idle' });
    setApplyState({ key: previewKey, kind: 'idle' });
    applyIntent.current = null;
  }

  function changeTarget(value: string) {
    if (applyInFlight.current) return;
    requestId.current += 1;
    scaleRequest.current?.abort();
    scaleRequest.current = null;
    activePreviewKey.current = null;
    setTargetVolume(value);
    setPreviewState({ key: `${key}:${value}`, kind: 'idle' });
    setApplyState({ key: `${key}:${value}`, kind: 'idle' });
    applyIntent.current = null;
  }

  function submitPreview(event?: FormEvent) {
    event?.preventDefault();
    if (
      !source ||
      !targetIsValid ||
      applyInFlight.current ||
      activePreviewKey.current === previewKey
    )
      return;

    scaleRequest.current?.abort();
    const request = new AbortController();
    scaleRequest.current = request;
    activePreviewKey.current = previewKey;
    const currentRequestId = ++requestId.current;
    setPreviewState({ key: previewKey, kind: 'pending' });
    setApplyState({ key: previewKey, kind: 'idle' });
    applyIntent.current = null;
    previewRecipeScale(
      workspaceId,
      versionId,
      { batch_volume_l: targetNumber },
      request.signal,
    ).then(
      (value) => {
        if (activePreviewKey.current === previewKey) activePreviewKey.current = null;
        if (request.signal.aborted || currentRequestId !== requestId.current) return;
        setPreviewState({ key: previewKey, kind: 'ready', preview: value });
      },
      (error: unknown) => {
        if (activePreviewKey.current === previewKey) activePreviewKey.current = null;
        if (!request.signal.aborted && currentRequestId === requestId.current) {
          setPreviewState({
            key: previewKey,
            kind: isForbidden(error) ? 'forbidden' : isTargetInvalid(error) ? 'invalid' : 'error',
          });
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
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = Array.from(
      dialog.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
      ) ?? [],
    );
    if (focusable.length === 0) {
      event.preventDefault();
      dialog.current?.focus();
      return;
    }
    const first = focusable[0]!;
    const last = focusable[focusable.length - 1]!;
    if (
      event.shiftKey &&
      (document.activeElement === first || document.activeElement === dialog.current)
    ) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  async function applyPreview() {
    if (!currentPreview || effectiveReadOnly || applyInFlight.current || applyState.kind === 'done')
      return;
    const applyKey = previewKey;
    if (!applyIntent.current || applyIntent.current.key !== applyKey) {
      applyIntent.current = { key: applyKey, idempotencyKey: crypto.randomUUID() };
    }
    const intent = applyIntent.current;
    applyInFlight.current = true;
    setApplyState({ key: applyKey, kind: 'pending' });
    try {
      await onApply(structuredClone(currentPreview), intent.idempotencyKey);
      setApplyState({ key: applyKey, kind: 'done' });
    } catch {
      setApplyState({ key: applyKey, kind: 'error' });
    } finally {
      applyInFlight.current = false;
    }
  }

  const currentSourceState =
    sourceState.key === sourceKey ? sourceState : ({ key: sourceKey, kind: 'loading' } as const);
  const currentPreviewState =
    previewState.key === previewKey ? previewState : ({ key: previewKey, kind: 'idle' } as const);
  const currentApplyState =
    applyState.key === previewKey ? applyState : ({ key: previewKey, kind: 'idle' } as const);
  const noIngredients =
    currentPreview !== null &&
    sectionNames.every((section) => currentPreview[section].length === 0);

  useEffect(() => {
    if (currentSourceState.kind === 'ready') targetInput.current?.focus();
  }, [currentSourceState.kind]);

  return (
    <section
      ref={dialog}
      className="recipe-scaling"
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
      tabIndex={-1}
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
      {currentSourceState.kind === 'forbidden' && (
        <StateView kind="error" title={labels.forbidden} />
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
                {source.batch_volume_l}
                {'\u00A0'}
                {labels.volumeUnit}
              </output>
            </p>
            <div className="recipe-scaling__field">
              <label htmlFor={`${id}-target-volume`}>{labels.targetVolume}</label>
              <div className="recipe-scaling__target">
                <input
                  ref={targetInput}
                  id={`${id}-target-volume`}
                  type="number"
                  min="0"
                  step="any"
                  required
                  value={targetVolume}
                  aria-invalid={targetVolume !== '' && !targetIsValid}
                  aria-describedby={`${id}-validation`}
                  disabled={currentApplyState.kind === 'pending'}
                  onChange={(event) => changeTarget(event.target.value)}
                />
                <span>{labels.volumeUnit}</span>
              </div>
            </div>
          </div>
          <p id={`${id}-validation`} className="recipe-scaling__validation" aria-live="polite">
            {(targetVolume !== '' && !targetIsValid) || currentPreviewState.kind === 'invalid'
              ? labels.invalidTarget
              : ''}
          </p>
          <div className="recipe-scaling__actions">
            <button
              type="submit"
              disabled={
                !targetIsValid ||
                currentPreviewState.kind === 'pending' ||
                currentApplyState.kind === 'pending'
              }
            >
              {labels.preview}
            </button>
            <button
              type="button"
              disabled={
                !currentPreview ||
                effectiveReadOnly ||
                currentApplyState.kind === 'pending' ||
                currentApplyState.kind === 'done'
              }
              onClick={() => void applyPreview()}
            >
              {currentApplyState.kind === 'pending' ? labels.applying : labels.apply}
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
          {currentPreviewState.kind === 'invalid' && (
            <StateView kind="error" title={labels.invalidTarget} />
          )}
          {currentPreviewState.kind === 'forbidden' && (
            <StateView kind="error" title={labels.forbidden} />
          )}
          {currentApplyState.kind === 'error' && (
            <StateView
              kind="error"
              title={labels.applyError}
              action={
                <button type="button" onClick={() => void applyPreview()}>
                  {labels.retry}
                </button>
              }
            />
          )}
          {currentPreview && (
            <section className="recipe-scaling__results" aria-live="polite">
              <h3>{labels.ingredients}</h3>
              <p>
                {currentPreview.batch_volume_l}
                {'\u00A0'}
                {labels.volumeUnit}
              </p>
              {noIngredients && <StateView kind="empty" title={labels.empty} />}
              {!noIngredients &&
                sectionNames.map((section) => (
                  <section key={section} aria-label={labels.sections[section]}>
                    <h4>{labels.sections[section]}</h4>
                    <ul>
                      {currentPreview[section].map((line, index) => {
                        const record = line as unknown as Record<string, unknown>;
                        const name = lineName(record);
                        const quantity = lineQuantity(section, record, labels);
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
