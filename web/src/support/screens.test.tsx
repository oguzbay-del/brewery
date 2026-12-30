import { describe, expect, it, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { SupportApp } from './App';
import * as api from './api';

describe('SupportApp navigation', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('searches and opens a workspace summary', async () => {
    vi.spyOn(api, 'searchWorkspaces').mockResolvedValue([
      {
        workspace_id: 'ws-1',
        name: 'Test',
        mode: 'pro',
        region: 'eu',
        pseudonym: 'lager-x',
        created_at: '2024-01-01T00:00:00Z',
      },
    ]);
    vi.spyOn(api, 'getWorkspaceSummary').mockResolvedValue({
      workspace: {
        id: 'ws-1',
        name: 'Test',
        mode: 'pro',
        region: 'eu',
        country: 'TR',
        created_at: '2024-01-01T00:00:00Z',
      },
      members: 1,
      open_requests: 0,
      access: { read_only: false, valid_until: null, trial_ends_at: null },
      subscriptions: [],
      grant_active: false,
    });

    render(<SupportApp />);
    fireEvent.change(screen.getByLabelText('Arama'), { target: { value: 'lager' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ara' }));

    expect(await screen.findByText('lager-x')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Özeti aç' }));

    expect(await screen.findByText('İşlem gerekçesi')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('İşlem gerekçesi'), {
      target: { value: 'inspect' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Özeti yükle' }));
    await waitFor(() => expect(screen.getByText('Test')).toBeTruthy());
  });
});
