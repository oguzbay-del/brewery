import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { formatNumber, withUnit } from '../../i18n/numbers';
import { Button } from '../../kit';
import { ApiError } from '../../api/errors';
import {
  E47Screen,
  NO_EQUIPMENT,
  type E47EquipmentMode,
  type E47Line,
  type E47Mode,
  type E47ScreenState,
} from './E47Screen';
import { listEquipment, type Equipment } from '../../equipment/api';
import { WATER_AGENTS } from '../../batches/paper/sheetModel';
import { useTranslate } from '../../i18n/useText';
import {
  getRecipeVersion,
  saveScaled,
  scaleRecipeVersion,
  type LineSections,
  type RecipeLine,
  type RecipeVersionLines,
  type ScaledRecipe,
} from './api';
import { e47Text, type E47Text } from './text';
import { TargetAdjustPanel } from '../../recipes/adjust/TargetAdjustPanel';
import { getVersionWithEtag, type VersionWithEtag } from '../../recipes/adjust/api';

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

type Translate = ReturnType<typeof useTranslate>;

function amount(line: RecipeLine | undefined, kgUnit: string, litreUnit: string): string {
  if (!line) return '';
  for (const key of amountKeys) {
    const value = line[key];
    if (typeof value === 'number') {
      // A misc amount is in L for a liquid, else in kg. Packs have no unit.
      const unit =
        key === 'amount_kg'
          ? kgUnit
          : key === 'amount'
            ? line.is_liquid === true
              ? litreUnit
              : kgUnit
            : undefined;
      return withUnit(formatNumber(value), unit);
    }
  }
  return '';
}

/** A water addition has no name, only an agent. An agent without a text shows its server name. */
function lineName(line: RecipeLine, translate: Translate): string {
  if (typeof line.name === 'string') return line.name;
  if (typeof line.agent !== 'string') return '';
  const key = WATER_AGENTS[line.agent];
  return key ? translate(key) : line.agent;
}

function buildLines(
  text: E47Text,
  translate: Translate,
  original: LineSections,
  scaled: LineSections | null,
): E47Line[] {
  const lines: E47Line[] = [];
  for (const section of sections) {
    (original[section] ?? []).forEach((line, index) => {
      lines.push({
        id: `${section}-${index}`,
        name: lineName(line, translate),
        original: amount(line, text.unitKg, text.volumeUnit),
        scaled: scaled ? amount(scaled[section]?.[index], text.unitKg, text.volumeUnit) : '',
      });
    });
  }
  return lines;
}

export function E47Route(props: E47RouteProps) {
  return <E47RouteContent key={JSON.stringify([props.workspaceId, props.versionId])} {...props} />;
}

