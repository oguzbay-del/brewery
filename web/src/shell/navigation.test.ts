import { describe, expect, it } from 'vitest';
import { ROUTE_MODULES, ROUTES, SCREEN_ROUTES } from './navigation';

describe('navigation', () => {
  it('ROUTE_MODULES has exactly the keys of ROUTES', () => {
    expect(Object.keys(ROUTE_MODULES).sort()).toEqual([...ROUTES].sort());
  });

  it('ROUTE_MODULES has a value for each route in ROUTES', () => {
    for (const route of ROUTES) {
      expect(ROUTE_MODULES).toHaveProperty(route);
    }
  });

  it('Home and Settings need no module', () => {
    expect(ROUTE_MODULES['/']).toBeNull();
    expect(ROUTE_MODULES['/settings']).toBeNull();
  });

  it('each module id is a non-empty string', () => {
    for (const moduleId of Object.values(ROUTE_MODULES)) {
      if (moduleId !== null) {
        expect(typeof moduleId).toBe('string');
        expect(moduleId.length).toBeGreaterThan(0);
      }
    }
  });

  it('binds the equipment screen to its fixed path and module', () => {
    const equipment = SCREEN_ROUTES.find((route) => route.key === 'E29');
    expect(equipment).toEqual({ key: 'E29', pattern: '/settings/equipment', moduleId: 'core' });
  });

  it('binds the security screen to its fixed path and no module', () => {
    const security = SCREEN_ROUTES.find((route) => route.key === 'E62');
    expect(security).toEqual({ key: 'E62', pattern: '/settings/security', moduleId: null });
  });
});
