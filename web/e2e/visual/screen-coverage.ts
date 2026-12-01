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

const bothModes: ScreenMode[] = ['home', 'business'];
const businessOnly: ScreenMode[] = ['business'];

/**
 * Mode applicability follows `plan/demleme-plani.md` > Mod ayrımı.
 * An Ev feature that is "Sade" or "Kapalı (açılabilir)" remains applicable to
 * Home; most Home MVP screens are also available in Business. Production,
 * quality, team-governance and field-only screens remain Business-only.
 */
export const SCREEN_COVERAGE: ScreenCoverageEntry[] = [
  missing('E01', 'pane-wiz', bothModes),
  missing('E02', 'pane-ed', bothModes),
  missing('E03', 'pane-tl', bothModes),
  missing('E04', 'pane-bd', bothModes),
  missing('E05', 'pane-pp', bothModes),
  missing('E06', 'pane-fe', bothModes),
  missing('E07', 'pane-inv', bothModes),
  missing('E08', 'pane-st', bothModes),
  missing('E09', 'pane-pr', businessOnly),
  missing('E10', 'pane-ob', bothModes),
  {
    screenKey: 'E11',
    conceptPanel: 'pane-rl',
    applicableModes: ['home', 'business'],
    status: 'reported',
    evidence:
      'GET /v1/workspaces/{workspace_id}/batches; ready, empty, loading, error, permission, module-off, and read-only states.',
  },
  missing('E12', 'pane-wa', bothModes),
  missing('E13', 'pane-mm', bothModes),
  missing('E14', 'pane-im', bothModes),
  {
    screenKey: 'E15',
    conceptPanel: 'pane-bs',
    applicableModes: ['home', 'business'],
    status: 'reported',
    evidence:
      'GET /v1/workspaces/{workspace_id}/batches/{id}/summary; ready, loading, error, permission, and read-only states.',
  },
  missing('E16', 'pane-tools', bothModes),
  missing('E17', 'pane-ing', bothModes),
  missing('E18', 'pane-cmp', bothModes),
  missing('E19', 'pane-td', businessOnly),
  missing('E20', 'pane-ap', businessOnly),
  missing('E21', 'pane-qa', businessOnly),
  missing('E22', 'pane-cip', businessOnly),
  missing('E23', 'pane-kg', businessOnly),
  missing('E24', 'pane-sh', businessOnly),
  missing('E25', 'pane-ym', bothModes),
  missing('E26', 'pane-rp', businessOnly),
  missing('E27', 'pane-fp', bothModes),
  missing('E28', 'pane-ru', bothModes),
  missing('E29', 'pane-eqw', bothModes),
  missing('E30', 'pane-dv', bothModes),
  missing('E31', 'pane-rcv', bothModes),
  missing('E32', 'pane-cal', bothModes),
  missing('E33', 'pane-mead', bothModes),
  missing('E34', 'pane-es', bothModes),
  missing('E35', 'pane-sub', bothModes),
  missing('E36', 'pane-se', bothModes),
  {
    screenKey: 'E37',
    conceptPanel: 'pane-wt',
    applicableModes: [],
    status: 'not-applicable',
    evidence: 'Apple Watch is not a web platform.',
  },
  missing('E38', 'pane-sg', bothModes),
  missing('E39', 'pane-mv', businessOnly),
  missing('E40', 'pane-us', businessOnly),
  missing('E41', 'pane-us', bothModes),
  missing('E42', 'pane-au', businessOnly),
  missing('E43', 'pane-dvx', businessOnly),
  missing('E44', 'pane-lb', businessOnly),
  missing('E45', 'pane-tt', businessOnly),
  missing('E46', 'pane-pb', bothModes),
  missing('E47', 'pane-sc', bothModes),
  missing('E48', 'pane-ac', bothModes),
  missing('E49', 'pane-tk', businessOnly),
  missing('E50', 'pane-lt', businessOnly),
  missing('E51', 'pane-hw', bothModes),
  missing('E52', 'pane-ci', bothModes),
  missing('E53', 'pane-wr', bothModes),
  missing('E54', 'pane-cl', bothModes),
  missing('E55', 'pane-op', businessOnly),
  missing('E56', 'pane-dz', businessOnly),
  missing('E57', 'pane-nt', bothModes),
  missing('E58', 'pane-md', bothModes),
  missing('E59', 'pane-kp', bothModes),
  missing('E60', 'pane-gz', bothModes),
  missing('E61', 'pane-bk', bothModes),
  missing('E62', 'pane-gi', bothModes),
  missing('E63', 'pane-yd', bothModes),
  missing('E64', 'pane-dk', bothModes),
];

export const BUSINESS_ONLY_SCREENS = SCREEN_COVERAGE.filter(
  ({ applicableModes }) => applicableModes.length === 1 && applicableModes[0] === 'business',
).map(({ screenKey }) => screenKey);

export const BOTH_MODE_SCREENS = SCREEN_COVERAGE.filter(
  ({ applicableModes }) =>
    applicableModes.length === 2 &&
    applicableModes[0] === 'home' &&
    applicableModes[1] === 'business',
).map(({ screenKey }) => screenKey);
