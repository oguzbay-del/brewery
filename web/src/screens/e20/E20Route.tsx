import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Callout, Dialog, TextField } from '../../kit';
import { ApiError } from '../../api/errors';
import { E20Screen, type E20ApprovalItem } from './E20Screen';
import {
  approveVersion,
  listReviewQueue,
  rejectVersion,
  releaseVersion,
  type ReviewQueueItem,
} from './api';
import { e20Text, type E20Text } from './text';

export interface E20RouteProps {
  workspaceId: string;
}

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; items: ReviewQueueItem[] }
  | { kind: 'failed'; status: number | null };

function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}

function toItem(text: E20Text, item: ReviewQueueItem): E20ApprovalItem {
  const inReview = item.review_state === 'in_review';
  return {
    id: item.version_id,
    kind: inReview ? 'recipe' : 'release',
    title: `${item.recipe_name} ${text.versionPrefix}${item.number}`,
    requester: text.requesterUnknown,
    requestedAt: formatDate(item.requested_at),
    statusLabel: inReview ? text.statusInReview : text.statusApproved,
    statusTone: inReview ? 'warning' : 'info',
    approveLabel: inReview ? text.approve : text.release,
    canReject: inReview,
  };
}

function E20Body({ workspaceId }: E20RouteProps) {
  const text = e20Text();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [notice, setNotice] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<ReviewQueueItem | null>(null);
  const [reason, setReason] = useState('');
  const requestId = useRef(0);

  const fetchQueue = useCallback(() => {
    requestId.current += 1;
    const current = requestId.current;
    listReviewQueue(workspaceId)
      .then((queue) => {
        if (current === requestId.current) setLoad({ kind: 'ready', items: queue.items });
      })
      .catch((error: unknown) => {
        if (current !== requestId.current) return;
        setLoad({ kind: 'failed', status: error instanceof ApiError ? error.status : null });
      });
  }, [workspaceId]);

  const refresh = useCallback(() => {
    setLoad({ kind: 'loading' });
    fetchQueue();
  }, [fetchQueue]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  const find = (id: string): ReviewQueueItem | undefined =>
    load.kind === 'ready' ? load.items.find((item) => item.version_id === id) : undefined;

  const run = (action: Promise<unknown>) => {
    setNotice(null);
    action
      .then(() => refresh())
      .catch((error: unknown) => {
        const stale = error instanceof ApiError && (error.status === 409 || error.status === 412);
        setNotice(stale ? text.actionConflict : text.actionFailed);
        if (stale) refresh();
      });
  };

  const onApprove = (id: string) => {
    const item = find(id);
    if (!item) return;
    run(
      item.review_state === 'in_review'
        ? approveVersion(workspaceId, item)
        : releaseVersion(workspaceId, item),
    );
  };

  const onReject = (id: string) => {
    const item = find(id);
    if (!item) return;
    setReason('');
    setRejecting(item);
  };

  const confirmReject = () => {
    const item = rejecting;
    setRejecting(null);
    if (!item) return;
    const trimmed = reason.trim();
    if (!trimmed) {
      setNotice(text.reasonRequired);
      return;
    }
    run(rejectVersion(workspaceId, item, trimmed));
  };

  const items = useMemo(
    () => (load.kind === 'ready' ? load.items.map((item) => toItem(text, item)) : []),
    [load, text],
  );
  const forbidden = load.kind === 'failed' && load.status === 403;
  let state: 'ready' | 'loading' | 'error' = 'ready';
  if (load.kind === 'loading') state = 'loading';
  else if (load.kind === 'failed' && !forbidden) state = 'error';

  return (
    <>
      {notice && <Callout tone="warning" title={notice} />}
      <E20Screen
        labels={text}
        state={state}
        hasPermission={!forbidden}
        items={items}
        onRetry={refresh}
        onApprove={onApprove}
        onReject={onReject}
      />
      <Dialog
        variant="confirmation"
        isOpen={rejecting !== null}
        onOpenChange={(open) => {
          if (!open) setRejecting(null);
        }}
        title={text.rejectTitle}
        cancelLabel={text.rejectCancel}
        confirmLabel={text.rejectConfirm}
        onConfirm={confirmReject}
      >
        <TextField label={text.rejectReason} value={reason} onChange={setReason} />
      </Dialog>
    </>
  );
}

/** E20 approval box. A new workspace starts with a fresh state. */
export function E20Route({ workspaceId }: E20RouteProps) {
  return <E20Body key={workspaceId} workspaceId={workspaceId} />;
}
