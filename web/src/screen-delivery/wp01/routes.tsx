import { InvitationScreen } from '../../access';
import { PaperTransfer } from '../../batches/paper/PaperTransfer';
import {
  batchDeviationsLabels,
  boilProgramLabels,
  howCalculatedLabels,
  invitationLabels,
  lotTraceabilityLabels,
  mashScreenLabels,
  paperTransferLabels,
} from '../../i18n/productScreenLabels';
import { useTranslate } from '../../i18n/useText';
import { useModuleAccess } from '../../modules/ModulesProvider';
import LotTraceability from '../../production/traceability/LotTraceability';
import BatchDeviations from '../../quality/deviations/BatchDeviations';
import { BoilProgram } from '../../recipes/boil/BoilProgram';
import HowCalculated from '../../recipes/explanation/HowCalculated';
import { MashScreen } from '../../recipes/mash/MashScreen';
import {
  CalibrationScreen,
  CustomIngredientScreen,
  NotificationRoutingScreen,
  PackageTypesScreen,
} from '../../screens/web-06';
import { useWorkspace } from '../../workspace/useWorkspace';

export type Wp01Route =
  | 'boil'
  | 'calculation'
  | 'mash'
  | 'paper-transfer'
  | 'batch-deviations'
  | 'lot-traceability'
  | 'invitations'
  | 'custom-ingredient'
  | 'calibration'
  | 'notification-routing'
  | 'package-types';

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
  {
    route: 'batch-deviations',
    pattern: '/batches/:batchId/deviations',
    moduleId: 'core',
  },
  { route: 'lot-traceability', pattern: '/lots/:lotId/traceability', moduleId: 'production' },
  { route: 'invitations', pattern: '/access/invitations', moduleId: 'team' },
  { route: 'custom-ingredient', pattern: '/ingredients/custom', moduleId: 'core' },
  { route: 'calibration', pattern: '/equipment/calibration', moduleId: 'core' },
  {
    route: 'notification-routing',
    pattern: '/settings/notifications',
    moduleId: 'core',
  },
  { route: 'package-types', pattern: '/settings/package-types', moduleId: 'production' },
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
  if (workspace.status !== 'ready') return null;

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
          locale={document.documentElement.lang}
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
    case 'batch-deviations':
      if (!match.params.batchId) return null;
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
    case 'custom-ingredient':
      return <CustomIngredientScreen workspaceId={workspaceId} canWrite={canWrite} />;
    case 'calibration':
      return <CalibrationScreen workspaceId={workspaceId} canWrite={canWrite} />;
    case 'notification-routing':
      return <NotificationRoutingScreen workspaceId={workspaceId} canWrite={canWrite} />;
    case 'package-types':
      return <PackageTypesScreen workspaceId={workspaceId} canWrite={canWrite} />;
  }
}
