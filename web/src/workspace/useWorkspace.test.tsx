import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useWorkspace } from './useWorkspace';

describe('useWorkspace', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('throws when the hook is outside WorkspaceProvider', () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(() => renderHook(() => useWorkspace())).toThrow(
      'useWorkspace requires WorkspaceProvider',
    );

    errorSpy.mockRestore();
  });
});
