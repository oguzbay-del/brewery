import { Button, Callout, DataTable, StateView, StatusBadge } from '../../kit';
import type { DataTableColumn, StatusTone } from '../../kit';
import './E20Screen.css';
import { Heading } from '../../kit/Elements/Elements';

export type E20ApprovalKind = 'recipe' | 'release';
export type E20ApprovalTone = StatusTone;

export interface E20ApprovalItem {
  id: string;
  kind: E20ApprovalKind;
  title: string;
  requester: string;
  requestedAt: string;
  statusLabel: string;
  statusTone: E20ApprovalTone;
  /** Label of the approve button for this row. The default is `labels.approve`. */
  approveLabel?: string;
  /** False hides the reject button (for example a release step). The default is true. */
  canReject?: boolean;
}

export interface E20Labels {
  title: string;
  description: string;
  loadingTitle: string;
  emptyTitle: string;
  emptyDescription: string;
  errorTitle: string;
  errorDescription: string;
  retry: string;
  permissionTitle: string;
  permissionDescription: string;
  tableLabel: string;
  columnTitle: string;
  columnType: string;
  columnRequester: string;
  columnRequestedAt: string;
  columnStatus: string;
  columnActions: string;
  kindRecipe: string;
  kindRelease: string;
  approve: string;
  reject: string;
}

export interface E20ScreenProps {
  labels: E20Labels;
  state: 'ready' | 'loading' | 'error';
  hasPermission: boolean;
  items: E20ApprovalItem[];
  onRetry?: () => void;
  onApprove?: (id: string) => void;
  onReject?: (id: string) => void;
}

export function E20Screen({
  labels,
  state,
  hasPermission,
  items,
  onRetry,
  onApprove,
  onReject,
}: E20ScreenProps) {
  const kindLabel = (kind: E20ApprovalKind): string =>
    kind === 'recipe' ? labels.kindRecipe : labels.kindRelease;

  const columns: DataTableColumn<E20ApprovalItem>[] = [
    { id: 'title', header: labels.columnTitle, isRowHeader: true, render: (row) => row.title },
    { id: 'kind', header: labels.columnType, render: (row) => kindLabel(row.kind) },
    { id: 'requester', header: labels.columnRequester, render: (row) => row.requester },
    { id: 'requestedAt', header: labels.columnRequestedAt, render: (row) => row.requestedAt },
    {
      id: 'status',
      header: labels.columnStatus,
      render: (row) => <StatusBadge tone={row.statusTone} label={row.statusLabel} />,
    },
    {
      id: 'actions',
      header: labels.columnActions,
      render: (row) => (
        <div className="e20-screen__actions">
          <Button size="sm" variant="secondary" onPress={() => onApprove?.(row.id)}>
            {row.approveLabel ?? labels.approve}
          </Button>
          {row.canReject !== false && (
            <Button size="sm" variant="secondary" onPress={() => onReject?.(row.id)}>
              {labels.reject}
            </Button>
          )}
        </div>
      ),
    },
  ];

  let body;
  if (!hasPermission) {
    body = (
      <Callout tone="warning" title={labels.permissionTitle}>
        {labels.permissionDescription}
      </Callout>
    );
  } else if (state === 'loading') {
    body = <StateView kind="loading" title={labels.loadingTitle} />;
  } else if (state === 'error') {
    body = (
      <StateView
        kind="error"
        title={labels.errorTitle}
        description={labels.errorDescription}
        action={onRetry ? <Button onPress={onRetry}>{labels.retry}</Button> : undefined}
      />
    );
  } else if (items.length === 0) {
    body = (
      <StateView kind="empty" title={labels.emptyTitle} description={labels.emptyDescription} />
    );
  } else {
    body = <DataTable aria-label={labels.tableLabel} columns={columns} rows={items} />;
  }

  return (
    <section className="e20-screen" aria-labelledby="e20-heading" data-screen="E20">
      <header className="e20-screen__header">
        <Heading level={1} id="e20-heading">
          {labels.title}
        </Heading>
        <p>{labels.description}</p>
      </header>
      <div className="e20-screen__panel">{body}</div>
    </section>
  );
}
