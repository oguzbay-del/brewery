import { describe, expect, it } from 'vitest';
import { matchWp01Route } from './routes';

describe('matchWp01Route', () => {
  it.each([
    ['#/recipes/v-1/boil', 'boil', 'v-1'],
    ['#/recipes/v-1/calculation', 'calculation', 'v-1'],
    ['#/recipes/mash', 'mash', undefined],
    ['#/batches/b-1/paper', 'paper-transfer', 'b-1'],
    ['#/batches/b-1/deviations', 'batch-deviations', 'b-1'],
    ['#/lots/lot%201/traceability?name=Lot%201', 'lot-traceability', 'lot 1'],
  ])('matches a protected WP-01 deep link %s', (hash, route, id) => {
    const match = matchWp01Route(hash);
    expect(match?.route).toBe(route);
    if (id) expect(Object.values(match?.params ?? {})).toContain(id);
  });

  it('matches the shared access route', () => {
    expect(matchWp01Route('#/access/invitations')?.route).toBe('invitations');
    expect(matchWp01Route('#/access/invitations')?.moduleId).toBe('team');
  });

  it('does not capture unknown or malformed routes', () => {
    expect(matchWp01Route('#/recipes/%E0%A4%A/boil')).toBeNull();
    expect(matchWp01Route('#/support')).toBeNull();
    expect(matchWp01Route('#/sign-in')).toBeNull();
    expect(matchWp01Route('#/invite?token=secret')).toBeNull();
  });
});
