import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import DevicesScreen from './DevicesScreen';
import { createDevice, deleteDevice, ifMatchFor, listDevices, rotateDeviceKey } from './api';
import type { Device } from './api';

const workspaceState = vi.hoisted(() => ({ id: 'ws-1' }));

vi.mock('../workspace', () => ({
  useWorkspace: () => ({ workspace: { id: workspaceState.id } }),
}));

vi.mock('../i18n/catalog', () => ({
  resolveLocale: () => 'en',
}));

vi.mock('./api', () => ({
  listDevices: vi.fn(),
  createDevice: vi.fn(),
  updateDevice: vi.fn(),
  deleteDevice: vi.fn(),
  rotateDeviceKey: vi.fn(),
  ifMatchFor: vi.fn(),
}));

function makeDevice(overrides: Partial<Device> = {}): Device {
  return {
    id: 'dev-1',
    workspaceId: 'ws-1',
    name: 'Fermenter 1',
    kind: 'ispindel',
    etag: 'etag-1',
    version: 3,
    createdAt: null,
    updatedAt: null,
    lastSeenAt: null,
    ...overrides,
  };
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason?: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

beforeEach(() => {
  workspaceState.id = 'ws-1';
  vi.mocked(listDevices).mockReset();
  vi.mocked(createDevice).mockReset();
  vi.mocked(deleteDevice).mockReset();
  vi.mocked(rotateDeviceKey).mockReset();
  vi.mocked(ifMatchFor).mockReset().mockReturnValue('etag-1');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('DevicesScreen', () => {
  it('shows a loading state until the list resolves', async () => {
    const pending = deferred<Device[]>();
    vi.mocked(listDevices).mockReturnValueOnce(pending.promise);

    render(<DevicesScreen />);

    expect(screen.queryByTestId('devices-loading')).not.toBeNull();
    expect(vi.mocked(listDevices)).toHaveBeenCalledTimes(1);

    pending.resolve([]);

    await waitFor(() => expect(screen.queryByTestId('devices-empty')).not.toBeNull());
    expect(screen.queryByTestId('devices-loading')).toBeNull();
  });

  it('shows an error state and retries the request', async () => {
    vi.mocked(listDevices).mockRejectedValueOnce(new Error('boom'));
    vi.mocked(listDevices).mockResolvedValueOnce([]);

    render(<DevicesScreen />);

    await waitFor(() => expect(screen.queryByTestId('devices-error')).not.toBeNull());
    expect(screen.queryByText('boom')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => expect(screen.queryByTestId('devices-empty')).not.toBeNull());
    expect(vi.mocked(listDevices)).toHaveBeenCalledTimes(2);
  });

  it('shows the empty state when there are no devices', async () => {
    vi.mocked(listDevices).mockResolvedValue([]);

    render(<DevicesScreen />);

    await waitFor(() => expect(screen.queryByTestId('devices-empty')).not.toBeNull());
    expect(screen.queryByText('No devices yet')).not.toBeNull();
    expect(vi.mocked(listDevices)).toHaveBeenCalledWith(
      'ws-1',
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it('lists the devices of the workspace', async () => {
    vi.mocked(listDevices).mockResolvedValue([
      makeDevice(),
      makeDevice({ id: 'dev-2', name: 'Rapt 1', kind: 'rapt', lastSeenAt: '2024-05-01' }),
    ]);

    render(<DevicesScreen />);

    await waitFor(() => expect(screen.queryByTestId('devices-list')).not.toBeNull());
    expect(screen.queryByText('Fermenter 1')).not.toBeNull();
    expect(screen.queryByText('RAPT')).not.toBeNull();
    expect(screen.queryByText('Last reading: 2024-05-01')).not.toBeNull();
  });

  it('requires a device name before creating', async () => {
    vi.mocked(listDevices).mockResolvedValue([]);

    render(<DevicesScreen />);

    await waitFor(() => expect(screen.queryByTestId('devices-empty')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Add device' }));

    expect(screen.queryByText('Device name is required.')).not.toBeNull();
    expect(vi.mocked(createDevice)).not.toHaveBeenCalled();
  });

  it('creates a device and shows the key only once', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    vi.mocked(listDevices).mockResolvedValue([]);
    vi.mocked(createDevice).mockResolvedValueOnce({
      key: 'secret-key-1',
      deviceId: 'dev-2',
      deviceName: 'Fermenter 2',
    });

    render(<DevicesScreen />);

    await waitFor(() => expect(screen.queryByTestId('devices-empty')).not.toBeNull());

    fireEvent.change(screen.getByLabelText('Device name'), {
      target: { value: 'Fermenter 2' },
    });
    fireEvent.change(screen.getByLabelText('Device type'), { target: { value: 'rapt' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add device' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeNull());
    expect(screen.queryByDisplayValue('secret-key-1')).not.toBeNull();
    expect(vi.mocked(createDevice)).toHaveBeenCalledWith('ws-1', {
      name: 'Fermenter 2',
      kind: 'rapt',
    });

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByDisplayValue('secret-key-1')).toBeNull();
    expect(screen.queryByText('secret-key-1')).toBeNull();
    expect(setItem).not.toHaveBeenCalled();
    expect(window.location.search).toBe('');
  });

  it('asks for confirmation before removing a device', async () => {
    vi.mocked(listDevices).mockResolvedValue([makeDevice()]);
    vi.mocked(deleteDevice).mockResolvedValue(undefined);

    render(<DevicesScreen />);

    await waitFor(() => expect(screen.queryByTestId('devices-list')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Remove: Fermenter 1' }));

    expect(screen.queryByRole('button', { name: 'Yes, remove' })).not.toBeNull();
    expect(vi.mocked(deleteDevice)).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Yes, remove' }));

    await waitFor(() =>
      expect(vi.mocked(deleteDevice)).toHaveBeenCalledWith(
        'ws-1',
        'dev-1',
        expect.objectContaining({ ifMatch: 'etag-1' }),
      ),
    );
  });

  it('does not delete anything when the confirmation is cancelled', async () => {
    vi.mocked(listDevices).mockResolvedValue([makeDevice()]);

    render(<DevicesScreen />);

    await waitFor(() => expect(screen.queryByTestId('devices-list')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Remove: Fermenter 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(screen.queryByRole('button', { name: 'Yes, remove' })).toBeNull();
    expect(vi.mocked(deleteDevice)).not.toHaveBeenCalled();
  });

  it('rotates a device key and shows it once', async () => {
    vi.mocked(listDevices).mockResolvedValue([makeDevice()]);
    vi.mocked(rotateDeviceKey).mockResolvedValueOnce({
      key: 'rotated-key',
      deviceId: 'dev-1',
      deviceName: 'Fermenter 1',
    });

    render(<DevicesScreen />);

    await waitFor(() => expect(screen.queryByTestId('devices-list')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Rotate key: Fermenter 1' }));

    await waitFor(() => expect(screen.queryByDisplayValue('rotated-key')).not.toBeNull());
    expect(vi.mocked(rotateDeviceKey)).toHaveBeenCalledWith(
      'ws-1',
      'dev-1',
      expect.objectContaining({ ifMatch: 'etag-1' }),
    );

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    await waitFor(() => expect(screen.queryByDisplayValue('rotated-key')).toBeNull());
  });

  it('copies the key to the clipboard without persisting it', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    vi.mocked(listDevices).mockResolvedValue([]);
    vi.mocked(createDevice).mockResolvedValueOnce({
      key: 'secret-key-3',
      deviceId: 'dev-3',
      deviceName: 'Fermenter 3',
    });

    render(<DevicesScreen />);

    await waitFor(() => expect(screen.queryByTestId('devices-empty')).not.toBeNull());
    fireEvent.change(screen.getByLabelText('Device name'), {
      target: { value: 'Fermenter 3' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add device' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'Copy' }));

    await waitFor(() => expect(writeText).toHaveBeenCalledWith('secret-key-3'));
    expect(screen.queryByRole('button', { name: 'Copied' })).not.toBeNull();
  });

  it('keeps the newest list response when an earlier request becomes stale', async () => {
    const first = deferred<Device[]>();
    const second = deferred<Device[]>();
    vi.mocked(listDevices).mockReturnValueOnce(first.promise);
    vi.mocked(listDevices).mockReturnValueOnce(second.promise);

    const view = render(<DevicesScreen />);

    workspaceState.id = 'ws-2';
    view.rerender(<DevicesScreen />);

    second.resolve([makeDevice({ id: 'dev-2', name: 'Fermenter 2', workspaceId: 'ws-2' })]);
    await waitFor(() => expect(screen.queryByText('Fermenter 2')).not.toBeNull());

    first.resolve([makeDevice({ id: 'dev-1', name: 'Fermenter 1' })]);
    await waitFor(() => expect(screen.queryByText('Fermenter 1')).toBeNull());
    expect(screen.queryByText('Fermenter 2')).not.toBeNull();
  });

  it('shows a workspace hint when no workspace is selected', () => {
    workspaceState.id = '';

    render(<DevicesScreen />);

    expect(screen.queryByText('Select a workspace to manage devices.')).not.toBeNull();
    expect(vi.mocked(listDevices)).not.toHaveBeenCalled();
  });
});
