import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const moduleState = vi.hoisted(() => ({ access: 'on' }));
const api = vi.hoisted(() => ({
  listFermentationProfiles: vi.fn(),
  createFermentationProfile: vi.fn(),
  updateFermentationProfile: vi.fn(),
}));

vi.mock('./api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./api')>()),
  ...api,
}));
vi.mock('../../i18n/catalog', () => ({ resolveLocale: () => 'en' }));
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
      ),
    );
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
      ),
    );
  });

  it('prevents duplicate saves while the request is pending', async () => {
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
    resolveSave({ ...profile, name: 'Ale' });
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
