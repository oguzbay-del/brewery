import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCREEN_ROUTES, SETTINGS_ENTRIES, screenHash } from '../../shell/navigation';

const api = vi.hoisted(() => ({
  listPackageTypes: vi.fn(),
  createPackageType: vi.fn(),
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
