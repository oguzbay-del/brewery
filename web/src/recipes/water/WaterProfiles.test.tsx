import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({
  listWaterProfiles: vi.fn(),
  createWaterProfile: vi.fn(),
  updateWaterProfile: vi.fn(),
}));

import { ApiError, StaleVersionError } from '../../api/errors';
import { createWaterProfile, listWaterProfiles, updateWaterProfile } from './api';
import WaterProfiles from './WaterProfiles';
import { waterProfileText } from './text';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const labels = waterProfileText();

describe('WaterProfiles', () => {
  it('loads and selects a profile', async () => {
    vi.mocked(listWaterProfiles).mockResolvedValue({
      items: [
        { id: 'p-1', name: 'Tap', kind: 'source', version: 1, created_at: '', updated_at: '' },
      ],
      next_cursor: null,
    });
    const onSelect = vi.fn();
    render(
      <WaterProfiles
        workspaceId="ws-1"
        canWrite
        labels={labels}
        onSelect={onSelect}
        onWorkspaceStale={vi.fn()}
      />,
    );
    await screen.findByText('Tap');
    fireEvent.click(screen.getByRole('button', { name: labels.select }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'p-1' }));
  });

  it('creates a profile with server-backed values', async () => {
    vi.mocked(listWaterProfiles).mockResolvedValue({ items: [], next_cursor: null });
    vi.mocked(createWaterProfile).mockResolvedValue({
      id: 'p-2',
      name: 'Lake',
      kind: 'source',
      version: 1,
      created_at: '',
      updated_at: '',
    });
    render(
      <WaterProfiles
        workspaceId="ws-1"
        canWrite
        labels={labels}
        onSelect={vi.fn()}
        onWorkspaceStale={vi.fn()}
      />,
    );
    await screen.findByText(labels.empty);
    fireEvent.click(screen.getByRole('button', { name: labels.create }));
    fireEvent.change(screen.getByLabelText(labels.name), { target: { value: 'Lake' } });
    fireEvent.change(screen.getByLabelText(labels.ph), { target: { value: '7.4' } });
    fireEvent.click(screen.getByRole('button', { name: labels.save }));
    await waitFor(() => expect(createWaterProfile).toHaveBeenCalled());
  });

  it('edits an existing profile with the current version and host document', async () => {
    vi.mocked(listWaterProfiles).mockResolvedValue({
      items: [
        {
          id: 'p-1',
          name: 'Tap',
          kind: 'source',
          version: 3,
          source_document_id: 'source-document',
          calcium_mg_l: 40,
          ph: 7.2,
          created_at: '',
          updated_at: '',
        },
      ],
      next_cursor: null,
    });
    vi.mocked(updateWaterProfile).mockResolvedValue({
      id: 'p-1',
      name: 'Filtered tap',
      kind: 'target',
      version: 4,
      created_at: '',
      updated_at: '',
    });
    render(
      <WaterProfiles
        workspaceId="ws-1"
        canWrite
        sourceDocumentId="host-document"
        labels={labels}
        onSelect={vi.fn()}
        onWorkspaceStale={vi.fn()}
      />,
    );
    await screen.findByText('Tap');
    fireEvent.click(screen.getByRole('button', { name: labels.edit }));
    fireEvent.change(screen.getByLabelText(labels.name), { target: { value: 'Filtered tap' } });
    fireEvent.change(screen.getByLabelText(labels.kind), { target: { value: 'target' } });
    fireEvent.change(screen.getByLabelText(labels.ph), { target: { value: '7.8' } });
    fireEvent.click(screen.getByRole('button', { name: labels.save }));

    await waitFor(() =>
      expect(updateWaterProfile).toHaveBeenCalledWith(
        'ws-1',
        'p-1',
        expect.objectContaining({
          name: 'Filtered tap',
          kind: 'target',
          ph: 7.8,
          source_document_id: 'host-document',
        }),
        3,
      ),
    );
    expect(createWaterProfile).not.toHaveBeenCalled();
  });

  it('fails closed after an edit is denied', async () => {
    vi.mocked(listWaterProfiles).mockResolvedValue({
      items: [
        {
          id: 'p-1',
          name: 'Tap',
          kind: 'source',
          version: 3,
          created_at: '',
          updated_at: '',
        },
      ],
      next_cursor: null,
    });
    vi.mocked(updateWaterProfile).mockRejectedValue(new ApiError(403, null));
    render(
      <WaterProfiles
        workspaceId="ws-1"
        canWrite
        labels={labels}
        onSelect={vi.fn()}
        onWorkspaceStale={vi.fn()}
      />,
    );
    await screen.findByText('Tap');
    fireEvent.click(screen.getByRole('button', { name: labels.edit }));
    fireEvent.change(screen.getByLabelText(labels.name), { target: { value: 'Blocked tap' } });
    fireEvent.click(screen.getByRole('button', { name: labels.save }));

    expect(await screen.findByText(labels.denied)).toBeInTheDocument();
    await waitFor(() => expect(updateWaterProfile).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole('button', { name: labels.create })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: labels.edit })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: labels.save })).not.toBeInTheDocument();
  });

  it('closes stale edits and permits another write only after reload', async () => {
    vi.mocked(listWaterProfiles)
      .mockResolvedValueOnce({
        items: [
          {
            id: 'p-1',
            name: 'Tap',
            kind: 'source',
            version: 3,
            created_at: '',
            updated_at: '',
          },
        ],
        next_cursor: null,
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: 'p-1',
            name: 'Fresh tap',
            kind: 'source',
            version: 4,
            created_at: '',
            updated_at: '',
          },
        ],
        next_cursor: null,
      });
    vi.mocked(updateWaterProfile).mockRejectedValue(new StaleVersionError(412, null));
    render(
      <WaterProfiles
        workspaceId="ws-1"
        canWrite
        labels={labels}
        onSelect={vi.fn()}
        onWorkspaceStale={vi.fn()}
      />,
    );
    await screen.findByText('Tap');
    fireEvent.click(screen.getByRole('button', { name: labels.edit }));
    fireEvent.change(screen.getByLabelText(labels.name), { target: { value: 'Stale tap' } });
    fireEvent.click(screen.getByRole('button', { name: labels.save }));

    expect(await screen.findByText('Fresh tap')).toBeInTheDocument();
    await waitFor(() => expect(listWaterProfiles).toHaveBeenCalledTimes(2));
    expect(updateWaterProfile).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: labels.save })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: labels.edit })).toBeInTheDocument();
  });

  it('shows read-only state without edit controls', async () => {
    vi.mocked(listWaterProfiles).mockResolvedValue({
      items: [
        { id: 'p-1', name: 'Tap', kind: 'source', version: 1, created_at: '', updated_at: '' },
      ],
      next_cursor: null,
    });
    render(
      <WaterProfiles
        workspaceId="ws-1"
        canWrite={false}
        labels={labels}
        onSelect={vi.fn()}
        onWorkspaceStale={vi.fn()}
      />,
    );
    await screen.findByText(labels.readOnly);
    expect(screen.queryByRole('button', { name: labels.edit })).not.toBeInTheDocument();
  });

  it('rejects invalid pH before API call', async () => {
    vi.mocked(listWaterProfiles).mockResolvedValue({ items: [], next_cursor: null });
    render(
      <WaterProfiles
        workspaceId="ws-1"
        canWrite
        labels={labels}
        onSelect={vi.fn()}
        onWorkspaceStale={vi.fn()}
      />,
    );
    await screen.findByText(labels.empty);
    fireEvent.click(screen.getByRole('button', { name: labels.create }));
    fireEvent.change(screen.getByLabelText(labels.name), { target: { value: 'Lake' } });
    fireEvent.change(screen.getByLabelText(labels.ph), { target: { value: '15' } });
    fireEvent.submit(screen.getByLabelText(labels.name).closest('form')!);
    expect(await screen.findByText(labels.invalidValues)).toBeInTheDocument();
    expect(createWaterProfile).not.toHaveBeenCalled();
  });

  it('uses one idempotency key and body for double submit and lost-response retry', async () => {
    vi.mocked(listWaterProfiles).mockResolvedValue({ items: [], next_cursor: null });
    vi.mocked(createWaterProfile)
      .mockRejectedValueOnce(new Error('lost response'))
      .mockResolvedValueOnce({
        id: 'p-2',
        name: 'Lake',
        kind: 'source',
        version: 1,
        created_at: '',
        updated_at: '',
      });
    render(
      <WaterProfiles
        workspaceId="ws-1"
        canWrite
        sourceDocumentId="document-1"
        labels={labels}
        onSelect={vi.fn()}
        onWorkspaceStale={vi.fn()}
      />,
    );
    await screen.findByText(labels.empty);
    fireEvent.click(screen.getByRole('button', { name: labels.create }));
    fireEvent.change(screen.getByLabelText(labels.name), { target: { value: 'Lake' } });
    const form = screen.getByLabelText(labels.name).closest('form')!;
    fireEvent.submit(form);
    fireEvent.submit(form);
    await waitFor(() => expect(createWaterProfile).toHaveBeenCalledTimes(1));
    await screen.findByText(labels.error);
    fireEvent.submit(form);
    await waitFor(() => expect(createWaterProfile).toHaveBeenCalledTimes(2));
    const first = vi.mocked(createWaterProfile).mock.calls[0];
    const second = vi.mocked(createWaterProfile).mock.calls[1];
    expect(first?.[2]).toBe(second?.[2]);
    expect(first?.[1]).toEqual(second?.[1]);
    expect(first?.[1]).toEqual(expect.objectContaining({ source_document_id: 'document-1' }));
  });

  it('loads every cursor page and removes stale edit controls after permission loss', async () => {
    vi.mocked(listWaterProfiles)
      .mockResolvedValueOnce({
        items: [
          { id: 'p-1', name: 'Tap', kind: 'source', version: 1, created_at: '', updated_at: '' },
        ],
        next_cursor: 'page-2',
      })
      .mockResolvedValueOnce({
        items: [
          { id: 'p-2', name: 'Lake', kind: 'target', version: 1, created_at: '', updated_at: '' },
        ],
        next_cursor: null,
      });
    const { rerender } = render(
      <WaterProfiles
        workspaceId="ws-1"
        canWrite
        labels={labels}
        onSelect={vi.fn()}
        onWorkspaceStale={vi.fn()}
      />,
    );
    await screen.findByText('Lake');
    expect(listWaterProfiles).toHaveBeenNthCalledWith(2, 'ws-1', expect.any(AbortSignal), 'page-2');
    fireEvent.click(screen.getAllByRole('button', { name: labels.edit })[0]!);
    rerender(
      <WaterProfiles
        workspaceId="ws-1"
        canWrite={false}
        labels={labels}
        onSelect={vi.fn()}
        onWorkspaceStale={vi.fn()}
      />,
    );
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: labels.save })).not.toBeInTheDocument(),
    );
  });
});
