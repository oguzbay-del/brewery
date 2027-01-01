import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/errors';
import { SCREEN_ROUTES, SETTINGS_ENTRIES, screenHash } from '../../shell/navigation';

const api = vi.hoisted(() => ({
  listPackageTypes: vi.fn(),
  createPackageType: vi.fn(),
  updatePackageType: vi.fn(),
  deletePackageType: vi.fn(),
}));

vi.mock('./api', () => api);

import { PackageTypesScreen } from './PackageTypesScreen';

beforeEach(() => {
  localStorage.setItem('demleme.locale', 'en');
  for (const mock of Object.values(api)) mock.mockReset();
  api.listPackageTypes.mockResolvedValue({ items: [] });
});

afterEach(cleanup);

describe('E59 package types screen', () => {
  it('lists the package types of the workspace', async () => {
    api.listPackageTypes.mockResolvedValue({
      items: [
        {
          id: 'p-1',
          kind: 'keg',
          name: 'Keg 20 L',
          volume_l: 20,
          single_use: false,
          system: true,
        },
      ],
    });
    render(<PackageTypesScreen workspaceId="ws-1" />);
    expect(await screen.findByText('Keg 20 L')).toBeInTheDocument();
    expect(api.listPackageTypes).toHaveBeenCalledWith('ws-1', expect.any(AbortSignal));
  });

  it('creates a package type with the validated fields', async () => {
    api.createPackageType.mockResolvedValue({
      id: 'p-1',
      kind: 'keg',
      name: 'Keg 20 L',
      volume_l: 20,
      single_use: true,
      system: false,
    });
    render(<PackageTypesScreen workspaceId="ws-1" />);
    fireEvent.change(await screen.findByLabelText('Name'), { target: { value: 'Keg 20 L' } });
    fireEvent.change(screen.getByLabelText('Type'), { target: { value: 'keg' } });
    fireEvent.change(screen.getByLabelText('Volume (L)'), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create' }));
    await waitFor(() =>
      expect(api.createPackageType).toHaveBeenCalledWith(
        'ws-1',
        expect.objectContaining({ kind: 'keg', name: 'Keg 20 L', volume_l: 20, single_use: true }),
        expect.any(String),
      ),
    );
    expect(await screen.findByText('Keg 20 L')).toBeInTheDocument();
  });
});

describe('E59 edit and delete', () => {
  const own = {
    id: 'p-2',
    kind: 'keg',
    name: 'Keg 30 L',
    volume_l: 30,
    single_use: false,
    material: 'Steel',
    tare_kg: 9.5,
    system: false,
    version: 4,
  };

  it('changes a workspace row in the form and shows the new values', async () => {
    api.listPackageTypes.mockResolvedValue({ items: [own] });
    api.updatePackageType.mockResolvedValue({ ...own, name: 'Keg A', tare_kg: null, version: 5 });
    render(<PackageTypesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Keg 30 L' }));
    expect(screen.getByLabelText('Volume (L)')).toHaveValue(30);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Keg A' } });
    fireEvent.change(screen.getByLabelText('Empty weight (kg)'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Keg A')).toBeInTheDocument();
    expect(api.updatePackageType).toHaveBeenCalledWith('ws-1', own, {
      kind: 'keg',
      name: 'Keg A',
      volume_l: 30,
      single_use: false,
      material: 'Steel',
      tare_kg: null,
    });
    expect(screen.getByRole('button', { name: 'Create' })).toBeInTheDocument();
  });

  it('deletes after a confirmation and explains a row in use', async () => {
    api.listPackageTypes.mockResolvedValue({ items: [own] });
    api.deletePackageType.mockRejectedValueOnce(new ApiError(409, null));
    api.deletePackageType.mockResolvedValueOnce(undefined);
    render(<PackageTypesScreen workspaceId="ws-1" />);
    const press = async (): Promise<void> => {
      fireEvent.click(await screen.findByRole('button', { name: 'Delete Keg 30 L' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    };
    await press();
    expect(await screen.findByRole('alert')).toHaveTextContent('This package type is in use.');
    await press();
    await waitFor(() => expect(screen.queryByText('Keg 30 L')).not.toBeInTheDocument());
    expect(api.deletePackageType).toHaveBeenLastCalledWith('ws-1', own);
  });

  it('gives no actions on a system row and reloads after a newer change', async () => {
    api.listPackageTypes.mockResolvedValue({
      items: [own, { ...own, id: 'p-3', name: 'Bottle', system: true }],
    });
    api.updatePackageType.mockRejectedValue(new ApiError(412, null));
    render(<PackageTypesScreen workspaceId="ws-1" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit Keg 30 L' }));
    expect(screen.queryByRole('button', { name: 'Edit Bottle' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Another change came first.');
    await waitFor(() => expect(api.listPackageTypes).toHaveBeenCalledTimes(2));
  });
});

describe('E59 route registration', () => {
  it('registers the screen route under settings', () => {
    expect(SCREEN_ROUTES.find((route) => route.key === 'E59')).toEqual({
      key: 'E59',
      pattern: '/settings/package-types',
      moduleId: 'production',
    });
    expect(screenHash('E59')).toBe('#/settings/package-types');
    const keys = SETTINGS_ENTRIES.flatMap((entry) => (entry.kind === 'screen' ? [entry.key] : []));
    expect(keys.indexOf('E59')).toBe(keys.indexOf('E29') + 1);
  });
});
