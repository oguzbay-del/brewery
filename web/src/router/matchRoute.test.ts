import { describe, expect, it } from 'vitest';

import { matchRoute, parseLocation } from './matchRoute';

describe('matchRoute', () => {
  it('matches the root path', () => {
    expect(matchRoute(['/'], '/')).toEqual({ pattern: '/', params: {} });
  });

  it('matches a single parameter', () => {
    const match = matchRoute(['/recipes/:id'], '/recipes/42');

    expect(match).toEqual({ pattern: '/recipes/:id', params: { id: '42' } });
    expect(match?.params.id).toBe('42');
  });

  it('matches two parameters', () => {
    const match = matchRoute(['/batches/:id/steps/:step'], '/batches/b-7/steps/3');

    expect(match).toEqual({
      pattern: '/batches/:id/steps/:step',
      params: { id: 'b-7', step: '3' },
    });
    expect(match?.params.id).toBe('b-7');
    expect(match?.params.step).toBe('3');
  });

  it('returns the first matching pattern', () => {
    const match = matchRoute(['/recipes/new', '/recipes/:id'], '/recipes/new');

    expect(match).toEqual({ pattern: '/recipes/new', params: {} });
  });

  it('ignores a trailing slash and a query string', () => {
    const location = parseLocation('/recipes/42/?tab=a');

    expect(location.path).toBe('/recipes/42');
    expect(matchRoute(['/recipes/:id'], location.path)).toEqual({
      pattern: '/recipes/:id',
      params: { id: '42' },
    });
  });

  it('decodes a parameter segment', () => {
    const location = parseLocation('/recipes/a%20b');

    expect(location.path).toBe('/recipes/a%20b');
    expect(matchRoute(['/recipes/:id'], location.path)?.params.id).toBe('a b');
  });

  it('does not throw on an invalid encoding', () => {
    expect(() => parseLocation('/recipes/%E0%A4%A')).not.toThrow();
    expect(parseLocation('/recipes/%E0%A4%A').path).toBe('/recipes/%E0%A4%A');
    expect(matchRoute(['/recipes/:id'], parseLocation('/recipes/%E0%A4%A').path)?.params.id).toBe(
      '%E0%A4%A',
    );
  });

  it('matches a parameter that has an encoded slash', () => {
    const location = parseLocation('/recipes/a%2Fb');
    const match = matchRoute(['/recipes/:id'], location.path);

    expect(location.path).toBe('/recipes/a%2Fb');
    expect(match).toEqual({ pattern: '/recipes/:id', params: { id: 'a/b' } });
    expect(match?.params.id).toBe('a/b');
  });

  it('returns null when nothing matches', () => {
    expect(matchRoute(['/batches/:id'], '/recipes/42')).toBeNull();
    expect(matchRoute([], '/recipes/42')).toBeNull();
  });

  it('returns null when the path has too few segments', () => {
    expect(matchRoute(['/recipes/:id'], '/recipes')).toBeNull();
  });

  it('returns null when the path has too many segments', () => {
    expect(matchRoute(['/recipes/:id'], '/recipes/42/steps/3')).toBeNull();
  });

  it('returns null when a parameter segment is empty', () => {
    expect(matchRoute(['/recipes/:id'], '/recipes/')).toBeNull();
    expect(matchRoute(['/batches/:id/steps/:step'], '/batches//steps/3')).toBeNull();
  });
});

describe('parseLocation', () => {
  it('splits the path and the query', () => {
    const location = parseLocation('/recipes/12?tab=a#x');

    expect(location.path).toBe('/recipes/12');
    expect(location.query).toBeInstanceOf(URLSearchParams);
    expect(location.query.get('tab')).toBe('a');
  });

  it('keeps the path encoded', () => {
    expect(parseLocation('/recipes/a%20b').path).toBe('/recipes/a%20b');
  });

  it('ignores the hash', () => {
    const location = parseLocation('/batches/7#steps');

    expect(location.path).not.toContain('steps');
    expect(location.query.has('steps')).toBe(false);
    expect(location.query.toString()).not.toContain('steps');
  });

  it('keeps the root path as a single slash', () => {
    expect(parseLocation('/').path).toBe('/');
    expect(parseLocation('').path).toBe('/');
    expect(parseLocation('/?tab=a').path).toBe('/');
  });

  it('returns an empty query when there is none', () => {
    const location = parseLocation('/recipes');

    expect(location.path).toBe('/recipes');
    expect(location.query.toString()).toBe('');
  });
});
