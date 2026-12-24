import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/errors';
import { WorkspaceGate, WorkspaceStatus, isSignedOut } from './WorkspaceGate';
import type { WorkspaceState } from './WorkspaceProvider';
import { useWorkspace } from './useWorkspace';

vi.mock('./useWorkspace', () => ({ useWorkspace: vi.fn() }));
vi.mock('./WorkspaceSetup', () => ({ WorkspaceSetup: () => <p>workspace setup</p> }));
vi.mock('../i18n/useText', () => ({
  useText: (key: string) => {
    if (key === 'ui.modules.loading') return 'Loading';
    if (key === 'ui.connected_apps.error_title') return 'Could not load';
    return key;
  },
}));
vi.mock('../shell/signInLink', () => ({
  rememberReturnHash: vi.fn(),
  SIGNIN_HASH: '#/signin',
}));

type State = ReturnType<typeof useWorkspace>;

function state(value: Record<string, unknown>): WorkspaceState {
  return value as unknown as WorkspaceState;
}

function given(value: Record<string, unknown>): void {
  vi.mocked(useWorkspace).mockReturnValue(value as unknown as State);
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('isSignedOut', () => {
  it('is true when the session request answers 401', () => {
    expect(isSignedOut(state({ status: 'error', error: new ApiError(401, null) }))).toBe(true);
  });

  it('is false for other failures and other states', () => {
    expect(isSignedOut(state({ status: 'error', error: new ApiError(500, null) }))).toBe(false);
    expect(isSignedOut(state({ status: 'error', error: new Error('boom') }))).toBe(false);
    expect(isSignedOut(state({ status: 'loading' }))).toBe(false);
    expect(isSignedOut(state({ status: 'ready', workspaceId: 'ws-1' }))).toBe(false);
    expect(isSignedOut(state({ status: 'empty' }))).toBe(false);
  });
});

describe('WorkspaceStatus', () => {
  it('shows the loading text while the workspace loads', () => {
    given({ status: 'loading' });
    render(<WorkspaceStatus />);

    expect(screen.getByRole('status').textContent).toBe('Loading');
  });

  it('shows the workspace setup when the user has no workspace', () => {
    given({ status: 'empty' });
    render(<WorkspaceStatus />);

    expect(screen.getByText('workspace setup')).toBeTruthy();
  });

  it('shows the error text when the workspace fails to load', () => {
    given({ status: 'error', error: new ApiError(500, null) });
    render(<WorkspaceStatus />);

    expect(screen.getByRole('alert').textContent).toBe('Could not load');
  });

  it('renders nothing when the workspace is ready', () => {
    given({ status: 'ready', workspaceId: 'ws-1' });
    const { container } = render(<WorkspaceStatus />);

    expect(container.firstChild).toBeNull();
  });

  it('renders nothing when the user is signed out', () => {
    given({ status: 'error', error: new ApiError(401, null) });
    const { container } = render(<WorkspaceStatus />);

    expect(container.firstChild).toBeNull();
  });
});

describe('WorkspaceGate', () => {
  it('renders the children with the workspace id', () => {
    given({ status: 'ready', workspaceId: 'ws-7' });
    render(<WorkspaceGate>{(id) => <p>{`workspace ${id}`}</p>}</WorkspaceGate>);

    expect(screen.getByText('workspace ws-7')).toBeTruthy();
  });

  it('shows the workspace status instead of the children while loading', () => {
    given({ status: 'loading' });
    render(<WorkspaceGate>{() => <p>content</p>}</WorkspaceGate>);

    expect(screen.getByRole('status')).toBeTruthy();
    expect(screen.queryByText('content')).toBeNull();
  });
});
