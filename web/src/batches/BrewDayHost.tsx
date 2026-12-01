import { useEffect, useRef } from 'react';
import { resolveLocale } from '../i18n/catalog';
import { useModuleAccess } from '../modules/ModulesProvider';
import { BrewDayScreen } from './brew-day/BrewDayScreen';
import { batchText } from './text';

interface BrewDayHostProps {
  workspaceId: string;
  batchId: string;
  batchName: string;
  workspaceCanRecord: boolean;
  onBack: () => void;
}

export default function BrewDayHost({
  workspaceId,
  batchId,
  batchName,
  workspaceCanRecord,
  onBack,
}: BrewDayHostProps) {
  const strings = batchText();
  const moduleAccess = useModuleAccess('core');
  const hostRef = useRef<HTMLElement>(null);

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
        <button type="button" onClick={onBack}>
          {strings.backToSummary}
        </button>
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
      />
    </section>
  );
}
