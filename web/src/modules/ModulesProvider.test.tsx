import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ModuleErrorKind } from '../api/errors';
import { ModulesProvider, useModuleNotice } from './ModulesProvider';

const { moduleErrorListeners } = vi.hoisted(() => ({
  moduleErrorListeners: new Set<(kind: ModuleErrorKind) => void>(),
}));

vi.mock('../api/client', () => ({
  onModuleError: (listener: (kind: ModuleErrorKind) => void) => {
    moduleErrorListeners.add(listener);
    return () => {
      moduleErrorListeners.delete(listener);
    };
  },
}));

vi.mock('../workspace/useWorkspace', () => ({
  useWorkspace: () => ({ status: 'ready', workspaceId: '12345678-1234-4234-8234-123456789abc' }),
}));

vi.mock('./useModules', () => ({
  useModules: () => ({
    status: 'ready',
    modules: [{ id: 'core', enabled: true, read_only: false }],
  }),
}));

function emitModuleError(kind: ModuleErrorKind) {
  act(() => {
    for (const listener of moduleErrorListeners) listener(kind);
  });
}

function NoticeProbe() {
  const { notice, dismiss } = useModuleNotice();
  return (
    <div>
      <span data-testid="notice">{notice ?? 'none'}</span>
      <button type="button" onClick={dismiss}>
        Dismiss
      </button>
    </div>
  );
}

afterEach(() => {
  cleanup();
  moduleErrorListeners.clear();
});

describe('useModuleNotice', () => {
  it('starts with no notice and keeps the kind of the last module error', () => {
    render(
      <ModulesProvider>
        <NoticeProbe />
      </ModulesProvider>,
    );
    expect(screen.getByTestId('notice')).toHaveTextContent('none');
    emitModuleError('module_read_only');
    expect(screen.getByTestId('notice')).toHaveTextContent('module_read_only');
    emitModuleError('module_disabled');
    expect(screen.getByTestId('notice')).toHaveTextContent('module_disabled');
  });

  it('clears the notice when the user dismisses it', () => {
    render(
      <ModulesProvider>
        <NoticeProbe />
      </ModulesProvider>,
    );
    emitModuleError('module_disabled');
    expect(screen.getByTestId('notice')).toHaveTextContent('module_disabled');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.getByTestId('notice')).toHaveTextContent('none');
  });

  it('returns a null notice and a no-op dismiss without a provider', () => {
    render(<NoticeProbe />);
    expect(screen.getByTestId('notice')).toHaveTextContent('none');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.getByTestId('notice')).toHaveTextContent('none');
    emitModuleError('module_disabled');
    expect(screen.getByTestId('notice')).toHaveTextContent('none');
  });
});
