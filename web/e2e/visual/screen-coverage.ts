export type ScreenCoverageStatus = 'reported' | 'missing' | 'not-applicable';
export type ScreenMode = 'home' | 'business';

export interface ScreenCoverageEntry {
  screenKey: `E${string}`;
  conceptPanel: string;
  applicableModes: ScreenMode[];
  status: ScreenCoverageStatus;
  evidence: string | null;
}

const missing = (
  screenKey: `E${string}`,
  conceptPanel: string,
  modes: ScreenMode[],
  reason: string,
): ScreenCoverageEntry => ({
  screenKey,
  conceptPanel,
  applicableModes: modes,
  status: 'missing',
  evidence: reason,
});

// `screen-report.spec.ts`, TR and EN. Ready state in Chromium: 400, 768 and 1280 px, light and
// dark. Empty and error states (Chromium) and ready state (WebKit): 400 px light and 1280 px dark.
// This matrix is smaller than the E11/E15 matrix, to keep the added run time below 10 minutes.
const reported = (
  screenKey: `E${string}`,
  conceptPanel: string,
  modes: ScreenMode[],
  states: string,
): ScreenCoverageEntry => ({
  screenKey,
  conceptPanel,
  applicableModes: modes,
  status: 'reported',
  evidence: `${states}; ready 400, 768, 1280 px light and dark; other states 400 light, 1280 dark; TR, EN.`,
});

