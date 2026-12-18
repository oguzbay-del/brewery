import { InvitationScreen } from '../access';
import AlertRulesScreen from '../alerts/AlertRulesScreen';
import CalendarScreen from '../calendar/CalendarScreen';
import DevicesScreen from '../devices/DevicesScreen';
import EquipmentScreen from '../equipment/EquipmentScreen';
import { invitationLabels, recipeVersionReaderLabels } from '../i18n/productScreenLabels';
import { RecipeVersionReader } from '../recipes/editor/RecipeVersionReader';
import { useTranslate } from '../i18n/useText';
import ImportScreen from '../imports/ImportScreen';
import { useModuleAccess } from '../modules/ModulesProvider';
import NotificationInbox from '../notifications/inbox/NotificationInbox';
import { E42Route } from '../screens/e42';
import SecurityScreen from '../security/SecurityScreen';
import { E18Route } from '../screens/e18';
import { E27Route } from '../screens/e27';
import { E47Route } from '../screens/e47';
import { E53Route } from '../screens/e53';
import {
  CalibrationScreen,
  CustomIngredientScreen,
  NotificationRoutingScreen,
  OperatorScreen,
} from '../screens/web-06';
import { ToolsScreen } from '../tools/ToolsScreen';
import { useWorkspace } from '../workspace/useWorkspace';
import { WorkspaceStatus } from '../workspace/WorkspaceGate';
import type { ScreenRouteMatch } from './screenRoutes';

export function ScreenRouteContent({ match }: { match: ScreenRouteMatch }) {
  const workspace = useWorkspace();
  const access = useModuleAccess(match.route.moduleId);
  const translate = useTranslate();
  if (workspace.status !== 'ready') return <WorkspaceStatus />;

  const canWrite = access === 'on';
  const workspaceId = workspace.workspaceId;
  const { params } = match;

  switch (match.route.key) {
    case 'E02':
      if (!params.recipeId) return null;
      return (
        <RecipeVersionReader
          workspaceId={workspaceId}
          recipeId={params.recipeId}
          labels={recipeVersionReaderLabels(translate)}
        />
      );
    case 'E14':
      return <ImportScreen workspaceId={workspaceId} />;
    case 'E16':
      return <ToolsScreen />;
    case 'E18':
      if (!params.versionId || !params.otherVersionId) return null;
      return (
        <E18Route
          workspaceId={workspaceId}
          versionId={params.versionId}
          otherVersionId={params.otherVersionId}
        />
      );
    case 'E27':
      return <E27Route workspaceId={workspaceId} />;
    case 'E28':
      return <AlertRulesScreen workspaceId={workspaceId} />;
    case 'E29':
      return <EquipmentScreen workspaceId={workspaceId} />;
    case 'E30':
      return <DevicesScreen workspaceId={workspaceId} />;
    case 'E32':
      return <CalendarScreen workspaceId={workspaceId} />;
    case 'E41':
      return (
        <InvitationScreen
          workspaceId={workspaceId}
          canWrite={canWrite}
          labels={invitationLabels(translate)}
        />
      );
    case 'E42':
      return <E42Route workspaceId={workspaceId} />;
    case 'E47':
      if (!params.versionId) return null;
      return <E47Route workspaceId={workspaceId} versionId={params.versionId} />;
    case 'E52':
      return <CustomIngredientScreen workspaceId={workspaceId} canWrite={canWrite} />;
    case 'E53':
      return <E53Route workspaceId={workspaceId} />;
    case 'E54':
      return <CalibrationScreen workspaceId={workspaceId} canWrite={canWrite} />;
    case 'E55':
      return <OperatorScreen workspaceId={workspaceId} />;
    case 'E57':
      return <NotificationRoutingScreen workspaceId={workspaceId} canWrite={canWrite} />;
    case 'E61':
      return <NotificationInbox workspaceId={workspaceId} />;
    case 'E62':
      return <SecurityScreen workspaceId={workspaceId} />;
  }
}
