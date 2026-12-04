import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '../../kit';
import { ApiError } from '../../api/errors';
import { E47Screen, type E47Line, type E47Mode, type E47ScreenState } from './E47Screen';
import {
  getRecipeVersion,
  scaleRecipeVersion,
  type LineSections,
  type RecipeLine,
  type RecipeVersionLines,
  type ScaledRecipe,
} from './api';
import { e47Text, type E47Text } from './text';

export interface E47RouteProps {
  workspaceId: string;
  versionId: string;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; version: RecipeVersionLines }
  | { kind: 'failed'; status: number | null };

const sections = ['fermentables', 'hops', 'yeasts', 'miscs', 'water_additions'] as const;
const amountKeys = ['amount_kg', 'amount', 'packs'] as const;

function amount(line: RecipeLine | undefined, kgUnit: string): string {
  if (!line) return '';
  for (const key of amountKeys) {
    const value = line[key];
    if (typeof value === 'number') return key === 'amount_kg' ? `${value} ${kgUnit}` : `${value}`;
  }
  return '';
}

function buildLines(text: E47Text, original: LineSections, scaled: LineSections | null): E47Line[] {
  const lines: E47Line[] = [];
  for (const section of sections) {
    (original[section] ?? []).forEach((line, index) => {
      lines.push({
        id: `${section}-${index}`,
        name: typeof line.name === 'string' ? line.name : '',
        original: amount(line, text.unitKg),
        scaled: scaled ? amount(scaled[section]?.[index], text.unitKg) : '',
      });
    });
  }
  return lines;
}

export function E47Route({ workspaceId, versionId }: E47RouteProps) {
  const text = e47Text();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<E47Mode>('factor');
  const [value, setValue] = useState<number | null>(null);
  const [valueError, setValueError] = useState<string>();
  const [scaled, setScaled] = useState<ScaledRecipe | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    getRecipeVersion(workspaceId, versionId, controller.signal)
      .then((version) => setLoad({ kind: 'ready', version }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      });
    return () => controller.abort();
  }, [workspaceId, versionId, attempt]);

  const retry = useCallback(() => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const lines = useMemo(
    () => (load.kind === 'ready' ? buildLines(text, load.version, scaled) : []),
    [load, scaled, text],
  );

  const onPreview = useCallback(() => {
    setValueError(undefined);
    if (value === null || !(value > 0)) {
      setValueError(text.valueRequired);
      return;
    }
    setIsPreviewing(true);
    scaleRecipeVersion(
      workspaceId,
      versionId,
      mode === 'factor' ? { factor: value } : { batch_volume_l: value },
    )
      .then(setScaled)
      .catch((error: unknown) => {
        const status = error instanceof ApiError ? error.status : null;
        if (status === 403) setForbidden(true);
        else if (status === 422) setValueError(text.previewRange);
        else setValueError(text.previewError);
      })
      .finally(() => setIsPreviewing(false));
  }, [value, mode, workspaceId, versionId, text]);

  let state: E47ScreenState | undefined;
  if (load.kind === 'loading') state = { kind: 'loading', title: text.loading };
  else if (load.kind === 'failed' || forbidden) {
    state =
      forbidden || (load.kind === 'failed' && load.status === 403)
        ? { kind: 'forbidden', title: text.forbiddenTitle }
        : {
            kind: 'error',
            title: text.errorTitle,
            action: <Button onPress={retry}>{text.retry}</Button>,
          };
  }

  return (
    <E47Screen
      title={text.title}
      description={text.description}
      state={state}
      modeLabel={text.mode}
      factorModeLabel={text.factorMode}
      volumeModeLabel={text.volumeMode}
      mode={mode}
      onModeChange={(next) => {
        setMode(next);
        setValue(null);
        setScaled(null);
        setValueError(undefined);
      }}
      factorLabel={text.factor}
      volumeLabel={text.volume}
      volumeUnit={text.volumeUnit}
      value={value}
      onValueChange={setValue}
      valueError={valueError}
      previewLabel={text.preview}
      onPreview={onPreview}
      isPreviewing={isPreviewing}
      tableLabel={text.table}
      nameHeader={text.name}
      originalHeader={text.original}
      scaledHeader={text.scaled}
      lines={lines}
      summary={
        scaled
          ? { label: text.summary, value: `${scaled.batch_volume_l}`, unit: text.volumeUnit }
          : undefined
      }
      emptyTitle={text.emptyTitle}
    />
  );
}
