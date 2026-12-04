export type ScreenCoverageStatus = 'reported' | 'gap' | 'not-applicable';
export type ScreenMode = 'home' | 'business';
export type ScreenPlatform = 'web';
/**
 * `connected`: the screen calls an existing API endpoint.
 * `unmapped`: the API dependency is not mapped or not connected yet.
 * `not-applicable`: the screen has no web API dependency.
 */
export type ApiStatus = 'connected' | 'unmapped' | 'not-applicable';

export interface ScreenCoverageEntry {
  screenKey: `E${string}`;
  conceptPanel: string;
  applicableModes: ScreenMode[];
  platform: ScreenPlatform;
  apiStatus: ApiStatus;
  status: ScreenCoverageStatus;
  evidence: string | null;
  evidenceLink: string | null;
}

const EVIDENCE_MATRIX = 'belgeler/URUN-EKRAN-MATRISI.md';

const API_STATUS: Record<string, ApiStatus> = {
  E01: 'unmapped',
  E02: 'unmapped',
  E03: 'unmapped',
  E04: 'unmapped',
  E05: 'unmapped',
  E06: 'unmapped',
  E07: 'unmapped',
  E08: 'unmapped',
  E09: 'unmapped',
  E10: 'unmapped',
  E11: 'connected',
  E12: 'unmapped',
  E13: 'unmapped',
  E14: 'unmapped',
  E15: 'connected',
  E16: 'unmapped',
  E17: 'unmapped',
  E18: 'unmapped',
  E19: 'unmapped',
  E20: 'unmapped',
  E21: 'unmapped',
  E22: 'unmapped',
  E23: 'unmapped',
  E24: 'unmapped',
  E25: 'unmapped',
  E26: 'unmapped',
  E27: 'unmapped',
  E28: 'unmapped',
  E29: 'unmapped',
  E30: 'unmapped',
  E31: 'unmapped',
  E32: 'unmapped',
  E33: 'unmapped',
  E34: 'unmapped',
  E35: 'unmapped',
  E36: 'unmapped',
  E37: 'not-applicable',
  E38: 'unmapped',
  E39: 'unmapped',
  E40: 'unmapped',
  E41: 'unmapped',
  E42: 'unmapped',
  E43: 'unmapped',
  E44: 'unmapped',
  E45: 'unmapped',
  E46: 'unmapped',
  E47: 'unmapped',
  E48: 'unmapped',
  E49: 'unmapped',
  E50: 'unmapped',
  E51: 'unmapped',
  E52: 'unmapped',
  E53: 'unmapped',
  E54: 'unmapped',
  E55: 'unmapped',
  E56: 'unmapped',
  E57: 'unmapped',
  E58: 'unmapped',
  E59: 'unmapped',
  E60: 'unmapped',
  E61: 'unmapped',
  E62: 'unmapped',
  E63: 'unmapped',
  E64: 'unmapped',
};

function apiStatusFor(screenKey: string): ApiStatus {
  const value = API_STATUS[screenKey];
  if (value === undefined) {
    throw new Error(`Missing API status for screen ${screenKey}.`);
  }
  return value;
}

