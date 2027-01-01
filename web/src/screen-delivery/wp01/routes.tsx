import { lazy } from 'react';
import {
  batchDeviationsLabels,
  boilProgramLabels,
  howCalculatedLabels,
  invitationLabels,
  lotTraceabilityLabels,
  mashScreenLabels,
  paperTransferLabels,
} from '../../i18n/productScreenLabels';
import { useLocale } from '../../i18n/locale';
import { useTranslate } from '../../i18n/useText';
import { useModuleAccess } from '../../modules/ModulesProvider';
import { useWorkspace } from '../../workspace/useWorkspace';
import { WorkspaceStatus } from '../../workspace/WorkspaceGate';

// Each screen is a separate chunk; the browser loads it when the route opens.
const InvitationScreen = lazy(() =>
  import('../../access').then((m) => ({ default: m.InvitationScreen })),
);
const PaperTransfer = lazy(() =>
  import('../../batches/paper/PaperTransfer').then((m) => ({ default: m.PaperTransfer })),
);
const LotTraceability = lazy(() => import('../../production/traceability/LotTraceability'));
const BrewSheet = lazy(() => import('../../batches/paper/BrewSheet'));
const BatchDeviations = lazy(() => import('../../quality/deviations/BatchDeviations'));
const E43Route = lazy(() => import('../../screens/e43').then((m) => ({ default: m.E43Route })));
const BoilProgram = lazy(() =>
  import('../../recipes/boil/BoilProgram').then((m) => ({ default: m.BoilProgram })),
);
const HowCalculated = lazy(() => import('../../recipes/explanation/HowCalculated'));
const MashScreen = lazy(() =>
  import('../../recipes/mash/MashScreen').then((m) => ({ default: m.MashScreen })),
);

export type Wp01Route =
  | 'boil'
  | 'calculation'
  | 'mash'
  | 'paper-transfer'
  | 'brew-sheet'
  | 'batch-deviations'
  | 'lot-traceability'
  | 'invitations';

export interface Wp01RouteMatch {
  route: Wp01Route;
  params: Record<string, string>;
  moduleId: 'core' | 'production' | 'team';
}

const routePatterns: readonly {
  route: Wp01Route;
  pattern: string;
  moduleId: Wp01RouteMatch['moduleId'];
}[] = [
  { route: 'boil', pattern: '/recipes/:versionId/boil', moduleId: 'core' },
  { route: 'calculation', pattern: '/recipes/:versionId/calculation', moduleId: 'core' },
  { route: 'mash', pattern: '/recipes/mash', moduleId: 'core' },
  { route: 'paper-transfer', pattern: '/batches/:batchId/paper', moduleId: 'core' },
  { route: 'brew-sheet', pattern: '/batches/:batchId/brew-sheet', moduleId: 'core' },
  {
    route: 'batch-deviations',
    pattern: '/batches/:batchId/deviations',
    moduleId: 'core',
  },
  { route: 'lot-traceability', pattern: '/lots/:lotId/traceability', moduleId: 'production' },
  { route: 'invitations', pattern: '/access/invitations', moduleId: 'team' },
];

function matchPath(pattern: string, path: string): Record<string, string> | null {
  const patternParts = pattern.split('/').slice(1);
  const pathParts = path.split('/').slice(1);
  if (patternParts.length !== pathParts.length) return null;

  const params: Record<string, string> = {};
  for (let index = 0; index < patternParts.length; index += 1) {
    const expected = patternParts[index];
    const actual = pathParts[index];
    if (!expected || !actual) return null;
    if (expected.startsWith(':')) {
      try {
        params[expected.slice(1)] = decodeURIComponent(actual);
      } catch {
        return null;
      }
    } else if (expected !== actual) {
      return null;
    }
  }
  return params;
}

export function matchWp01Route(hash: string): Wp01RouteMatch | null {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  const queryAt = raw.indexOf('?');
  const path = (queryAt === -1 ? raw : raw.slice(0, queryAt)) || '/';
  const search = queryAt === -1 ? '' : raw.slice(queryAt + 1);

  for (const candidate of routePatterns) {
    const params = matchPath(candidate.pattern, path);
    if (params) {
      const query = new URLSearchParams(search);
      for (const [key, value] of query) {
        if (!params[key]) params[key] = value;
      }
      return { route: candidate.route, params, moduleId: candidate.moduleId };
    }
  }
  return null;
}

export function Wp01RouteContent({ match }: { match: Wp01RouteMatch }) {
  const workspace = useWorkspace();
  const access = useModuleAccess(match.moduleId);
  const translate = useTranslate();
  const locale = useLocale();
  if (workspace.status !== 'ready') return <WorkspaceStatus />;

  const canWrite = access === 'on';
  const canRead = access === 'on' || access === 'read_only' || access === 'unknown';
  const workspaceId = workspace.workspaceId;

  switch (match.route) {
    case 'boil':
      if (!match.params.versionId) return null;
      return (
        <BoilProgram
          workspaceId={workspaceId}
          versionId={match.params.versionId}
          labels={boilProgramLabels(translate)}
          locale={locale}
        />
      );
    case 'calculation':
      if (!match.params.versionId) return null;
      return (
        <HowCalculated
          workspaceId={workspaceId}
          versionId={match.params.versionId}
          canRead={canRead}
          labels={howCalculatedLabels(translate)}
        />
      );
    case 'mash':
      return (
        <MashScreen
          workspaceId={workspaceId}
          canWrite={canWrite}
          labels={mashScreenLabels(translate)}
          locale={locale}
        />
      );
    case 'paper-transfer':
      if (!match.params.batchId) return null;
      return (
        <PaperTransfer
          workspaceId={workspaceId}
          batchId={match.params.batchId}
          canRecord={canWrite}
          labels={paperTransferLabels(translate)}
        />
      );
    case 'brew-sheet':
      if (!match.params.batchId) return null;
      return (
        <BrewSheet
          key={`${workspaceId}:${match.params.batchId}`}
          workspaceId={workspaceId}
          batchId={match.params.batchId}
        />
      );
    case 'batch-deviations':
      if (!match.params.batchId) return null;
      // Deviation records are Business only (owner decision, #1001). Home keeps the amounts.
      if (workspace.mode === 'business') {
        return (
          <E43Route
            key={`${workspaceId}:${match.params.batchId}`}
            workspaceId={workspaceId}
            batchId={match.params.batchId}
            canRead={canRead}
            canWrite={
              canWrite &&
              (workspace.permissions === undefined ||
                workspace.permissions.includes('batch.record'))
            }
            canDecide={canWrite && workspace.permissions?.includes('release.approve') === true}
          />
        );
      }
      return (
        <BatchDeviations
          workspaceId={workspaceId}
          batchId={match.params.batchId}
          canRead={canRead}
          labels={batchDeviationsLabels(translate)}
        />
      );
    case 'lot-traceability':
      if (!match.params.lotId) return null;
      return (
        <LotTraceability
          workspaceId={workspaceId}
          lotId={match.params.lotId}
          lotName={match.params.name ?? match.params.lotId}
          canRead={canRead}
          labels={lotTraceabilityLabels(translate)}
        />
      );
    case 'invitations':
      return (
        <InvitationScreen
          workspaceId={workspaceId}
          canWrite={canWrite}
          labels={invitationLabels(translate)}
        />
      );
  }
}
