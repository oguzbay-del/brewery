import { useEffect, useState } from 'react';
import { Button } from '../kit/Button/Button';
import { TextLink } from '../kit/Elements/Elements';
import { StateView } from '../kit/StateView/StateView';
import { useText } from '../i18n/useText';
import { fermentationHash } from '../shell/screenLinks';
import { recordAccess } from '../workspace/recordAccess';
import { useWorkspace } from '../workspace/useWorkspace';
import { getBatchSummary, type BatchSummaryData } from './api';
import BatchSummary from './BatchSummary';
import { batchText } from './text';
import './batches.css';

export interface BatchSummaryRouteProps {
  workspaceId: string;
  batchId: string;
  /** Opens the batch list. A user with only a share of the batch has no list. */
  onClose: () => void;
}

type State = { kind: 'loading' } | { kind: 'error' } | { kind: 'ready'; summary: BatchSummaryData };

/** E15 as a page of one batch. It reads only that batch, so a shared batch opens here. */
export default function BatchSummaryRoute({
  workspaceId,
  batchId,
  onClose,
}: BatchSummaryRouteProps) {
  const strings = batchText();
  const fermentationTitle = useText('ui.fermentation.title');
  const { permissions, viaShare } = recordAccess(useWorkspace(), 'batch', batchId);
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [reload, setReload] = useState(0);
  const canRecord = permissions?.includes('batch.record') === true;

  useEffect(() => {
    const controller = new AbortController();
    getBatchSummary(workspaceId, batchId, controller.signal).then(
      (summary) => {
        if (!controller.signal.aborted) setState({ kind: 'ready', summary });
      },
      () => {
        if (!controller.signal.aborted) setState({ kind: 'error' });
      },
    );
    return () => controller.abort();
  }, [workspaceId, batchId, reload]);

  if (state.kind === 'loading') return <StateView kind="loading" title={strings.loading} />;
  if (state.kind === 'error') {
    return (
      <StateView
        kind="error"
        title={strings.error}
        action={
          <Button
            variant="secondary"
            type="button"
            onClick={() => {
              setState({ kind: 'loading' });
              setReload((value) => value + 1);
            }}
          >
            {strings.retry}
          </Button>
        }
      />
    );
  }
  return (
    <div className="batches__summary-flow">
      <BatchSummary
        summary={state.summary}
        strings={strings}
        onClose={viaShare ? undefined : onClose}
        workspaceId={workspaceId}
        batchId={batchId}
        canRecord={canRecord}
        viaShare={viaShare}
      />
      {(canRecord || !viaShare) && (
        <TextLink href={fermentationHash(batchId)}>{fermentationTitle}</TextLink>
      )}
    </div>
  );
}
