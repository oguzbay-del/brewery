import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({
  listReviewQueue: vi.fn(),
  approveVersion: vi.fn(),
  releaseVersion: vi.fn(),
  rejectVersion: vi.fn(),
}));
vi.mock('./api', () => api);

import { E20Route } from './E20Route';
import { e20Text } from './text';

const text = e20Text('en');

const inReview = {
  version_id: 'v1',
  recipe_id: 'r1',
  recipe_name: 'Pale Ale',
  number: 3,
  review_state: 'in_review',
  requested_by: 'u1',
  requested_at: '2026-12-01T09:00:00Z',
  version: 4,
};
const approved = {
  ...inReview,
  version_id: 'v2',
  recipe_name: 'Stout',
  number: 1,
  review_state: 'approved',
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E20Route', () => {
  it('lists versions in review and approved versions that wait for release', async () => {
    api.listReviewQueue.mockResolvedValue({ items: [inReview, approved] });
    render(<E20Route workspaceId="w" />);
    expect(await screen.findByText('Pale Ale v3')).toBeInTheDocument();
    expect(screen.getByText('Stout v1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: text.release })).toBeInTheDocument();
    // Only the version in review can be rejected.
    expect(screen.getAllByRole('button', { name: text.reject })).toHaveLength(1);
    expect(api.listReviewQueue).toHaveBeenCalledWith('w');
  });

  it('approves a version in review and reloads the list', async () => {
    api.listReviewQueue.mockResolvedValueOnce({ items: [inReview] });
    api.listReviewQueue.mockResolvedValueOnce({ items: [] });
    api.approveVersion.mockResolvedValue({});
    render(<E20Route workspaceId="w" />);
    fireEvent.click(await screen.findByRole('button', { name: text.approve }));
    expect(api.approveVersion).toHaveBeenCalledWith('w', inReview);
    expect(await screen.findByText(text.emptyTitle)).toBeInTheDocument();
  });

  it('releases an approved version', async () => {
    api.listReviewQueue.mockResolvedValue({ items: [approved] });
    api.releaseVersion.mockResolvedValue({});
    render(<E20Route workspaceId="w" />);
    fireEvent.click(await screen.findByRole('button', { name: text.release }));
    expect(api.releaseVersion).toHaveBeenCalledWith('w', approved);
    expect(api.approveVersion).not.toHaveBeenCalled();
  });

  it('rejects with the reason from the dialog', async () => {
    api.listReviewQueue.mockResolvedValue({ items: [inReview] });
    api.rejectVersion.mockResolvedValue({});
    render(<E20Route workspaceId="w" />);
    fireEvent.click(await screen.findByRole('button', { name: text.reject }));
    fireEvent.change(await screen.findByLabelText(text.rejectReason), {
      target: { value: ' Too bitter ' },
    });
    const dialog = screen.getByRole('dialog');
    fireEvent.click(
      Array.from(dialog.querySelectorAll('button')).find(
        (b) => b.textContent === text.rejectConfirm,
      )!,
    );
    await waitFor(() =>
      expect(api.rejectVersion).toHaveBeenCalledWith('w', inReview, 'Too bitter'),
    );
  });

  it('does not reject without a reason', async () => {
    api.listReviewQueue.mockResolvedValue({ items: [inReview] });
    render(<E20Route workspaceId="w" />);
    fireEvent.click(await screen.findByRole('button', { name: text.reject }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.click(
      Array.from(dialog.querySelectorAll('button')).find(
        (b) => b.textContent === text.rejectConfirm,
      )!,
    );
    expect(await screen.findByText(text.reasonRequired)).toBeInTheDocument();
    expect(api.rejectVersion).not.toHaveBeenCalled();
  });

  it('shows a conflict notice and reloads after 412', async () => {
    api.listReviewQueue.mockResolvedValue({ items: [inReview] });
    api.approveVersion.mockRejectedValue(new ApiError(412, null));
    render(<E20Route workspaceId="w" />);
    fireEvent.click(await screen.findByRole('button', { name: text.approve }));
    expect(await screen.findByText(text.actionConflict)).toBeInTheDocument();
    await waitFor(() => expect(api.listReviewQueue).toHaveBeenCalledTimes(2));
  });

  it('shows the permission state on 403', async () => {
    api.listReviewQueue.mockRejectedValue(new ApiError(403, null));
    render(<E20Route workspaceId="w" />);
    expect(await screen.findByText(text.permissionTitle)).toBeInTheDocument();
  });

  it('shows an error with retry on other failures', async () => {
    api.listReviewQueue.mockRejectedValueOnce(new ApiError(500, null));
    api.listReviewQueue.mockResolvedValueOnce({ items: [] });
    render(<E20Route workspaceId="w" />);
    fireEvent.click(await screen.findByRole('button', { name: text.retry }));
    expect(await screen.findByText(text.emptyTitle)).toBeInTheDocument();
  });

  it('drops the notice of the old workspace when the workspace changes', async () => {
    api.listReviewQueue.mockResolvedValueOnce({ items: [inReview] });
    api.listReviewQueue.mockResolvedValueOnce({ items: [] });
    api.approveVersion.mockRejectedValue(new ApiError(500, null));
    const view = render(<E20Route workspaceId="w1" />);
    fireEvent.click(await screen.findByRole('button', { name: text.approve }));
    expect(await screen.findByText(text.actionFailed)).toBeInTheDocument();
    view.rerender(<E20Route workspaceId="w2" />);
    expect(await screen.findByText(text.emptyTitle)).toBeInTheDocument();
    expect(screen.queryByText(text.actionFailed)).not.toBeInTheDocument();
    expect(api.listReviewQueue).toHaveBeenLastCalledWith('w2');
  });
});
