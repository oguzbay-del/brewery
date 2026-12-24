import { describe, expect, it } from 'vitest';
import type { ConsentRequestView, ConsentWorkspace } from './api';
import { COSTS_SCOPE, defaultScopes, newScopes, scopeTextKey, scopesToSend } from './scopes';

type Requested = { scope: string; write: boolean };

function view(requested: Requested[]): ConsentRequestView {
  return { requested_scopes: requested } as unknown as ConsentRequestView;
}

function workspace(granted: string[], allowed: string[]): ConsentWorkspace {
  return { granted_scopes: granted, allowed_scopes: allowed } as unknown as ConsentWorkspace;
}

describe('scopeTextKey', () => {
  it('returns the catalog key of a known scope', () => {
    expect(scopeTextKey('recipes:read')).toBe('ui.consent.scope_recipes_read');
    expect(scopeTextKey('measurements:write')).toBe('ui.consent.scope_measurements_write');
    expect(scopeTextKey(COSTS_SCOPE)).toBe('ui.consent.scope_costs_read');
  });

  it('returns null for an unknown scope', () => {
    expect(scopeTextKey('admin:all')).toBeNull();
  });
});

describe('newScopes', () => {
  const request = view([
    { scope: 'recipes:read', write: false },
    { scope: 'measurements:write', write: true },
    { scope: 'stock:read', write: false },
  ]);

  it('returns every requested scope when the workspace granted none', () => {
    const ws = workspace([], ['recipes:read']);
    expect(newScopes(request, ws)).toEqual([
      { scope: 'recipes:read', write: false },
      { scope: 'measurements:write', write: true },
      { scope: 'stock:read', write: false },
    ]);
  });

  it('skips the scopes that the workspace already granted', () => {
    const granted = ['recipes:read', 'stock:read'];
    const ws = workspace(granted, ['recipes:read']);
    expect(newScopes(request, ws)).toEqual([{ scope: 'measurements:write', write: true }]);
  });

  it('treats every scope as new without a workspace', () => {
    expect(newScopes(request, null)).toEqual(request.requested_scopes);
  });
});

describe('defaultScopes', () => {
  const request = view([
    { scope: 'recipes:read', write: false },
    { scope: 'measurements:write', write: true },
    { scope: COSTS_SCOPE, write: false },
    { scope: 'stock:read', write: false },
  ]);

  it('starts with the new read scopes that are allowed', () => {
    const allowed = ['recipes:read', 'measurements:write', COSTS_SCOPE, 'stock:read'];
    const ws = workspace([], allowed);
    const checked = [...defaultScopes(request, ws)];
    expect(checked).toEqual(['recipes:read', 'stock:read']);
  });

  it('never starts a write scope or the cost scope checked', () => {
    const source = view([
      { scope: 'measurements:write', write: true },
      { scope: COSTS_SCOPE, write: false },
    ]);
    const ws = workspace([], ['measurements:write', COSTS_SCOPE]);
    expect([...defaultScopes(source, ws)]).toEqual([]);
  });

  it('does not start a scope checked when it is not allowed', () => {
    const ws = workspace([], ['recipes:read']);
    expect([...defaultScopes(request, ws)]).toEqual(['recipes:read']);
  });

  it('does not include a scope that the workspace already granted', () => {
    const ws = workspace(['recipes:read'], ['recipes:read', 'stock:read']);
    const checked = [...defaultScopes(request, ws)];
    expect(checked).toEqual(['stock:read']);
  });
});

describe('scopesToSend', () => {
  const request = view([
    { scope: 'recipes:read', write: false },
    { scope: 'measurements:write', write: true },
    { scope: 'stock:read', write: false },
  ]);

  it('sends only the new and checked scopes that are allowed', () => {
    const ws = workspace(['recipes:read'], ['recipes:read', 'measurements:write']);
    const checked = new Set(['recipes:read', 'measurements:write', 'stock:read']);
    const sent = scopesToSend(request, ws, checked);
    expect(sent).toEqual(['measurements:write']);
  });

  it('never sends a scope that the workspace does not allow', () => {
    const ws = workspace([], ['recipes:read']);
    const checked = new Set(['recipes:read', 'stock:read']);
    const sent = scopesToSend(request, ws, checked);
    expect(sent).toEqual(['recipes:read']);
  });

  it('sends the allowed requested scopes again when nothing is new', () => {
    const granted = ['recipes:read', 'measurements:write', 'stock:read'];
    const allowed = ['recipes:read', 'measurements:write'];
    const ws = workspace(granted, allowed);
    const sent = scopesToSend(request, ws, new Set<string>());
    expect(sent).toEqual(['recipes:read', 'measurements:write']);
  });
});