export const SCREEN_COVERAGE: ScreenCoverageEntry[] = [
  reported('E01', 'pane-wiz', ['home'], '#/recipes/new; ready, error'),
  reported('E02', 'pane-ed', ['home'], '#/recipes/:recipeId; ready, error'),
  reported('E03', 'pane-tl', ['home'], '#/recipes/:versionId/boil; ready, empty, error'),
  reported('E04', 'pane-bd', ['home'], '#/batches; ready, empty, error'),
  reported(
    'E05',
    'pane-pp',
    ['home'],
    '#/batches/:batchId/paper, #/batches/:batchId/brew-sheet; ready, empty, error',
  ),
  reported('E06', 'pane-fe', ['home'], '#/batches/:batchId/fermentation; ready, empty, error'),
  reported('E07', 'pane-inv', ['home'], '#/stock/inventory; ready, empty, error'),
  reported('E08', 'pane-st', ['home'], '#/settings/connected-apps; ready, empty, error'),
  reported('E09', 'pane-pr', ['business'], '#/production; ready, empty, error'),
  reported('E10', 'pane-ob', ['home'], '#/, #/tools; ready, error'),
  {
    screenKey: 'E11',
    conceptPanel: 'pane-rl',
    applicableModes: ['home', 'business'],
    status: 'reported',
    evidence:
      'GET /v1/workspaces/{workspace_id}/batches; ready, empty, loading, error, permission, module-off, and read-only states.',
  },
  reported('E12', 'pane-wa', ['home'], '#/recipes/:versionId/water; ready, empty, error'),
  reported('E13', 'pane-mm', ['home'], '#/recipes/mash; ready, empty, error'),
  reported('E14', 'pane-im', ['home'], '#/import; ready'),
  {
    screenKey: 'E15',
    conceptPanel: 'pane-bs',
    applicableModes: ['home', 'business'],
    status: 'reported',
    evidence:
      'GET /v1/workspaces/{workspace_id}/batches/{id}/summary; ready, loading, error, permission, and read-only states.',
  },
  reported('E16', 'pane-tools', ['home'], '#/tools; ready'),
  reported('E17', 'pane-ing', ['home'], '#/stock/inventory; ready, error'),
  reported('E18', 'pane-cmp', ['home'], '#/recipes/compare; ready, error'),
  reported('E19', 'pane-td', ['business'], '#/today; ready, empty, error'),
  reported('E20', 'pane-ap', ['business'], '#/approvals; ready, empty, error'),
  reported('E21', 'pane-qa', ['business'], '#/batches/:batchId/quality; ready, empty, error'),
  reported('E22', 'pane-cip', ['business'], '#/production/cip; ready, empty, error'),
  reported('E23', 'pane-kg', ['business'], '#/containers; ready, empty, error'),
  missing(
    'E24',
    'pane-sh',
    ['business'],
    'No web route: the field scan screen is an iPhone screen and the matrix does not define a web scope.',
  ),
  reported('E25', 'pane-ym', ['business'], '#/yeast; ready, empty, error'),
  reported('E26', 'pane-rp', ['business'], '#/reports; ready, empty, error'),
  reported('E27', 'pane-fp', ['home'], '#/fermentation-profiles; ready'),
  reported('E28', 'pane-ru', ['home'], '#/settings/alert-rules; ready, empty, error'),
  reported('E29', 'pane-eqw', ['home'], '#/settings/equipment; ready, empty, error'),
  reported('E30', 'pane-dv', ['home'], '#/settings/devices; ready, empty, error'),
  reported('E31', 'pane-rcv', ['home'], '#/stock/receiving; ready, empty, error'),
  reported('E32', 'pane-cal', ['home'], '#/calendar; ready, empty, error'),
  reported('E33', 'pane-mead', ['home'], '#/recipes/new/alternative; ready'),
  reported('E34', 'pane-es', ['home'], '#/calendar; ready'),
  reported('E35', 'pane-sub', ['home'], '#/settings/subscription; ready, error'),
  reported('E36', 'pane-se', ['home'], '#/search; ready, empty, error'),
  {
    screenKey: 'E37',
    conceptPanel: 'pane-wt',
    applicableModes: [],
    status: 'not-applicable',
    evidence: 'Apple Watch is not a web platform.',
  },
  reported('E38', 'pane-sg', ['home'], '#/style-guides/compare; ready, empty, error'),
  reported('E39', 'pane-mv', ['business'], '#/vessels/moves; ready, empty, error'),
  missing(
    'E40',
    'pane-us',
    ['business'],
    'No web route: `SharedDeviceSwitch` is not bound to a route (#1529).',
  ),
  reported(
    'E41',
    'pane-us',
    ['home', 'business'],
    '#/settings/invite (business), #/settings/shares (home); ready, empty, error',
  ),
  reported('E42', 'pane-au', ['business'], '#/settings/audit; ready, empty, error'),
  reported('E43', 'pane-dvx', ['business'], '#/batches/:batchId/deviations; ready, empty, error'),
  reported(
    'E44',
    'pane-lb',
    ['business'],
    '#/containers/:containerId/label, #/labels; ready, empty, error',
  ),
  reported('E45', 'pane-tt', ['business'], '#/production/tank-tour; ready, empty, error'),
  reported('E46', 'pane-pb', ['home'], '#/recipes/:recipeId/start-batch; ready, error'),
  reported('E47', 'pane-sc', ['home'], '#/recipes/:versionId/scale; ready, error'),
  reported('E48', 'pane-ac', ['home'], '#/settings/account-deletion; ready, error'),
  reported('E49', 'pane-tk', ['business'], '#/vessels/:vesselId; ready, empty, error'),
  reported('E50', 'pane-lt', ['business'], '#/stock/trace; ready, empty, error'),
  reported('E51', 'pane-hw', ['home'], '#/recipes/:versionId/explanation; ready, error'),
  reported('E52', 'pane-ci', ['home'], '#/ingredients/new; ready, empty, error'),
  reported('E53', 'pane-wr', ['home'], '#/water-reports; ready'),
  reported('E54', 'pane-cl', ['home'], '#/calibration; ready, empty, error'),
  reported('E55', 'pane-op', ['business'], '#/operator; ready, empty, error'),
  reported('E56', 'pane-dz', ['business'], '#/today/layout; ready, empty, error'),
  reported('E57', 'pane-nt', ['home', 'business'], '#/settings/notifications; ready, empty, error'),
  reported('E58', 'pane-md', ['home'], '#/settings/mode, #/settings; ready, error'),
  reported('E59', 'pane-kp', ['home', 'business'], '#/settings/package-types; ready, empty, error'),
  missing(
    'E60',
    'pane-gz',
    ['home'],
    'No web route: navigation patterns (back, sheets, resume) have no screen of their own. `brew-return-uiq.spec.ts` tests the "back to brew day" strip.',
  ),
  reported('E61', 'pane-bk', ['home'], '#/notifications; ready, empty, error'),
  reported('E62', 'pane-gi', ['home'], '#/settings/security, #/signin; ready, empty, error'),
  reported('E63', 'pane-yd', ['home'], '#/help; ready, empty, error'),
  reported('E64', 'pane-dk', ['business'], '#/invite/invite-token; ready, error'),
];
