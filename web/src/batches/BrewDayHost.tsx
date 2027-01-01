import { useEffect, useMemo, useRef, useState } from 'react';
import { setOpenBrewDay } from '../brew-return/presence';
import { resolveLocale } from '../i18n/catalog';
import { useModuleAccess } from '../modules/ModulesProvider';
import { BrewDayScreen, type BrewDayScreenCallbacks } from './brew-day/BrewDayScreen';
import { getBrewDayPackage, listBrewDaySteps, updateBrewDayStep } from './brew-day/api';
import type { Batch } from './api';
import FermentationHandoffSheet from './FermentationHandoffSheet';
import { batchText } from './text';
import { Button } from '../kit/Button/Button';

interface BrewDayHostProps {
  workspaceId: string;
  batchId: string;
  batchName: string;
  workspaceCanRecord: boolean;
  onBack: () => void;
  /** Stage of the batch. The yeast step offers the move to fermentation with it. */
  batchStage?: string;
  onBatchChanged?: (batch: Batch) => void;
}

export default function BrewDayHost({
  workspaceId,
  batchId,
  batchName,
  workspaceCanRecord,
  onBack,
  batchStage,
  onBatchChanged,
}: BrewDayHostProps) {
  const strings = batchText();
  const moduleAccess = useModuleAccess('core');
  const hostRef = useRef<HTMLElement>(null);
  const mounted = useRef(true);
  const [writePending, setWritePending] = useState(false);

  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  const callbacks = useMemo<BrewDayScreenCallbacks>(
    () => ({
      listSteps: listBrewDaySteps,
      getPackage: getBrewDayPackage,
      updateStep: async (...args) => {
        setWritePending(true);
        try {
          return await updateBrewDayStep(...args);
        } finally {
          if (mounted.current) setWritePending(false);
        }
      },
    }),
    [],
  );

  // The return strip (E60) hides while this brew day is on the screen.
  useEffect(() => {
    setOpenBrewDay(batchId);
    return () => setOpenBrewDay(null);
  }, [batchId]);

  useEffect(() => {
    hostRef.current?.focus();
  }, [workspaceId, batchId]);

  return (
    <section
      ref={hostRef}
      className="batches__brew-day"
      aria-label={strings.brewDay.title}
      tabIndex={-1}
    >
      <div className="batches__brew-day-nav">
        <Button
          variant="secondary"
          type="button"
          isDisabled={writePending}
          aria-busy={writePending}
          onClick={onBack}
        >
          {strings.backToSummary}
        </Button>
        <span className="batches__brew-day-batch">
          {strings.batchName}: {batchName}
        </span>
      </div>
      <BrewDayScreen
        workspaceId={workspaceId}
        batchId={batchId}
        canRecord={moduleAccess === 'on' && workspaceCanRecord}
        inputSource="manual"
        labels={strings.brewDay}
        locale={resolveLocale()}
        callbacks={callbacks}
        onEditBusy={setWritePending}
        stepExtra={(step) =>
          batchStage !== undefined && (step.kind === 'pitch' || step.kind === 'ferment') ? (
            <FermentationHandoffSheet
              workspaceId={workspaceId}
              batchId={batchId}
              stage={batchStage}
              onMoved={(batch) => onBatchChanged?.(batch)}
            />
          ) : null
        }
      />
    </section>
  );
}
