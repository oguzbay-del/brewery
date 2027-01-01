import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';

const api = vi.hoisted(() => ({
  listDevices: vi.fn(),
  createDevice: vi.fn(),
  deleteDevice: vi.fn(),
  rotateDeviceKey: vi.fn(),
  updateDevice: vi.fn(),
}));
const apiFetch = vi.hoisted(() => vi.fn());

vi.mock('./api', () => api);
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  apiFetch,
}));
vi.mock('../i18n/catalog', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../i18n/catalog')>()),
  resolveLocale: () => 'en',
}));

import DevicesScreen from './DevicesScreen';

beforeEach(() => {
  api.listDevices.mockReset();
  api.createDevice.mockReset();
  api.deleteDevice.mockReset();
  api.rotateDeviceKey.mockReset();
  api.updateDevice.mockReset();
  apiFetch.mockReset();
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

  it('shows the name of the device kind, not its code', async () => {
    api.listDevices.mockResolvedValue({
      items: [{ id: 'd-1', name: 'Tank one', kind: 'ispindel', version: 1 }],
      next_cursor: null,
    });
    render(<DevicesScreen workspaceId="ws-1" />);
    const row = (await screen.findByText('Tank one')).closest('li');
    expect(row).toHaveTextContent('iSpindel');
    expect(row?.textContent).not.toContain('ispindel');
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
    api.listDevices.mockRejectedValueOnce(new Error('failed')).mockResolvedValueOnce({
      items: [
        {
          id: 'd-2',
          name: 'Recovered device',
          kind: 'ispindel',
          version: 1,
        },
      ],
      next_cursor: null,
    });
    render(<DevicesScreen workspaceId="ws-1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Devices could not be loaded.');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('Recovered device')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows a redacted recoverable state for a permission error', async () => {
    api.listDevices
      .mockRejectedValueOnce(new ApiError(403, null))
      .mockResolvedValueOnce({ items: [], next_cursor: null });

    render(<DevicesScreen workspaceId="ws-1" />);

    expect(await screen.findByRole('alert')).toHaveTextContent('Devices could not be loaded.');
    expect(screen.getByRole('alert')).not.toHaveTextContent(/403|forbidden|internal/i);
    expect(api.createDevice).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No devices.')).toBeInTheDocument();
  });

  it.each(['create', 'delete', 'rotate'] as const)(
    'recovers from a failed %s request',
    async (operation) => {
      const device = { id: 'd-1', name: 'Tank one', kind: 'ispindel', version: 2 };
      api.listDevices.mockResolvedValue({
        items: operation === 'create' ? [] : [device],
        next_cursor: null,
      });
      api.createDevice.mockRejectedValue(new Error('synthetic create failure'));
      api.deleteDevice.mockRejectedValue(new Error('synthetic delete failure'));
      api.rotateDeviceKey.mockRejectedValue(new Error('synthetic rotate failure'));

      render(<DevicesScreen workspaceId="ws-1" />);
      if (operation === 'create') {
        await screen.findByText('No devices.');
        fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New device' } });
        fireEvent.click(screen.getByRole('button', { name: 'Add device' }));
      } else {
        fireEvent.click(
          await screen.findByRole('button', {
            name: operation === 'delete' ? 'Remove' : 'Rotate key',
          }),
        );
      }

      expect(await screen.findByRole('alert')).toHaveTextContent('Devices could not be loaded.');
      api.listDevices.mockResolvedValueOnce({ items: [], next_cursor: null });
      fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
      expect(await screen.findByText('No devices.')).toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    },
  );

  it.each(['resolve', 'reject'] as const)(
    'ignores an obsolete workspace load that %ss',
    async (outcome) => {
      let resolveObsolete!: (value: unknown) => void;
      let rejectObsolete!: (error: Error) => void;
      const obsoleteLoad = new Promise<unknown>((resolve, reject) => {
        resolveObsolete = resolve;
        rejectObsolete = reject;
      });
      api.listDevices.mockReturnValueOnce(obsoleteLoad).mockResolvedValueOnce({
        items: [
          {
            id: 'd-2',
            name: 'Current workspace device',
            kind: 'ispindel',
            version: 1,
          },
        ],
        next_cursor: null,
      });

      const { rerender } = render(<DevicesScreen workspaceId="ws-old" />);
      rerender(<DevicesScreen workspaceId="ws-current" />);
      expect(await screen.findByText('Current workspace device')).toBeInTheDocument();

      await act(async () => {
        if (outcome === 'resolve') {
          resolveObsolete({
            items: [
              {
                id: 'd-1',
                name: 'Obsolete workspace device',
                kind: 'ispindel',
                version: 1,
              },
            ],
            next_cursor: null,
          });
          await obsoleteLoad;
        } else {
          rejectObsolete(new Error('synthetic obsolete load failure'));
          await obsoleteLoad.catch(() => undefined);
        }
      });

      expect(screen.getByText('Current workspace device')).toBeInTheDocument();
      expect(screen.queryByText('Obsolete workspace device')).not.toBeInTheDocument();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    },
  );

  it('removes previous workspace devices and key state while the next workspace loads', async () => {
    const previousDevice = {
      id: 'd-1',
      name: 'Previous workspace device',
      kind: 'ispindel',
      version: 1,
    } as const;
    api.listDevices
      .mockResolvedValueOnce({
        items: [previousDevice],
        next_cursor: null,
      })
      .mockResolvedValueOnce({
        items: [previousDevice],
        next_cursor: null,
      })
      .mockReturnValueOnce(new Promise(() => {}));
    api.rotateDeviceKey.mockResolvedValue({
      id: 'd-1',
      name: 'Previous workspace device',
      kind: 'ispindel',
      ingest_key: 'synthetic-old-key',
      ingest_path: '/ingest',
      ingest_url: null,
      ingest_key_rotated_at: '2026-11-30',
      created_at: '2026-11-30',
      updated_at: '2026-11-30',
      version: 2,
    });
    const { rerender } = render(<DevicesScreen workspaceId="ws-old" />);
    fireEvent.click(
      await screen.findByRole('button', {
        name: 'Rotate key',
      }),
    );
    expect(await screen.findByText('synthetic-old-key')).toBeInTheDocument();

    rerender(<DevicesScreen workspaceId="ws-current" />);

    expect(screen.getByRole('status')).toHaveTextContent('Loading devices.');
    expect(screen.queryByText('Previous workspace device')).not.toBeInTheDocument();
    expect(screen.queryByText('synthetic-old-key')).not.toBeInTheDocument();
  });

  it('shows accessible one-time key controls', async () => {
    api.listDevices.mockResolvedValue({ items: [], next_cursor: null });
    api.createDevice.mockResolvedValue({
      id: 'd-1',
      kind: 'ispindel',
      name: 'Tank one',
      ingest_key: 'synthetic-ingest-key',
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
    const dialog = await screen.findByRole('dialog', { name: 'Device key' });
    expect(within(dialog).getByRole('alert')).toHaveTextContent(/shown once/i);
    expect(within(dialog).getByText('synthetic-ingest-key')).toBeInTheDocument();
    const copy = within(dialog).getByRole('button', { name: 'Copy' });
    const close = within(dialog).getByRole('button', { name: 'Close' });
    copy.focus();
    expect(copy).toHaveFocus();
    close.focus();
    expect(close).toHaveFocus();
    fireEvent.click(close);
    expect(screen.queryByText('synthetic-ingest-key')).not.toBeInTheDocument();
  });

  it('copies the key and confirms copy', async () => {
    api.listDevices.mockResolvedValue({ items: [], next_cursor: null });
    api.createDevice.mockResolvedValue({
      id: 'd-1',
      kind: 'ispindel',
      name: 'Tank one',
      ingest_key: 'synthetic-ingest-key',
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
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith('synthetic-ingest-key');
  });

  it('removes a device after confirmation', async () => {
    api.listDevices
      .mockResolvedValueOnce({
        items: [{ id: 'd-1', name: 'Tank one', kind: 'ispindel', version: 2 }],
        next_cursor: null,
      })
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    api.deleteDevice.mockResolvedValue(undefined);
    render(<DevicesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Remove' }));
    await waitFor(() => expect(api.deleteDevice).toHaveBeenCalledWith('ws-1', 'd-1', 2));
    expect(await screen.findByText('No devices.')).toBeInTheDocument();
    expect(screen.queryByText('Tank one')).not.toBeInTheDocument();
    expect(api.listDevices).toHaveBeenCalledTimes(2);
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
      ingest_key: 'synthetic-rotated-key',
      ingest_path: '/ingest',
      ingest_url: null,
      ingest_key_rotated_at: '2026-11-30',
      created_at: '2026-11-30',
      updated_at: '2026-11-30',
      version: 3,
    });
    render(<DevicesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Rotate key' }));
    const dialog = await screen.findByRole('dialog', { name: 'Device key' });
    expect(within(dialog).getByText('synthetic-rotated-key')).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    expect(screen.queryByText('synthetic-rotated-key')).not.toBeInTheDocument();
    expect(api.listDevices).toHaveBeenCalledTimes(2);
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

describe('device pairing', () => {
  const device = {
    id: 'd-1',
    name: 'Float',
    kind: 'ispindel',
    version: 2,
    batch_id: 'b-1',
    vessel_id: null,
  };

  beforeEach(() => {
    api.listDevices.mockResolvedValue({ items: [device], next_cursor: null });
    apiFetch.mockImplementation((path: string) =>
      Promise.resolve({
        items: path.includes('/vessels?')
          ? [{ id: 'v-1', name: 'Conical', code: 'FV-1' }]
          : [
              { id: 'b-1', name: 'IPA', code: 'B-1', stage: 'fermenting' },
              { id: 'b-2', name: 'Old', code: 'B-2', stage: 'completed' },
            ],
        next_cursor: null,
      }),
    );
  });

  async function openDialog() {
    fireEvent.click(await screen.findByRole('button', { name: 'Pair: Float' }));
    return within(await screen.findByRole('dialog', { name: 'Pair Float' }));
  }

  it('shows the pairing but no action without the permission', async () => {
    render(<DevicesScreen workspaceId="ws-1" />);
    expect(await screen.findByText('Paired with a batch')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Pair: Float' })).not.toBeInTheDocument();
    expect(apiFetch).not.toHaveBeenCalled();
  });

  it('moves a device from a batch to a tank and clears the batch', async () => {
    api.updateDevice.mockResolvedValue(device);
    render(<DevicesScreen workspaceId="ws-1" canPair />);
    expect(await screen.findByText('Batch: IPA (B-1)')).toBeInTheDocument();
    const dialog = await openDialog();
    expect(dialog.queryByRole('option', { name: 'Old (B-2)' })).not.toBeInTheDocument();
    fireEvent.change(dialog.getByRole('combobox'), { target: { value: 'vessel:v-1' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Save pairing' }));
    await waitFor(() => expect(api.listDevices).toHaveBeenCalledTimes(2));
    expect(api.updateDevice).toHaveBeenCalledWith(
      'ws-1',
      'd-1',
      { batch_id: null, vessel_id: 'v-1' },
      2,
    );
  });

  it('reads the new version after a conflict, so that a second save works', async () => {
    api.listDevices
      .mockReset()
      .mockResolvedValueOnce({ items: [device], next_cursor: null })
      .mockResolvedValue({ items: [{ ...device, version: 3 }], next_cursor: null });
    api.updateDevice.mockRejectedValueOnce(new ApiError(412, null)).mockResolvedValue(device);
    render(<DevicesScreen workspaceId="ws-1" canPair />);
    const dialog = await openDialog();
    fireEvent.change(await dialog.findByRole('combobox'), { target: { value: '' } });
    fireEvent.click(dialog.getByRole('button', { name: 'Save pairing' }));
    expect(await dialog.findByRole('alert')).toHaveTextContent('got new data');
    await waitFor(() => expect(api.listDevices).toHaveBeenCalledTimes(2));
    await act(async () => {});
    fireEvent.click(dialog.getByRole('button', { name: 'Save pairing' }));
    await waitFor(() =>
      expect(api.updateDevice).toHaveBeenLastCalledWith(
        'ws-1',
        'd-1',
        { batch_id: null, vessel_id: null },
        3,
      ),
    );
  });
});