function E47RouteContent({ workspaceId, versionId }: E47RouteProps) {
  const text = e47Text();
  const translate = useTranslate();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [mode, setMode] = useState<E47Mode>('factor');
  const [value, setValue] = useState<number | null>(null);
  const [valueError, setValueError] = useState<string>();
  const [profiles, setProfiles] = useState<Equipment[]>([]);
  const [equipmentId, setEquipmentId] = useState(NO_EQUIPMENT);
  const [equipmentMode, setEquipmentMode] = useState<E47EquipmentMode>('target');
  const [scaled, setScaled] = useState<ScaledRecipe | null>(null);
  const [forbidden, setForbidden] = useState(false);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const [current, setCurrent] = useState<VersionWithEtag | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [applyMessage, setApplyMessage] = useState<string>();
  const [applyCount, setApplyCount] = useState(0);
  const previewRequestId = useRef(0);

  const invalidatePreview = useCallback(() => {
    previewRequestId.current += 1;
    setIsPreviewing(false);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    getRecipeVersion(workspaceId, versionId, controller.signal)
      .then((version) => {
        if (controller.signal.aborted) return;
        setScaled(null);
        setValueError(undefined);
        setForbidden(false);
        setLoad({ kind: 'ready', version });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setLoad({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      });
    return () => {
      controller.abort();
      previewRequestId.current += 1;
    };
  }, [workspaceId, versionId, attempt]);

  // Without the list the screen still scales by factor or volume.
  useEffect(() => {
    const controller = new AbortController();
    listEquipment(workspaceId, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setProfiles(list.items);
      })
      .catch(() => {
        if (!controller.signal.aborted) setProfiles([]);
      });
    return () => controller.abort();
  }, [workspaceId]);

  const onEquipmentChange = useCallback(
    (next: string) => {
      invalidatePreview();
      setEquipmentId(next);
      setScaled(null);
      setValueError(undefined);
    },
    [invalidatePreview],
  );

  const onEquipmentModeChange = useCallback(
    (next: E47EquipmentMode) => {
      invalidatePreview();
      setEquipmentMode(next);
      setScaled(null);
    },
    [invalidatePreview],
  );

  const retry = useCallback(() => {
    setLoad({ kind: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  // The panel stays mounted (no loading state), so that its save message does not disappear.
  const onTargetSaved = useCallback(() => {
    invalidatePreview();
    setScaled(null);
    setAttempt((n) => n + 1);
  }, [invalidatePreview]);

  const lines = useMemo(
    () => (load.kind === 'ready' ? buildLines(text, translate, load.version, scaled) : []),
    [load, scaled, text, translate],
  );

  const onModeChange = useCallback(
    (next: E47Mode) => {
      invalidatePreview();
      setMode(next);
      setValue(null);
      setScaled(null);
      setValueError(undefined);
    },
    [invalidatePreview],
  );

  const onValueChange = useCallback(
    (next: number | null) => {
      invalidatePreview();
      setValue(next);
    },
    [invalidatePreview],
  );

  const onPreview = useCallback(() => {
    setValueError(undefined);
    const withEquipment = equipmentId !== NO_EQUIPMENT;
    // With equipment an empty value means the batch volume of that equipment.
    if (value === null ? !withEquipment : !(value > 0)) {
      invalidatePreview();
      setValueError(text.valueRequired);
      return;
    }
    const requestId = ++previewRequestId.current;
    setIsPreviewing(true);
    setApplyMessage(undefined);
    setCurrent(null);
    // Read the version before the preview, so that a later change gives 412 on Apply.
    // Without it the preview still works and Apply is not shown.
    getVersionWithEtag(workspaceId, versionId)
      .catch(() => null)
      .then(async (loaded) => {
        const next = await scaleRecipeVersion(workspaceId, versionId, {
          ...(value === null
            ? {}
            : mode === 'factor'
              ? { factor: value }
              : { batch_volume_l: value }),
          ...(withEquipment ? { equipment_id: equipmentId, mode: equipmentMode } : {}),
        });
        if (previewRequestId.current !== requestId) return;
        setCurrent(loaded);
        setScaled(next);
      })
      .catch((error: unknown) => {
        if (previewRequestId.current !== requestId) return;
        const status = error instanceof ApiError ? error.status : null;
        if (status === 403) setForbidden(true);
        else if (status === 422) setValueError(text.previewRange);
        else setValueError(text.previewError);
      })
      .finally(() => {
        if (previewRequestId.current === requestId) setIsPreviewing(false);
      });
  }, [value, mode, equipmentId, equipmentMode, workspaceId, versionId, text, invalidatePreview]);

  const onApply = () => {
    if (!scaled || !current) return;
    setIsApplying(true);
    setApplyMessage(undefined);
    const equipment = equipmentId === NO_EQUIPMENT ? undefined : equipmentId;
    saveScaled(workspaceId, versionId, current, scaled, equipment)
      .then(() => {
        onTargetSaved();
        setApplyCount((n) => n + 1);
        setApplyMessage(text.applied);
      })
      .catch((error: unknown) => {
        const status = error instanceof ApiError ? error.status : null;
        if (status === 412) {
          invalidatePreview();
          setScaled(null);
          setAttempt((n) => n + 1);
          setApplyMessage(text.applyConflict);
        } else setApplyMessage(status === 403 ? text.applyForbidden : text.applyError);
      })
      .finally(() => setIsApplying(false));
  };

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
    <>
      <E47Screen
        title={text.title}
        description={text.description}
        state={state}
        modeLabel={text.mode}
        factorModeLabel={text.factorMode}
        volumeModeLabel={text.volumeMode}
        mode={mode}
        onModeChange={onModeChange}
        factorLabel={text.factor}
        volumeLabel={text.volume}
        volumeUnit={text.volumeUnit}
        value={value}
        onValueChange={onValueChange}
        valueError={valueError}
        equipment={
          profiles.length > 0
            ? {
                label: text.equipment,
                noneLabel: text.noEquipment,
                modeLabel: text.equipmentMode,
                targetModeLabel: text.targetMode,
                ratioModeLabel: text.ratioMode,
                options: profiles.map((p) => ({ value: p.id, label: p.name ?? p.id })),
                value: equipmentId,
                onChange: onEquipmentChange,
                mode: equipmentMode,
                onModeChange: onEquipmentModeChange,
              }
            : undefined
        }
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
            ? {
                label: text.summary,
                value: formatNumber(scaled.batch_volume_l),
                unit: text.volumeUnit,
              }
            : undefined
        }
        emptyTitle={text.emptyTitle}
      />
      {load.kind === 'ready' && !forbidden && (
        <div className="screen-e47">
          {(scaled?.og_reached === false || scaled?.ibu_reached === false) && (
            <p role="status">{text.targetNotReached}</p>
          )}
          {scaled && current?.version.status === 'draft' && (
            <Button variant="secondary" onPress={onApply} isDisabled={isApplying}>
              {text.apply}
            </Button>
          )}
          {scaled && current && current.version.status !== 'draft' && <p>{text.draftOnly}</p>}
          {applyMessage && <p role="status">{applyMessage}</p>}
          <TargetAdjustPanel
            key={applyCount}
            workspaceId={workspaceId}
            versionId={versionId}
            onSaved={onTargetSaved}
          />
        </div>
      )}
    </>
  );
}
