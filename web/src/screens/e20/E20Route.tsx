import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Callout, Dialog, TextField } from '../../kit';
import { ApiError } from '../../api/errors';
import { resolveLocale } from '../../i18n/catalog';
import { formatDay } from '../../i18n/dates';
import { E20Screen, type E20ApprovalItem } from './E20Screen';
import {
  approveVersion,
  listReviewQueue,
  rejectVersion,
  releaseVersion,
  type ReviewQueueItem,
} from './api';
import { ApprovalBox } from '../../trade/ApprovalBox';
import { e20Text, type E20Text } from './text';

export interface E20RouteProps {
  workspaceId: string;
  home?: boolean;
  /** Missing when the session did not give the permissions. */
  permissions?: readonly string[];
  go?: (hash: string) => void;
}

/** One of these sets lets a user decide a purchasing or sales document (`approval_list`). */
const TRADE_DECISIONS = [
  ['purchasing.approve', 'purchasing.view', 'cost.view'],
  ['sales.approve', 'sales.view'],
  ['workspace.manage', 'field.view'],
  ['complaints.view', 'complaints.manage', 'complaints.return'],
];

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; items: ReviewQueueItem[] }
  | { kind: 'failed'; status: number | null };

function toItem(text: E20Text, item: ReviewQueueItem): E20ApprovalItem {
  const inReview = item.review_state === 'in_review';
  return {
    id: item.version_id,
    kind: inReview ? 'recipe' : 'release',
    title: `${item.recipe_name} ${text.versionPrefix}${item.number}`,
    requester: text.requesterUnknown,
    requestedAt: formatDay(item.requested_at, resolveLocale()),
    statusLabel: inReview ? text.statusInReview : text.statusApproved,
    statusTone: inReview ? 'warning' : 'info',
    approveLabel: inReview ? text.approve : text.release,
    canReject: inReview,
  };
}

function E20Body({ workspaceId }: Pick<E20RouteProps, 'workspaceId'>) {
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
export function E20Route({ workspaceId, home = false, permissions, go }: E20RouteProps) {
  const decidesTrade =
    !home &&
    TRADE_DECISIONS.some((codes) => codes.every((code) => permissions?.includes(code) === true));
  // A person who decides only documents does not see the refusal of the recipe list.
  const decidesRecipes = !decidesTrade || permissions?.includes('recipe.approve') === true;
  return (
    <Fragment key={workspaceId}>
      {decidesRecipes && <E20Body workspaceId={workspaceId} />}
      {decidesTrade && go && <ApprovalBox workspaceId={workspaceId} go={go} />}
    </Fragment>
  );
}
