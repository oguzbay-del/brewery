import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({
  listDevices: vi.fn(),
  createDevice: vi.fn(),
  deleteDevice: vi.fn(),
  rotateDeviceKey: vi.fn(),
}));

vi.mock('./api', () => api);
vi.mock('../i18n/catalog', () => ({ resolveLocale: () => 'en' }));

import DevicesScreen from './DevicesScreen';

beforeEach(() => {
  api.listDevices.mockReset();
  api.createDevice.mockReset();
  api.deleteDevice.mockReset();
  api.rotateDeviceKey.mockReset();
  vi.stubGlobal(
    'confirm',
    vi.fn(() => true),
  );
  vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockResolvedValue(undefined) } });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('DevicesScreen', () => {
  it('shows loading state', () => {
    api.listDevices.mockReturnValue(new Promise(() => {}));
    render(<DevicesScreen workspaceId="ws-1" />);
    expect(screen.getByRole('status')).toHaveTextContent('Loading devices.');
  });

  it('shows empty state', async () => {
    api.listDevices.mockResolvedValue({ items: [], next_cursor: null });
    render(<DevicesScreen workspaceId="ws-1" />);
    expect(await screen.findByText('No devices.')).toBeInTheDocument();
  });

  it('shows ready devices', async () => {
    api.listDevices.mockResolvedValue({
      items: [{ id: 'd-1', name: 'Tank one', kind: 'ispindel', version: 1 }],
      next_cursor: null,
    });
    render(<DevicesScreen workspaceId="ws-1" />);
    expect(await screen.findByText('Tank one')).toBeInTheDocument();
  });

  it('shows error and retries', async () => {
    api.listDevices
      .mockRejectedValueOnce(new Error('failed'))
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    render(<DevicesScreen workspaceId="ws-1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Devices could not be loaded.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(api.listDevices).toHaveBeenCalledTimes(2));
  });

  it('adds a device and shows the key once', async () => {
    api.listDevices.mockResolvedValue({ items: [], next_cursor: null });
    api.createDevice.mockResolvedValue({
      id: 'd-1',
      kind: 'ispindel',
      name: 'Tank one',
      ingest_key: 'secret-key',
      ingest_path: '/ingest',
      ingest_url: null,
      ingest_key_rotated_at: '2026-11-30',
      created_at: '2026-11-30',
      updated_at: '2026-11-30',
      version: 1,
    });
    render(<DevicesScreen workspaceId="ws-1" />);
    await screen.findByText('No devices.');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Tank one' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add device' }));
    expect(await screen.findByText('secret-key')).toBeInTheDocument();
    expect(screen.getByText(/shown once/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('secret-key')).not.toBeInTheDocument();
  });

  it('copies the key and confirms copy', async () => {
    api.listDevices.mockResolvedValue({ items: [], next_cursor: null });
    api.createDevice.mockResolvedValue({
      id: 'd-1',
      kind: 'ispindel',
      name: 'Tank one',
      ingest_key: 'secret-key',
      ingest_path: '/ingest',
      ingest_url: null,
      ingest_key_rotated_at: '2026-11-30',
      created_at: '2026-11-30',
      updated_at: '2026-11-30',
      version: 1,
    });
    render(<DevicesScreen workspaceId="ws-1" />);
    await screen.findByText('No devices.');
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Tank one' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add device' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Copy' }));
    expect(await screen.findByRole('button', { name: 'Copied' })).toBeInTheDocument();
  });

  it('removes a device after confirmation', async () => {
    api.listDevices.mockResolvedValue({
      items: [{ id: 'd-1', name: 'Tank one', kind: 'ispindel', version: 2 }],
      next_cursor: null,
    });
    api.deleteDevice.mockResolvedValue(undefined);
    render(<DevicesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(api.deleteDevice).toHaveBeenCalledWith('ws-1', 'd-1', 2));
  });

  it('does not remove without confirmation', async () => {
    vi.stubGlobal(
      'confirm',
      vi.fn(() => false),
    );
    api.listDevices.mockResolvedValue({
      items: [{ id: 'd-1', name: 'Tank one', kind: 'ispindel', version: 2 }],
      next_cursor: null,
    });
    render(<DevicesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(api.deleteDevice).not.toHaveBeenCalled();
  });

  it('rotates a key and shows it in the dialog', async () => {
    api.listDevices.mockResolvedValue({
      items: [{ id: 'd-1', name: 'Tank one', kind: 'ispindel', version: 2 }],
      next_cursor: null,
    });
    api.rotateDeviceKey.mockResolvedValue({
      id: 'd-1',
      name: 'Tank one',
      kind: 'ispindel',
      ingest_key: 'rotated-key',
      ingest_path: '/ingest',
      ingest_url: null,
      ingest_key_rotated_at: '2026-11-30',
      created_at: '2026-11-30',
      updated_at: '2026-11-30',
      version: 3,
    });
    render(<DevicesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Rotate key' }));
    expect(await screen.findByText('rotated-key')).toBeInTheDocument();
  });

  it('requires a name before add', async () => {
    api.listDevices.mockResolvedValue({ items: [], next_cursor: null });
    render(<DevicesScreen workspaceId="ws-1" />);
    await screen.findByText('No devices.');
    fireEvent.click(screen.getByRole('button', { name: 'Add device' }));
    expect(api.createDevice).not.toHaveBeenCalled();
  });

  it('shows stale version message on delete', async () => {
    const { StaleVersionError } = await import('../api/errors');
    api.listDevices.mockResolvedValue({
      items: [{ id: 'd-1', name: 'Tank one', kind: 'ispindel', version: 2 }],
      next_cursor: null,
    });
    api.deleteDevice.mockRejectedValue(new StaleVersionError(412, null));
    render(<DevicesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    expect(
      await screen.findByText('Changed by someone else. Reload the devices.'),
    ).toBeInTheDocument();
  });
});