const gap = (screenKey: `E${string}`, conceptPanel: string, modes: ScreenMode[]) => ({
  screenKey,
  conceptPanel,
  applicableModes: modes,
  platform: 'web' as const,
  apiStatus: apiStatusFor(screenKey),
  status: 'gap' as const,
  evidence: null,
  evidenceLink: null,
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
  gap('E01', 'pane-wiz', bothModes),
  gap('E02', 'pane-ed', bothModes),
  gap('E03', 'pane-tl', bothModes),
  gap('E04', 'pane-bd', bothModes),
  gap('E05', 'pane-pp', bothModes),
  gap('E06', 'pane-fe', bothModes),
  gap('E07', 'pane-inv', bothModes),
  gap('E08', 'pane-st', bothModes),
  gap('E09', 'pane-pr', businessOnly),
  gap('E10', 'pane-ob', bothModes),
  {
    screenKey: 'E11',
    conceptPanel: 'pane-rl',
    applicableModes: ['home', 'business'],
    platform: 'web',
    apiStatus: apiStatusFor('E11'),
    status: 'reported',
    evidence:
      'GET /v1/workspaces/{workspace_id}/batches; ready, empty, loading, error, permission, module-off, and read-only states.',
    evidenceLink: EVIDENCE_MATRIX,
  },
  gap('E12', 'pane-wa', bothModes),
  gap('E13', 'pane-mm', bothModes),
  gap('E14', 'pane-im', bothModes),
  {
    screenKey: 'E15',
    conceptPanel: 'pane-bs',
    applicableModes: ['home', 'business'],
    platform: 'web',
    apiStatus: apiStatusFor('E15'),
    status: 'reported',
    evidence:
      'GET /v1/workspaces/{workspace_id}/batches/{id}/summary; ready, loading, error, permission, and read-only states.',
    evidenceLink: EVIDENCE_MATRIX,
  },
  gap('E16', 'pane-tools', bothModes),
  gap('E17', 'pane-ing', bothModes),
  gap('E18', 'pane-cmp', bothModes),
  gap('E19', 'pane-td', businessOnly),
  gap('E20', 'pane-ap', businessOnly),
  gap('E21', 'pane-qa', businessOnly),
  gap('E22', 'pane-cip', businessOnly),
  gap('E23', 'pane-kg', businessOnly),
  gap('E24', 'pane-sh', businessOnly),
  gap('E25', 'pane-ym', bothModes),
  gap('E26', 'pane-rp', businessOnly),
  gap('E27', 'pane-fp', bothModes),
  gap('E28', 'pane-ru', bothModes),
  gap('E29', 'pane-eqw', bothModes),
  gap('E30', 'pane-dv', bothModes),
  gap('E31', 'pane-rcv', bothModes),
  gap('E32', 'pane-cal', bothModes),
  gap('E33', 'pane-mead', bothModes),
  gap('E34', 'pane-es', bothModes),
  gap('E35', 'pane-sub', bothModes),
  gap('E36', 'pane-se', bothModes),
  {
    screenKey: 'E37',
    conceptPanel: 'pane-wt',
    applicableModes: [],
    platform: 'web',
    apiStatus: apiStatusFor('E37'),
    status: 'not-applicable',
    evidence: 'Apple Watch is not a web platform.',
    evidenceLink: EVIDENCE_MATRIX,
  },
  gap('E38', 'pane-sg', bothModes),
  gap('E39', 'pane-mv', businessOnly),
  gap('E40', 'pane-us', businessOnly),
  gap('E41', 'pane-us', bothModes),
  gap('E42', 'pane-au', businessOnly),
  gap('E43', 'pane-dvx', businessOnly),
  gap('E44', 'pane-lb', businessOnly),
  gap('E45', 'pane-tt', businessOnly),
  gap('E46', 'pane-pb', bothModes),
  gap('E47', 'pane-sc', bothModes),
  gap('E48', 'pane-ac', bothModes),
  gap('E49', 'pane-tk', businessOnly),
  gap('E50', 'pane-lt', businessOnly),
  gap('E51', 'pane-hw', bothModes),
  gap('E52', 'pane-ci', bothModes),
  gap('E53', 'pane-wr', bothModes),
  gap('E54', 'pane-cl', bothModes),
  gap('E55', 'pane-op', businessOnly),
  gap('E56', 'pane-dz', businessOnly),
  gap('E57', 'pane-nt', bothModes),
  gap('E58', 'pane-md', bothModes),
  gap('E59', 'pane-kp', bothModes),
  gap('E60', 'pane-gz', bothModes),
  gap('E61', 'pane-bk', bothModes),
  gap('E62', 'pane-gi', bothModes),
  gap('E63', 'pane-yd', bothModes),
  gap('E64', 'pane-dk', bothModes),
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
