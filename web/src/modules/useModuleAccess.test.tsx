import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WorkspaceModule } from '../api/modules';
import { useWorkspace } from '../workspace/useWorkspace';
import { ModulesProvider, useModuleAccess } from './ModulesProvider';
import { useModules } from './useModules';

vi.mock('./useModules', () => ({ useModules: vi.fn() }));
vi.mock('../workspace/useWorkspace', () => ({ useWorkspace: vi.fn() }));
vi.mock('../api/client', () => ({
  onModuleError: () => () => undefined,
}));

const workspaceId = '0192f1c0-7a3b-7000-8000-00000000000c';

function makeModule(
  overrides: Partial<WorkspaceModule> & Pick<WorkspaceModule, 'id'>,
): WorkspaceModule {
  return { enabled: true, read_only: false, ...overrides } as WorkspaceModule;
}

function mockReady(modules: WorkspaceModule[]): void {
  vi.mocked(useWorkspace).mockReturnValue({
    status: 'ready',
    workspaceId,
  } as ReturnType<typeof useWorkspace>);
  vi.mocked(useModules).mockReturnValue({
    status: 'ready',
    modules,
  } as ReturnType<typeof useModules>);
}

function mockLoading(): void {
  vi.mocked(useWorkspace).mockReturnValue({
    status: 'ready',
    workspaceId,
  } as ReturnType<typeof useWorkspace>);
  vi.mocked(useModules).mockReturnValue({
    status: 'loading',
    modules: null,
  } as ReturnType<typeof useModules>);
}

function useNullModuleAccess() {
  return useModuleAccess(null);
}

function useCoreModuleAccess() {
  return useModuleAccess('core');
}

function useModuleAccessWithProps({ id }: { id: string | null }) {
  return useModuleAccess(id);
}

function renderAccess(moduleId: string | null) {
  return renderHook(useModuleAccessWithProps, {
    wrapper: ({ children }) => <ModulesProvider>{children}</ModulesProvider>,
    initialProps: { id: moduleId },
  });
}

describe('useModuleAccess', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns "on" for a null module id', () => {
    const { result } = renderHook(useNullModuleAccess);
    expect(result.current).toBe('on');
  });

  it('returns "unknown" without a provider', () => {
    const { result } = renderHook(useCoreModuleAccess);
    expect(result.current).toBe('unknown');
  });

  it('returns "loading" while modules are loading', () => {
    mockLoading();
    const { result } = renderAccess('core');
    expect(result.current).toBe('loading');
  });

  it('returns "on" for an enabled writable module', () => {
    mockReady([makeModule({ id: 'core' })]);
    const { result } = renderAccess('core');
    expect(result.current).toBe('on');
  });

  it('returns "read_only" for an enabled read-only module', () => {
    mockReady([makeModule({ id: 'core', read_only: true })]);
    const { result } = renderAccess('core');
    expect(result.current).toBe('read_only');
  });

  it('returns "off" for a disabled module', () => {
    mockReady([makeModule({ id: 'core', enabled: false })]);
    const { result } = renderAccess('core');
    expect(result.current).toBe('off');
  });

  it('returns "off" for a module id that is not in the list', () => {
    mockReady([makeModule({ id: 'core' })]);
    const { result } = renderAccess('unknown-module');
    expect(result.current).toBe('off');
  });
});
