import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '../api/errors';
import { SummaryScreen } from './SummaryScreen';
import * as api from './api';

const SUMMARY: api.WorkspaceSummary = {
  workspace: {
    id: 'ws-1',
    name: 'Test',
    mode: 'pro',
    region: 'eu',
    country: 'TR',
    created_at: '2024-01-01T00:00:00Z',
  },
  members: 3,
  open_requests: 1,
  access: { read_only: false, valid_until: null, trial_ends_at: null },
  subscriptions: [],
  grant_active: false,
};

describe('SummaryScreen', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('shows a clear state when the summary answers 503', async () => {
    vi.spyOn(api, 'getWorkspaceSummary').mockRejectedValue(
      new ApiError(503, { code: 'unavailable', title: 'x', status: 503 } as never),
    );
    render(<SummaryScreen locale="en" workspaceId="ws-1" onBack={() => {}} />);

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'inspect' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load summary' }));

    expect(await screen.findByText('Support panel is disabled')).toBeTruthy();
  });

  it('shows the summary after a reason is given', async () => {
    const spy = vi.spyOn(api, 'getWorkspaceSummary').mockResolvedValue(SUMMARY);
    render(<SummaryScreen locale="en" workspaceId="ws-1" onBack={() => {}} />);

    fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'inspect' } });
    fireEvent.click(screen.getByRole('button', { name: 'Load summary' }));
    await waitFor(() => expect(spy).toHaveBeenCalledWith('ws-1', 'inspect'));
    expect(await screen.findByText('Test')).toBeTruthy();
  });
});
