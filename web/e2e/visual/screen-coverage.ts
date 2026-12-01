export type ScreenCoverageStatus = 'reported' | 'missing' | 'not-applicable';
export type ScreenMode = 'home' | 'business';

export interface ScreenCoverageEntry {
  screenKey: `E${string}`;
  conceptPanel: string;
  applicableModes: ScreenMode[];
  status: ScreenCoverageStatus;
  evidence: string | null;
}

const missing = (screenKey: `E${string}`, conceptPanel: string, modes: ScreenMode[]) => ({
  screenKey,
  conceptPanel,
  applicableModes: modes,
  status: 'missing' as const,
  evidence: null,
});

export const SCREEN_COVERAGE: ScreenCoverageEntry[] = [
  missing('E01', 'pane-wiz', ['home']),
  missing('E02', 'pane-ed', ['home']),
  missing('E03', 'pane-tl', ['home']),
  missing('E04', 'pane-bd', ['home']),
  missing('E05', 'pane-pp', ['home']),
  missing('E06', 'pane-fe', ['home']),
  missing('E07', 'pane-inv', ['home']),
  missing('E08', 'pane-st', ['home']),
  missing('E09', 'pane-pr', ['business']),
  missing('E10', 'pane-ob', ['home']),
  {
    screenKey: 'E11',
    conceptPanel: 'pane-rl',
    applicableModes: ['home', 'business'],
    status: 'reported',
    evidence:
      'GET /v1/workspaces/{workspace_id}/batches; ready, empty, loading, error, permission, module-off, and read-only states.',
  },
  missing('E12', 'pane-wa', ['home']),
  missing('E13', 'pane-mm', ['home']),
  missing('E14', 'pane-im', ['home']),
  {
    screenKey: 'E15',
    conceptPanel: 'pane-bs',
    applicableModes: ['home', 'business'],
    status: 'reported',
    evidence:
      'GET /v1/workspaces/{workspace_id}/batches/{id}/summary; ready, loading, error, permission, and read-only states.',
  },
  missing('E16', 'pane-tools', ['home']),
  missing('E17', 'pane-ing', ['home']),
  missing('E18', 'pane-cmp', ['home']),
  missing('E19', 'pane-td', ['business']),
  missing('E20', 'pane-ap', ['business']),
  missing('E21', 'pane-qa', ['business']),
  missing('E22', 'pane-cip', ['business']),
  missing('E23', 'pane-kg', ['business']),
  missing('E24', 'pane-sh', ['business']),
  missing('E25', 'pane-ym', ['business']),
  missing('E26', 'pane-rp', ['business']),
  missing('E27', 'pane-fp', ['home']),
  missing('E28', 'pane-ru', ['home']),
  missing('E29', 'pane-eqw', ['home']),
  missing('E30', 'pane-dv', ['home']),
  missing('E31', 'pane-rcv', ['home']),
  missing('E32', 'pane-cal', ['home']),
  missing('E33', 'pane-mead', ['home']),
  missing('E34', 'pane-es', ['home']),
  missing('E35', 'pane-sub', ['home']),
  missing('E36', 'pane-se', ['home']),
  {
    screenKey: 'E37',
    conceptPanel: 'pane-wt',
    applicableModes: [],
    status: 'not-applicable',
    evidence: 'Apple Watch is not a web platform.',
  },
  missing('E38', 'pane-sg', ['home']),
  missing('E39', 'pane-mv', ['business']),
  missing('E40', 'pane-us', ['business']),
  missing('E41', 'pane-us', ['business']),
  missing('E42', 'pane-au', ['business']),
  missing('E43', 'pane-dvx', ['business']),
  missing('E44', 'pane-lb', ['business']),
  missing('E45', 'pane-tt', ['business']),
  missing('E46', 'pane-pb', ['home']),
  missing('E47', 'pane-sc', ['home']),
  missing('E48', 'pane-ac', ['home']),
  missing('E49', 'pane-tk', ['business']),
  missing('E50', 'pane-lt', ['business']),
  missing('E51', 'pane-hw', ['home']),
  missing('E52', 'pane-ci', ['home']),
  missing('E53', 'pane-wr', ['home']),
  missing('E54', 'pane-cl', ['home']),
  missing('E55', 'pane-op', ['business']),
  missing('E56', 'pane-dz', ['business']),
  missing('E57', 'pane-nt', ['home', 'business']),
  missing('E58', 'pane-md', ['home']),
  missing('E59', 'pane-kp', ['home', 'business']),
  missing('E60', 'pane-gz', ['home']),
  missing('E61', 'pane-bk', ['home']),
  missing('E62', 'pane-gi', ['home']),
  missing('E63', 'pane-yd', ['home']),
  missing('E64', 'pane-dk', ['business']),
];
