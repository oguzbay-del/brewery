import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { SharedDeviceSwitch, type SharedDeviceSwitchLabels } from './SharedDeviceSwitch';

const { listSharedDeviceMembers, switchSharedDeviceMember } = vi.hoisted(() => ({
  listSharedDeviceMembers: vi.fn(),
  switchSharedDeviceMember: vi.fn(),
}));

vi.mock('./sharedDeviceApi', () => ({ listSharedDeviceMembers, switchSharedDeviceMember }));

const labels: SharedDeviceSwitchLabels = {
  title: 'Who is brewing?',
  selectMember: 'Select member',
  pin: 'PIN',
  unlock: 'Unlock',
  unlocking: 'Unlocking',
  loading: 'Loading members',
  empty: 'No members have a PIN',
  loadError: 'Members did not load',
  retry: 'Retry',
  invalidPin: 'Enter the correct six-digit PIN.',
  locked: 'This member is temporarily locked.',
  denied: 'The device key is not valid.',
  error: 'The switch failed.',
};

beforeEach(() => {
  listSharedDeviceMembers.mockReset();
  switchSharedDeviceMember.mockReset();
  listSharedDeviceMembers.mockResolvedValue([
    { member_id: 'member-1', display_name: 'Sam Brewer' },
  ]);
});

function show() {
  const onSwitched = vi.fn();
  render(
    <SharedDeviceSwitch
      deviceId="device-1"
      deviceKey="host-secret"
      labels={labels}
      onSwitched={onSwitched}
    />,
  );
  return onSwitched;
}

describe('SharedDeviceSwitch', () => {
  it.each([
    ['pin_invalid', labels.invalidPin],
    ['device_key_invalid', labels.denied],
  ])('distinguishes %s on switch', async (code, expected) => {
    switchSharedDeviceMember.mockRejectedValue(
      new ApiError(401, {
        code: 'unauthenticated',
        status: 401,
        title: 'Unauthenticated',
        type: 'about:blank',
        errors: [{ field: '/pin', code }],
      }),
    );
    show();
    fireEvent.click(await screen.findByRole('radio', { name: 'Sam Brewer' }));
    fireEvent.change(screen.getByLabelText(labels.pin), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: labels.unlock }));
    expect(await screen.findByText(expected)).toBeInTheDocument();
  });
  it('loads members and sends the selected member PIN without rendering it', async () => {
    const result = { member: { member_id: 'member-1', display_name: 'Sam Brewer' } };
    switchSharedDeviceMember.mockResolvedValue(result);
    const onSwitched = show();

    fireEvent.click(await screen.findByRole('radio', { name: 'Sam Brewer' }));
    fireEvent.change(screen.getByLabelText(labels.pin), { target: { value: '123456' } });
    expect(screen.getByLabelText(labels.pin)).toHaveAttribute('type', 'password');
    fireEvent.click(screen.getByRole('button', { name: labels.unlock }));

    expect(switchSharedDeviceMember).toHaveBeenCalledWith(
      'device-1',
      'host-secret',
      'member-1',
      '123456',
    );
    expect(await screen.findByRole('region', { name: labels.title })).toBeInTheDocument();
    expect(onSwitched).toHaveBeenCalledWith(result);
  });

  it('shows the empty state when no member has configured a PIN', async () => {
    listSharedDeviceMembers.mockResolvedValue([]);
    show();
    expect(await screen.findByText(labels.empty)).toBeInTheDocument();
  });

  it('shows the lock state returned by the API', async () => {
    switchSharedDeviceMember.mockRejectedValue(new ApiError(429, null));
    show();
    fireEvent.click(await screen.findByRole('radio', { name: 'Sam Brewer' }));
    fireEvent.change(screen.getByLabelText(labels.pin), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: labels.unlock }));
    expect(await screen.findByText(labels.locked)).toBeInTheDocument();
    expect(screen.getByLabelText(labels.pin)).toHaveValue('');
  });

  it('reports an invalid device key without showing the member form', async () => {
    listSharedDeviceMembers.mockRejectedValue(new ApiError(401, null));
    show();

    expect(await screen.findByText(labels.denied)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: labels.unlock })).not.toBeInTheDocument();
  });

  it('reports a module denial from the switch API', async () => {
    switchSharedDeviceMember.mockRejectedValue(new ApiError(403, null));
    show();
    fireEvent.click(await screen.findByRole('radio', { name: 'Sam Brewer' }));
    fireEvent.change(screen.getByLabelText(labels.pin), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: labels.unlock }));

    expect(await screen.findByText(labels.denied)).toBeInTheDocument();
    expect(screen.getByLabelText(labels.pin)).toHaveValue('');
  });
});
