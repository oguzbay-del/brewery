import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { E20Screen, type E20ApprovalItem, type E20Labels } from './index';

const labels: E20Labels = {
  title: 'Inbox',
  description: 'Pending approvals',
  loadingTitle: 'Loading',
  emptyTitle: 'Nothing pending',
  emptyDescription: 'All done',
  errorTitle: 'Failed',
  errorDescription: 'Try again',
  retry: 'Retry',
  permissionTitle: 'No access',
  permissionDescription: 'You cannot approve',
  tableLabel: 'Approvals',
  columnTitle: 'Item',
  columnType: 'Type',
  columnRequester: 'Requester',
  columnRequestedAt: 'Requested',
  columnStatus: 'Status',
  columnActions: 'Actions',
  kindRecipe: 'Recipe',
  kindRelease: 'Release',
  approve: 'Approve',
  reject: 'Reject',
};

const items: E20ApprovalItem[] = [
  {
    id: 'a1',
    kind: 'recipe',
    title: 'Pale Ale v3',
    requester: 'Ada',
    requestedAt: '2026-12-01',
    statusLabel: 'Pending',
    statusTone: 'warning',
  },
  {
    id: 'a2',
    kind: 'release',
    title: 'Lot 42',
    requester: 'Bo',
    requestedAt: '2026-12-02',
    statusLabel: 'Pending',
    statusTone: 'warning',
  },
];

afterEach(cleanup);

describe('E20Screen', () => {
  it('renders rows and fires actions', () => {
    const onApprove = vi.fn();
    const onReject = vi.fn();
    render(
      <E20Screen
        labels={labels}
        state="ready"
        hasPermission
        items={items}
        onApprove={onApprove}
        onReject={onReject}
      />,
    );
    expect(screen.getByText('Pale Ale v3')).toBeTruthy();
    expect(screen.getByText('Release')).toBeTruthy();
    fireEvent.click(screen.getAllByRole('button', { name: 'Approve' }).at(0) as HTMLElement);
    fireEvent.click(screen.getAllByRole('button', { name: 'Reject' }).at(1) as HTMLElement);
    expect(onApprove).toHaveBeenCalledWith('a1');
    expect(onReject).toHaveBeenCalledWith('a2');
  });

  it('shows loading', () => {
    render(<E20Screen labels={labels} state="loading" hasPermission items={[]} />);
    expect(screen.getByText('Loading')).toBeTruthy();
  });

  it('shows empty', () => {
    render(<E20Screen labels={labels} state="ready" hasPermission items={[]} />);
    expect(screen.getByText('Nothing pending')).toBeTruthy();
  });

  it('shows error with retry', () => {
    const onRetry = vi.fn();
    render(<E20Screen labels={labels} state="error" hasPermission items={[]} onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalled();
  });

  it('shows permission message and no table', () => {
    render(<E20Screen labels={labels} state="ready" hasPermission={false} items={items} />);
    expect(screen.getByText('No access')).toBeTruthy();
    expect(screen.queryByText('Pale Ale v3')).toBeNull();
  });
});
