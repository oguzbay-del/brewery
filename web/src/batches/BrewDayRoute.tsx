import { useEffect, useState } from 'react';
import { useText } from '../i18n/useText';
import { StateView } from '../kit';
import { getBatch, type Batch } from './api';
import BrewDayHost from './BrewDayHost';
import { batchText } from './text';
import { Button } from '../kit/Button/Button';

interface BrewDayRouteProps {
  workspaceId: string;
  batchId: string;
  canRecord: boolean;
  onBack: () => void;
}

type Load = { key: string; batch: Batch | null };

/** E04 with its own address: the "back to brew day" strip (E60) opens it. */
export default function BrewDayRoute({
  workspaceId,
  batchId,
  canRecord,
  onBack,
}: BrewDayRouteProps) {
  const loading = useText('ui.shell.loading');
  const strings = batchText();
  const [attempt, setAttempt] = useState(0);
  const [load, setLoad] = useState<Load | null>(null);
  const key = JSON.stringify([workspaceId, batchId, attempt]);

  useEffect(() => {
    const controller = new AbortController();
    getBatch(workspaceId, batchId, controller.signal).then(
      (batch) => {
        if (!controller.signal.aborted) setLoad({ key, batch });
      },
      () => {
        if (!controller.signal.aborted) setLoad({ key, batch: null });
      },
    );
    return () => controller.abort();
  }, [workspaceId, batchId, key]);

  if (load?.key !== key) return <StateView kind="loading" title={loading} />;
  const { batch } = load;
  if (!batch) {
    return (
      <StateView
        kind="error"
        title={strings.error}
        action={
          <Button
            variant="secondary"
            type="button"
            onClick={() => setAttempt((value) => value + 1)}
          >
            {strings.retry}
          </Button>
        }
      />
    );
  }
  return (
    <BrewDayHost
      workspaceId={workspaceId}
      batchId={batch.id}
      batchName={batch.name}
      batchStage={batch.stage}
      onBatchChanged={(changed) => setLoad({ key, batch: changed })}
      workspaceCanRecord={canRecord}
      onBack={onBack}
    />
  );
}
