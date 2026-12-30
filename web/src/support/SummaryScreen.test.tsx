import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import {
  approveEmergencyAccess,
  createCorrection,
  getWorkspaceSummary,
  openEmergencyAccess,
  revokeUserSessions,
  rotateDeviceKey,
} from './api';
import { SummaryScreen } from './SummaryScreen';

vi.mock('./api', () => ({
  getWorkspaceSummary: vi.fn(),
  getWorkspaceContent: vi.fn(),
  listCorrections: vi.fn(),
  createCorrection: vi.fn(),
  revokeUserSessions: vi.fn(),
  rotateDeviceKey: vi.fn(),
  openEmergencyAccess: vi.fn(),
  approveEmergencyAccess: vi.fn(),
}));

function renderScreen(locale: 'tr' | 'en' = 'en') {
  render(<SummaryScreen locale={locale} workspaceId="ws-1" onBack={() => undefined} />);
}

function type(label: string, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}

function press(name: string) {
  fireEvent.click(screen.getByRole('button', { name }));
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('SummaryScreen', () => {
  it('shows the summary title and asks for a reason before loading', () => {
    renderScreen();
    expect(screen.getByRole('heading', { name: 'Workspace summary' })).toBeTruthy();
    expect(screen.getByText('Enter a reason to load the summary')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Subscription correction' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Emergency access' })).toBeTruthy();
  });

  it('renders the workspace actions in Turkish', () => {
    renderScreen('tr');
    expect(screen.getByRole('heading', { name: 'İkinci onay' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Cihaz anahtarını döndür' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cihaz anahtarını döndür' })).toBeTruthy();
  });

  it('shows a clear state when the summary is not available', async () => {
    vi.mocked(getWorkspaceSummary).mockRejectedValue(new ApiError(401, null));
    renderScreen();
    type('Access reason', 'customer called');
    press('Load summary');
    expect(await screen.findByText('Staff sign-in is required')).toBeTruthy();
  });

  it('blocks a correction without a reason and asks for confirmation before sending', async () => {
    vi.mocked(createCorrection).mockResolvedValue({ id: 'c-1', status: 'pending' });
    renderScreen();

    press('Request correction');
    expect(screen.queryByText('Create this correction request?')).toBeNull();
    expect(createCorrection).not.toHaveBeenCalled();

    type('Correction reason', 'goodwill');
    press('Request correction');
    expect(screen.getByText('Create this correction request?')).toBeTruthy();
    expect(createCorrection).not.toHaveBeenCalled();

    press('Confirm');
    await waitFor(() => {
      expect(createCorrection).toHaveBeenCalledWith('ws-1', {
        kind: 'entitlement_grant',
        reason: 'goodwill',
      });
    });
    expect(await screen.findByText('Correction request created: c-1')).toBeTruthy();
  });

  it('does nothing when the confirmation is cancelled', () => {
    renderScreen();
    type('Correction reason', 'goodwill');
    press('Request correction');
    expect(screen.getByText('Create this correction request?')).toBeTruthy();
    press('Cancel');
    expect(screen.queryByText('Create this correction request?')).toBeNull();
    expect(createCorrection).not.toHaveBeenCalled();
  });

  it('confirms before revoking the sessions of a member', async () => {
    vi.mocked(revokeUserSessions).mockResolvedValue({ revoked: 2 });
    renderScreen();
    type('User id', 'user-1');
    type('Session revoke reason', 'lost phone');
    press('Revoke sessions');
    expect(screen.getByText('Revoke every session of this user?')).toBeTruthy();
    expect(revokeUserSessions).not.toHaveBeenCalled();
    press('Confirm');
    await waitFor(() => {
      expect(revokeUserSessions).toHaveBeenCalledWith('ws-1', 'user-1', 'lost phone');
    });
    expect(await screen.findByText('Sessions revoked: 2')).toBeTruthy();
  });

  it('rotates a device key and shows the one-time notice', async () => {
    vi.mocked(rotateDeviceKey).mockResolvedValue(undefined);
    renderScreen();
    type('Device id', 'device-1');
    type('Device rotation reason', 'key leaked');
    press('Rotate device key');
    expect(screen.getByText('Rotate the key of this device?')).toBeTruthy();
    press('Confirm');
    await waitFor(() => {
      expect(rotateDeviceKey).toHaveBeenCalledWith('ws-1', 'device-1', 'key leaked');
    });
    expect(
      await screen.findByText(
        'The new key is not shown to staff. The customer sets a new key in the app. Device: device-1',
      ),
    ).toBeTruthy();
  });

  it('opens an emergency request and confirms the second approval with a reason', async () => {
    vi.mocked(openEmergencyAccess).mockResolvedValue({ id: 'req-1', status: 'pending' });
    vi.mocked(approveEmergencyAccess).mockResolvedValue({ grant_id: 'grant-1' });
    renderScreen();

    type('Emergency access reason', 'outage');
    press('Request emergency access');
    expect(screen.getByText('Open this emergency access request?')).toBeTruthy();
    press('Confirm');
    expect(await screen.findByText('Emergency access request created: req-1')).toBeTruthy();

    type('Emergency request id', 'req-1');
    type('Approval reason', 'verified');
    press('Approve emergency access');
    expect(
      screen.getByText('Approve this emergency access request and open the grant?'),
    ).toBeTruthy();
    press('Confirm');
    expect(await screen.findByText('Emergency grant opened: grant-1')).toBeTruthy();
    await waitFor(() => {
      expect(approveEmergencyAccess).toHaveBeenCalledWith('ws-1', 'req-1', 'verified');
    });
  });
});
