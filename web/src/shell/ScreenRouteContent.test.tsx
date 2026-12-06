import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  useWorkspace: vi.fn(),
  useModuleAccess: vi.fn(),
}));
vi.mock('../workspace/useWorkspace', () => ({ useWorkspace: mocks.useWorkspace }));
vi.mock('../modules/ModulesProvider', () => ({ useModuleAccess: mocks.useModuleAccess }));
vi.mock('../recipes/alternative', () => ({
  AlternativeRecipeForm: (props: { workspaceId: string; canWrite: boolean }) => (
    <div data-testid="e33">{`${props.workspaceId}:${String(props.canWrite)}`}</div>
  ),
}));

import { ScreenRouteContent } from './ScreenRouteContent';
import { matchScreenRoute } from './screenRoutes';

afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function renderRoute(hash: string) {
  const match = matchScreenRoute(hash);
  if (!match) throw new Error(`no route for ${hash}`);
  return render(<ScreenRouteContent match={match} />);
}

describe('ScreenRouteContent E33', () => {
  it('renders the alternative recipe form for a ready workspace with write access', () => {
    mocks.useWorkspace.mockReturnValue({ status: 'ready', workspaceId: 'w1' });
    mocks.useModuleAccess.mockReturnValue('on');
    renderRoute('#/recipes/new?type=alternative');
    expect(screen.getByTestId('e33')).toHaveTextContent('w1:true');
  });

  it('passes read-only access as canWrite false', () => {
    mocks.useWorkspace.mockReturnValue({ status: 'ready', workspaceId: 'w1' });
    mocks.useModuleAccess.mockReturnValue('read_only');
    renderRoute('#/recipes/new?type=alternative');
    expect(screen.getByTestId('e33')).toHaveTextContent('w1:false');
  });

  it('renders nothing while the workspace is not ready', () => {
    mocks.useWorkspace.mockReturnValue({ status: 'loading' });
    mocks.useModuleAccess.mockReturnValue('on');
    renderRoute('#/recipes/new?type=alternative');
    expect(screen.queryByTestId('e33')).toBeNull();
  });
});
