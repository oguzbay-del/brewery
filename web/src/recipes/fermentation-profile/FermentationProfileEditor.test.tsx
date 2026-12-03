import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const moduleState = vi.hoisted(() => ({ access: 'on' }));
const locale = vi.hoisted(() => ({ value: 'en' }));
const api = vi.hoisted(() => ({
  listFermentationProfiles: vi.fn(),
  createFermentationProfile: vi.fn(),
  updateFermentationProfile: vi.fn(),
}));

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  ...api,
}));
vi.mock('../../i18n/catalog', () => ({ resolveLocale: () => locale.value }));
vi.mock('../../modules/ModulesProvider', () => ({
  useModuleAccess: () => moduleState.access,
}));

import { ApiError, StaleVersionError } from '../../api/errors';
import FermentationProfileEditor from './FermentationProfileEditor';

const profile = {
  id: 'profile-1',
  name: 'Ale',
  notes: 'Primary then rest',
  steps: [
    { name: 'Primary', temp_c: 19, duration_min: 5760, ramp_min: 0 },
    { name: 'Rest', temp_c: 21, duration_min: 2880, ramp_min: 120 },
  ],
  created_at: '2026-12-01T00:00:00Z',
  updated_at: '2026-12-01T00:00:00Z',
  version: 3,
};

beforeEach(() => {
  moduleState.access = 'on';
  locale.value = 'en';
  api.listFermentationProfiles.mockReset();
  api.createFermentationProfile.mockReset();
  api.updateFermentationProfile.mockReset();
  api.listFermentationProfiles.mockResolvedValue({ items: [profile], next_cursor: null });
});

afterEach(() => cleanup());

