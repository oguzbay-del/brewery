import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({
  listFermentationProfiles: vi.fn(),
  getFermentationProfile: vi.fn(),
  createFermentationProfile: vi.fn(),
  updateFermentationProfile: vi.fn(),
}));
vi.mock('./api', () => api);

import { E27ProfilesRoute } from './E27ProfilesRoute';
import { e27Text } from './text';

const text = e27Text('en');
const ale = { id: 'p1', name: 'Ale', version: 1, steps: [], created_at: '', updated_at: '' };
const lager = { ...ale, id: 'p2', name: 'Lager' };

function Host({ canWrite = true, start }: { canWrite?: boolean; start?: string }) {
  const [id, setId] = useState(start);
  return <E27ProfilesRoute workspaceId="w" profileId={id} canWrite={canWrite} onOpen={setId} />;
}

const picker = () => screen.findByRole('button', { name: new RegExp(text.picker) });

async function pick(name: string) {
  fireEvent.click(await picker());
  fireEvent.click(await screen.findByRole('option', { name }));
}

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E27ProfilesRoute', () => {
  it('opens the saved profile of the route', async () => {
    api.listFermentationProfiles.mockResolvedValue([ale, lager]);
    api.getFermentationProfile.mockResolvedValue(lager);
    render(<Host start="p2" />);
    expect(await screen.findByLabelText(text.name)).toHaveValue('Lager');
    expect(api.getFermentationProfile).toHaveBeenCalledWith('w', 'p2', expect.any(AbortSignal));
    expect(await picker()).toHaveTextContent('Lager');
  });

  it('opens a profile from the list and starts a new one', async () => {
    api.listFermentationProfiles.mockResolvedValue([ale, lager]);
    api.getFermentationProfile.mockResolvedValue(ale);
    render(<Host />);
    await pick('Ale');
    await waitFor(() => expect(screen.getByLabelText(text.name)).toHaveValue('Ale'));
    await pick(text.newProfile);
    expect(screen.getByLabelText(text.name)).toHaveValue('');
  });

  it('adds a created profile to the list and starts a blank draft after it', async () => {
    const created = { ...ale, id: 'p3', name: 'Kveik' };
    api.listFermentationProfiles.mockResolvedValueOnce([ale]).mockResolvedValue([ale, created]);
    api.createFermentationProfile.mockResolvedValue(created);
    render(<Host />);
    await picker();
    fireEvent.change(screen.getByLabelText(text.name), { target: { value: 'Kveik' } });
    fireEvent.click(screen.getByRole('button', { name: text.save }));
    expect(await screen.findByText(text.saved)).toBeInTheDocument();
    await waitFor(async () => expect(await picker()).toHaveTextContent('Kveik'));
    await pick(text.newProfile);
    expect(screen.getByLabelText(text.name)).toHaveValue('');
  });

  it('is read only without the write permission', async () => {
    api.listFermentationProfiles.mockResolvedValue([ale]);
    api.getFermentationProfile.mockResolvedValue(ale);
    render(<Host canWrite={false} />);
    expect(await screen.findByText(text.pickTitle)).toBeInTheDocument();
    expect(screen.queryByLabelText(text.name)).not.toBeInTheDocument();
    await pick('Ale');
    expect(await screen.findByLabelText(text.name)).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: text.save })).toBeDisabled();
  });

  it('keeps the form usable when the list fails, and says when the list is not permitted', async () => {
    api.listFermentationProfiles
      .mockRejectedValueOnce(new Error('offline'))
      .mockRejectedValueOnce(new ApiError(403, null));
    render(<Host />);
    expect(await screen.findByText(text.listError)).toBeInTheDocument();
    expect(screen.getByLabelText(text.name)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: text.retry }));
    expect(await screen.findByText(text.listForbidden)).toBeInTheDocument();
  });
});
