import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  apiFetch,
}));

import { useWorkspaceActions, WorkspaceProvider } from '../workspace/WorkspaceProvider';
import {
  NavigationProfileProvider,
  profileFromSession,
  useNavigationProfile,
} from './NavigationProfile';

function Probe() {
  const profile = useNavigationProfile();
  return <p>{`${profile.mode ?? 'unknown'}:${profile.permissions?.join(',') ?? 'unknown'}`}</p>;
}

afterEach(() => {
  cleanup();
  apiFetch.mockReset();
  sessionStorage.clear();
});

describe('navigation profile', () => {
  it('reads the mode and the permissions of the selected workspace', () => {
    const session = {
      workspaces: [
        { id: 'w1', mode: 'home', permissions: ['recipe.view'] },
        { id: 'w2', mode: 'business', permissions: ['recipe.approve', 7] },
      ],
    };
    expect(profileFromSession(session, 'w2')).toEqual({
      mode: 'business',
      permissions: ['recipe.approve'],
    });
    expect(profileFromSession(session, 'w3')).toEqual({ mode: null, permissions: null });
    expect(profileFromSession({ workspaces: [{ id: 'w1', mode: 'other' }] }, 'w1')).toEqual({
      mode: null,
      permissions: null,
    });
  });

  it('is unknown without a provider', () => {
    render(<Probe />);
    expect(screen.getByText('unknown:unknown')).toBeInTheDocument();
  });

  it('loads the profile of the workspace from the session', async () => {
    apiFetch.mockResolvedValue({
      workspaces: [{ id: 'w1', mode: 'business', permissions: ['reports.export'] }],
    });
    render(
      <WorkspaceProvider>
        <NavigationProfileProvider>
          <Probe />
        </NavigationProfileProvider>
      </WorkspaceProvider>,
    );
    expect(await screen.findByText('business:reports.export')).toBeInTheDocument();
  });

  it('stays unknown when the session request fails', async () => {
    apiFetch.mockResolvedValueOnce({ workspaces: [{ id: 'w1' }] });
    apiFetch.mockRejectedValueOnce(new Error('failed'));
    render(
      <WorkspaceProvider>
        <NavigationProfileProvider>
          <Probe />
        </NavigationProfileProvider>
      </WorkspaceProvider>,
    );
    await vi.waitFor(() => expect(apiFetch).toHaveBeenCalledTimes(2));
    expect(screen.getByText('unknown:unknown')).toBeInTheDocument();
  });

  it('follows a mode change after the workspace loads again', async () => {
    const session = (mode: string) => ({ workspaces: [{ id: 'w1', mode, permissions: [] }] });
    apiFetch.mockResolvedValue(session('business'));
    function Reload() {
      const { reload } = useWorkspaceActions();
      return (
        <button type="button" onClick={() => reload()}>
          reload
        </button>
      );
    }
    render(
      <WorkspaceProvider>
        <NavigationProfileProvider>
          <Probe />
          <Reload />
        </NavigationProfileProvider>
      </WorkspaceProvider>,
    );
    expect(await screen.findByText('business:')).toBeInTheDocument();
    apiFetch.mockResolvedValue(session('home'));
    fireEvent.click(screen.getByRole('button', { name: 'reload' }));
    expect(await screen.findByText('home:')).toBeInTheDocument();
  });
});