describe('FermentationProfileEditor', () => {
  it('shows loading and stale-workspace-safe states', async () => {
    let resolveOld: (value: unknown) => void = () => undefined;
    api.listFermentationProfiles.mockImplementation((workspaceId: string) => {
      if (workspaceId === 'old') return new Promise((resolve) => (resolveOld = resolve));
      return new Promise(() => undefined);
    });
    const view = render(<FermentationProfileEditor workspaceId="old" />);
    expect(screen.getByText('Loading fermentation profiles.')).toBeInTheDocument();
    view.rerender(<FermentationProfileEditor workspaceId="new" />);
    resolveOld({ items: [profile], next_cursor: null });
    expect(await screen.findByText('Loading fermentation profiles.')).toBeInTheDocument();
    expect(screen.queryByText('Ale')).not.toBeInTheDocument();
  });

  it('shows an error and retries loading', async () => {
    api.listFermentationProfiles
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ items: [], next_cursor: null });
    render(<FermentationProfileEditor workspaceId="ws-1" />);
    expect(
      await screen.findByText('Fermentation profiles could not be loaded.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByText('No fermentation profiles.')).toBeInTheDocument();
  });

  it('lists and selects a profile through the typed callback', async () => {
    const onSelect = vi.fn();
    render(
      <FermentationProfileEditor
        workspaceId="ws-1"
        selectedProfileId="profile-1"
        onSelect={onSelect}
      />,
    );
    expect(await screen.findByText('Ale')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Selected' }));
    expect(onSelect).toHaveBeenCalledWith({ id: 'profile-1', name: 'Ale', version: 3 });
  });

  it('creates, adds and reorders steps before save', async () => {
    api.createFermentationProfile.mockResolvedValue({ ...profile, name: 'Lager' });
    render(<FermentationProfileEditor workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create profile' }));
    fireEvent.change(screen.getByLabelText('Profile name'), { target: { value: 'Lager' } });
    fireEvent.change(screen.getByLabelText('Step name'), { target: { value: 'First' } });
    fireEvent.change(screen.getByLabelText('Duration (minutes)'), {
      target: { value: '1440' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Add step' }));
    const names = screen.getAllByLabelText('Step name');
    fireEvent.change(names[1]!, { target: { value: 'Second' } });
    fireEvent.change(screen.getAllByLabelText('Duration (minutes)')[1]!, {
      target: { value: '2880' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Move step up 2' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() =>
      expect(api.createFermentationProfile).toHaveBeenCalledWith(
        'ws-1',
        expect.objectContaining({
          name: 'Lager',
          steps: [
            expect.objectContaining({ name: 'Second', duration_min: 2880 }),
            expect.objectContaining({ name: 'First', duration_min: 1440 }),
          ],
        }),
        expect.any(String),
        expect.any(AbortSignal),
      ),
    );
  });

  it('removes a step before save', async () => {
    api.updateFermentationProfile.mockResolvedValue({ ...profile, steps: [profile.steps[1]] });
    render(<FermentationProfileEditor workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Remove step' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() =>
      expect(api.updateFermentationProfile).toHaveBeenCalledWith(
        'ws-1',
        'profile-1',
        expect.objectContaining({
          steps: [expect.objectContaining({ name: 'Rest' })],
        }),
        3,
        expect.any(AbortSignal),
      ),
    );
  });

  it('marks invalid step data and focuses the profile name', async () => {
    render(<FermentationProfileEditor workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create profile' }));
    const name = screen.getByLabelText('Profile name');
    expect(name).toHaveFocus();
    fireEvent.change(name, { target: { value: 'Lager' } });
    const duration = screen.getByLabelText('Duration (minutes)');
    fireEvent.change(duration, { target: { value: '-1' } });
    expect(duration).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled();
  });

  it('renders the Turkish text catalog', async () => {
    locale.value = 'tr';
    render(<FermentationProfileEditor workspaceId="ws-1" />);
    expect(
      await screen.findByRole('heading', { name: 'Fermantasyon profilleri' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Profil oluştur' })).toBeInTheDocument();
  });

  it('patches an existing ordered profile', async () => {
    api.updateFermentationProfile.mockResolvedValue({ ...profile, notes: 'Updated' });
    render(<FermentationProfileEditor workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Updated' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    await waitFor(() =>
      expect(api.updateFermentationProfile).toHaveBeenCalledWith(
        'ws-1',
        'profile-1',
        expect.objectContaining({ notes: 'Updated' }),
        3,
        expect.any(AbortSignal),
      ),
    );
  });

  it('prevents duplicate saves and retries a create with the same key', async () => {
    let resolveSave: (value: unknown) => void = () => undefined;
    api.createFermentationProfile.mockReturnValue(
      new Promise((resolve) => {
        resolveSave = resolve;
      }),
    );
    render(<FermentationProfileEditor workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create profile' }));
    fireEvent.change(screen.getByLabelText('Profile name'), { target: { value: 'Ale' } });
    const save = screen.getByRole('button', { name: 'Save profile' });
    fireEvent.click(save);
    expect(save).toBeDisabled();
    fireEvent.click(save);
    expect(api.createFermentationProfile).toHaveBeenCalledTimes(1);
    const key = api.createFermentationProfile.mock.calls[0]?.[2];
    resolveSave({ ...profile, name: 'Ale' });
    expect(key).toEqual(expect.any(String));
  });

  it('retries a failed create with its original idempotency key', async () => {
    api.createFermentationProfile
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce({ ...profile, name: 'Ale' });
    render(<FermentationProfileEditor workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create profile' }));
    fireEvent.change(screen.getByLabelText('Profile name'), { target: { value: 'Ale' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    const retry = await screen.findByRole('button', { name: 'Retry save' });
    const firstKey = api.createFermentationProfile.mock.calls[0]?.[2];
    fireEvent.click(retry);
    await waitFor(() => expect(api.createFermentationProfile).toHaveBeenCalledTimes(2));
    expect(api.createFermentationProfile.mock.calls[1]?.[2]).toBe(firstKey);
  });

  it('shows stale data and blocks another save', async () => {
    api.updateFermentationProfile.mockRejectedValue(
      new StaleVersionError(412, {
        code: 'stale_version',
        status: 412,
        title: 'Changed',
        type: 'error',
        current: { version: 4, conflicting_fields: [] },
      } as never),
    );
    render(<FermentationProfileEditor workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('changed elsewhere');
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled();
  });

  it('reloads the latest profile after a stale conflict', async () => {
    api.listFermentationProfiles
      .mockResolvedValueOnce({ items: [profile], next_cursor: null })
      .mockResolvedValueOnce({
        items: [{ ...profile, name: 'Latest Ale', version: 4 }],
        next_cursor: null,
      });
    api.updateFermentationProfile.mockRejectedValue(
      new StaleVersionError(412, { current: { version: 4 } } as never),
    );
    render(<FermentationProfileEditor workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Reload latest profile' }));
    expect(await screen.findByText('Latest Ale')).toBeInTheDocument();
    expect(screen.queryByLabelText('Profile name')).not.toBeInTheDocument();
  });

  it('shows a forbidden read state without a retry action', async () => {
    api.listFermentationProfiles.mockRejectedValue(
      new ApiError(403, { code: 'forbidden' } as never),
    );
    render(<FermentationProfileEditor workspaceId="ws-1" />);
    expect(
      await screen.findByText('You do not have permission to view fermentation profiles.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Retry' })).not.toBeInTheDocument();
  });

  it('keeps keyboard focus when a step moves', async () => {
    render(<FermentationProfileEditor workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    const move = screen.getByRole('button', { name: 'Move step up 2' });
    move.focus();
    fireEvent.click(move);
    expect(screen.getByRole('button', { name: 'Move step down 1' })).toHaveFocus();
  });

  it('ignores a save result after the workspace changes', async () => {
    let resolveSave: (value: unknown) => void = () => undefined;
    api.createFermentationProfile.mockReturnValue(
      new Promise((resolve) => {
        resolveSave = resolve;
      }),
    );
    api.listFermentationProfiles.mockImplementation((workspaceId: string) =>
      workspaceId === 'new'
        ? new Promise(() => undefined)
        : Promise.resolve({ items: [], next_cursor: null }),
    );
    const onSelect = vi.fn();
    const view = render(<FermentationProfileEditor workspaceId="old" onSelect={onSelect} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Create profile' }));
    fireEvent.change(screen.getByLabelText('Profile name'), { target: { value: 'Ale' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    view.rerender(<FermentationProfileEditor workspaceId="new" onSelect={onSelect} />);
    resolveSave({ ...profile, name: 'Ale' });
    await waitFor(() => expect(onSelect).not.toHaveBeenCalled());
    expect(screen.queryByText('Profile saved.')).not.toBeInTheDocument();
  });

  it('fails closed after a forbidden write', async () => {
    api.updateFermentationProfile.mockRejectedValue(
      new ApiError(403, {
        code: 'forbidden',
        status: 403,
        title: 'Forbidden',
        type: 'error',
      } as never),
    );
    render(<FermentationProfileEditor workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save profile' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('do not have permission');
    expect(screen.getByRole('button', { name: 'Save profile' })).toBeDisabled();
  });

  it.each(['read_only', 'off', 'loading', 'unknown'])(
    'blocks writes for module access %s',
    async (access) => {
      moduleState.access = access;
      render(<FermentationProfileEditor workspaceId="ws-1" />);
      expect(await screen.findByRole('button', { name: 'Create profile' })).toBeDisabled();
      expect(screen.getByRole('button', { name: 'Edit' })).toBeDisabled();
    },
  );
});
