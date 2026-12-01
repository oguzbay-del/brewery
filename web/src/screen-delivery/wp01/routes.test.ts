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

  it('matches the shared settings and access routes', () => {
    expect(matchWp01Route('#/access/invitations')?.route).toBe('invitations');
    expect(matchWp01Route('#/ingredients/custom')?.route).toBe('custom-ingredient');
    expect(matchWp01Route('#/equipment/calibration')?.moduleId).toBe('core');
    expect(matchWp01Route('#/access/invitations')?.moduleId).toBe('team');
    expect(matchWp01Route('#/settings/notifications')?.route).toBe('notification-routing');
    expect(matchWp01Route('#/settings/package-types')?.moduleId).toBe('production');
  });

  it('does not capture unknown or malformed routes', () => {
    expect(matchWp01Route('#/recipes/%E0%A4%A/boil')).toBeNull();
    expect(matchWp01Route('#/support')).toBeNull();
    expect(matchWp01Route('#/sign-in')).toBeNull();
    expect(matchWp01Route('#/invite?token=secret')).toBeNull();
  });
});
