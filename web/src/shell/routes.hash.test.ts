import { describe, expect, it } from 'vitest';
import { readHashRoute } from './routes';

describe('readHashRoute edge cases', () => {
  it.each(['', '#'])('returns home for an empty route (%j)', (hash) => {
    expect(readHashRoute(hash)).toBe('/');
  });

  it('accepts a supported route without the hash prefix', () => {
    expect(readHashRoute('/recipes')).toBe('/recipes');
  });

  it.each(['#/recipes/', '#/recipes?x=1'])(
    'returns home for a route with an unsupported suffix (%s)',
    (hash) => {
      expect(readHashRoute(hash)).toBe('/');
    },
  );
});
