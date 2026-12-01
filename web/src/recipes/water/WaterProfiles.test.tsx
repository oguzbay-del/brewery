import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({
  listWaterProfiles: vi.fn(),
  createWaterProfile: vi.fn(),
  updateWaterProfile: vi.fn(),
}));

import { createWaterProfile, listWaterProfiles } from './api';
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
});
