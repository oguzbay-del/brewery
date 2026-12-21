import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';

const api = vi.hoisted(() => ({
  getFermentationProfile: vi.fn(),
  createFermentationProfile: vi.fn(),
  updateFermentationProfile: vi.fn(),
}));
vi.mock('./api', () => api);

import { E27Route } from './E27Route';
import { e27Text } from './text';

const text = e27Text('en');
const profile = {
  id: 'p1',
  name: 'Ale',
  version: 3,
  steps: [{ name: 'Primary', temp_c: 18, duration_min: 10080, ramp_min: 30 }],
  created_at: '',
  updated_at: '',
};

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe('E27Route', () => {
  it('sends only the changed field with the current version', async () => {
    api.getFermentationProfile.mockResolvedValue(profile);
    api.updateFermentationProfile.mockResolvedValue({ ...profile, name: 'Lager', version: 4 });
    render(<E27Route workspaceId="w" profileId="p1" />);
    const input = await screen.findByLabelText(text.name);
    fireEvent.change(input, { target: { value: 'Lager' } });
    fireEvent.click(screen.getByRole('button', { name: text.save }));
    expect(await screen.findByText(text.saved)).toBeInTheDocument();
    expect(api.updateFermentationProfile).toHaveBeenCalledWith('w', 'p1', { name: 'Lager' }, 3);
  });

  it('keeps the ramp of a step when the steps change', async () => {
    api.getFermentationProfile.mockResolvedValue(profile);
    api.updateFermentationProfile.mockResolvedValue(profile);
    render(<E27Route workspaceId="w" profileId="p1" />);
    fireEvent.change(await screen.findByLabelText(text.stepName), { target: { value: 'Main' } });
    fireEvent.click(screen.getByRole('button', { name: text.save }));
    await waitFor(() => expect(api.updateFermentationProfile).toHaveBeenCalled());
    expect(api.updateFermentationProfile.mock.calls[0]?.[2]).toEqual({
      steps: [{ name: 'Main', temp_c: 18, duration_min: 10080, ramp_min: 30 }],
    });
  });

  it('creates a profile with an idempotency key and rejects an empty name', async () => {
    api.createFermentationProfile.mockResolvedValue({ ...profile, id: 'new' });
    render(<E27Route workspaceId="w" />);
    fireEvent.click(await screen.findByRole('button', { name: text.save }));
    expect(await screen.findByText(text.nameRequired)).toBeInTheDocument();
    expect(api.createFermentationProfile).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(text.name), { target: { value: 'New' } });
    fireEvent.click(screen.getByRole('button', { name: text.save }));
    expect(await screen.findByText(text.saved)).toBeInTheDocument();
    expect(api.createFermentationProfile).toHaveBeenCalledWith(
      'w',
      { name: 'New', steps: [] },
      expect.any(String),
    );
  });

  it('starts a blank draft when moving from edit to create', async () => {
    api.getFermentationProfile.mockResolvedValue(profile);
    api.createFermentationProfile.mockResolvedValue({ ...profile, id: 'new' });
    const { rerender } = render(<E27Route workspaceId="w" profileId="p1" />);
    expect(await screen.findByLabelText(text.name)).toHaveValue('Ale');
    rerender(<E27Route workspaceId="w" />);
    const input = screen.getByLabelText(text.name);
    expect(input).toHaveValue('');
    expect(screen.queryByLabelText(text.stepName)).not.toBeInTheDocument();
    fireEvent.change(input, { target: { value: 'New' } });
    fireEvent.click(screen.getByRole('button', { name: text.save }));
    await waitFor(() =>
      expect(api.createFermentationProfile).toHaveBeenCalledWith(
        'w',
        { name: 'New', steps: [] },
        expect.any(String),
      ),
    );
    expect(api.updateFermentationProfile).not.toHaveBeenCalled();
  });

  it('does not publish a save completed after navigating to a new draft', async () => {
    api.getFermentationProfile.mockResolvedValue(profile);
    let finishSave: (value: typeof profile) => void = () => {};
    api.updateFermentationProfile.mockReturnValue(
      new Promise<typeof profile>((resolve) => {
        finishSave = resolve;
      }),
    );
    const onSaved = vi.fn();
    const { rerender } = render(<E27Route workspaceId="w" profileId="p1" onSaved={onSaved} />);
    fireEvent.change(await screen.findByLabelText(text.name), { target: { value: 'Lager' } });
    fireEvent.click(screen.getByRole('button', { name: text.save }));
    expect(api.updateFermentationProfile).toHaveBeenCalledTimes(1);
    rerender(<E27Route workspaceId="w" onSaved={onSaved} />);
    await act(async () => finishSave({ ...profile, name: 'Lager' }));
    expect(screen.getByLabelText(text.name)).toHaveValue('');
    expect(screen.queryByText(text.saved)).not.toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('updates the created profile on the next save', async () => {
    const created = { ...profile, id: 'new', name: 'New', version: 1, steps: [] };
    api.createFermentationProfile.mockResolvedValue(created);
    api.updateFermentationProfile.mockResolvedValue({ ...created, name: 'Newer', version: 2 });
    render(<E27Route workspaceId="w" />);
    fireEvent.change(await screen.findByLabelText(text.name), { target: { value: 'New' } });
    fireEvent.click(screen.getByRole('button', { name: text.save }));
    expect(await screen.findByText(text.saved)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(text.name), { target: { value: 'Newer' } });
    fireEvent.click(screen.getByRole('button', { name: text.save }));
    await waitFor(() =>
      expect(api.updateFermentationProfile).toHaveBeenCalledWith('w', 'new', { name: 'Newer' }, 1),
    );
    expect(api.createFermentationProfile).toHaveBeenCalledTimes(1);
  });

  it.each([
    [500, 'saveError'],
    [403, 'saveForbidden'],
    [412, 'conflict'],
  ] as const)('maps a %s save failure to a message', async (status, key) => {
    api.getFermentationProfile.mockResolvedValue(profile);
    api.updateFermentationProfile.mockRejectedValue(new ApiError(status, null));
    render(<E27Route workspaceId="w" profileId="p1" />);
    fireEvent.change(await screen.findByLabelText(text.name), { target: { value: 'X' } });
    fireEvent.click(screen.getByRole('button', { name: text.save }));
    expect(await screen.findByText(text[key])).toBeInTheDocument();
  });

  it('shows loading, then an empty profile without steps', async () => {
    api.getFermentationProfile.mockResolvedValue({ ...profile, steps: [] });
    render(<E27Route workspaceId="w" profileId="p1" />);
    expect(screen.getByText(text.loading)).toBeInTheDocument();
    expect(await screen.findByLabelText(text.name)).toBeInTheDocument();
    expect(screen.queryByLabelText(text.stepName)).toBeNull();
  });

  it('shows a load error with retry and a forbidden state', async () => {
    api.getFermentationProfile.mockRejectedValueOnce(new ApiError(500, null));
    render(<E27Route workspaceId="w" profileId="p1" />);
    api.getFermentationProfile.mockRejectedValue(new ApiError(403, null));
    fireEvent.click(await screen.findByRole('button', { name: text.retry }));
    expect(await screen.findByText(text.forbiddenTitle)).toBeInTheDocument();
  });
});
