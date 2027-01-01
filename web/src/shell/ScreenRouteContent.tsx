import { lazy } from 'react';
import { invitationLabels } from '../i18n/productScreenLabels';
import { useLocale } from '../i18n/locale';
import { useTranslate } from '../i18n/useText';
import { useModuleAccess } from '../modules/ModulesProvider';
import { useWorkspace } from '../workspace/useWorkspace';
import { WorkspaceStatus } from '../workspace/WorkspaceGate';
import type { ScreenRouteMatch } from './screenRoutes';
import {
  BATCHES_HASH,
  fermentationProfileHash,
  INVENTORY_HASH,
  PRODUCTION_BOARD_HASH,
  RECIPES_HASH,
  recipeHash,
  searchHitHash,
} from './screenLinks';

// Each screen is a separate chunk; the browser loads it when the route opens.
const InvitationScreen = lazy(() =>
  import('../access').then((m) => ({ default: m.InvitationScreen })),
);
const AlertRulesScreen = lazy(() => import('../alerts/AlertRulesScreen'));
const CalendarScreen = lazy(() => import('../calendar/CalendarScreen'));
const DevicesScreen = lazy(() => import('../devices/DevicesScreen'));
const EquipmentScreen = lazy(() => import('../equipment/EquipmentScreen'));
const E02Route = lazy(() => import('../screens/e02').then((m) => ({ default: m.E02Route })));
const ImportScreen = lazy(() => import('../imports/ImportScreen'));
const NotificationInbox = lazy(() => import('../notifications/inbox/NotificationInbox'));
const E42Route = lazy(() => import('../screens/e42').then((m) => ({ default: m.E42Route })));
const E44Route = lazy(() => import('../screens/e44').then((m) => ({ default: m.E44Route })));
const LabelSheetRoute = lazy(() =>
  import('../screens/e44').then((m) => ({ default: m.LabelSheetRoute })),
);
const SecurityScreen = lazy(() => import('../security/SecurityScreen'));
const E56Route = lazy(() => import('../screens/e56').then((m) => ({ default: m.E56Route })));
const E58Route = lazy(() => import('../screens/e58').then((m) => ({ default: m.E58Route })));
const E63Route = lazy(() => import('../screens/e63').then((m) => ({ default: m.E63Route })));
const E18Route = lazy(() => import('../screens/e18').then((m) => ({ default: m.E18Route })));
const E49Route = lazy(() => import('../screens/e49').then((m) => ({ default: m.E49Route })));
const E50Route = lazy(() => import('../screens/e50').then((m) => ({ default: m.E50Route })));
const E22Route = lazy(() => import('../screens/e22').then((m) => ({ default: m.E22Route })));
const E25Route = lazy(() => import('../screens/e25').then((m) => ({ default: m.E25Route })));
const E26Route = lazy(() => import('../screens/e26').then((m) => ({ default: m.E26Route })));
const E35Route = lazy(() => import('../settings/E35Route').then((m) => ({ default: m.E35Route })));
const E39Route = lazy(() => import('../screens/e39').then((m) => ({ default: m.E39Route })));
const E45Route = lazy(() => import('../screens/e45').then((m) => ({ default: m.E45Route })));
const E51Route = lazy(() => import('../screens/e51').then((m) => ({ default: m.E51Route })));
const MembersScreen = lazy(() =>
  import('../screens/members/MembersScreen').then((m) => ({ default: m.MembersScreen })),
);
const E20Route = lazy(() => import('../screens/e20').then((m) => ({ default: m.E20Route })));
const E21Route = lazy(() => import('../screens/e21').then((m) => ({ default: m.E21Route })));
const E19Route = lazy(() => import('../screens/e19').then((m) => ({ default: m.E19Route })));
const E27ProfilesRoute = lazy(() =>
  import('../screens/e27').then((m) => ({ default: m.E27ProfilesRoute })),
);
const E47Route = lazy(() => import('../screens/e47').then((m) => ({ default: m.E47Route })));
const E12RecipeRoute = lazy(() =>
  import('../screens/e12').then((m) => ({ default: m.E12RecipeRoute })),
);
const E53Route = lazy(() => import('../screens/e53').then((m) => ({ default: m.E53Route })));
const CalibrationScreen = lazy(() =>
  import('../screens/web-06').then((m) => ({ default: m.CalibrationScreen })),
);
const CustomIngredientScreen = lazy(() =>
  import('../screens/web-06').then((m) => ({ default: m.CustomIngredientScreen })),
);
const NotificationRoutingScreen = lazy(() =>
  import('../screens/web-06').then((m) => ({ default: m.NotificationRoutingScreen })),
);
const OperatorScreen = lazy(() =>
  import('../screens/web-06').then((m) => ({ default: m.OperatorScreen })),
);
const PackageTypesScreen = lazy(() =>
  import('../screens/web-06').then((m) => ({ default: m.PackageTypesScreen })),
);
const ToolsScreen = lazy(() =>
  import('../tools/ToolsScreen').then((m) => ({ default: m.ToolsScreen })),
);
const NewRecipeRoute = lazy(() => import('../recipes/wizard/NewRecipeRoute'));
const AlternativeRecipeRoute = lazy(() => import('../recipes/alternative/AlternativeRecipeRoute'));
const BatchSummaryRoute = lazy(() => import('../batches/BatchSummaryRoute'));
const MySharesScreen = lazy(() => import('../sharing/MySharesScreen'));
const BrewDayRoute = lazy(() => import('../batches/BrewDayRoute'));
const E06Route = lazy(() =>
  import('../batches/fermentation/E06Route').then((m) => ({ default: m.E06Route })),
);
const InventoryRoute = lazy(() => import('../inventory/InventoryRoute'));
const ConnectedAppsRoute = lazy(() => import('../connected/ConnectedAppsRoute'));
const TankPlanScreen = lazy(() =>
  import('../production/plan/TankPlanScreen').then((m) => ({ default: m.TankPlanScreen })),
);
const BatchCostScreen = lazy(() =>
  import('../production/cost/BatchCostScreen').then((m) => ({ default: m.BatchCostScreen })),
);
const E09Route = lazy(() =>
  import('../production/board/E09Route').then((m) => ({ default: m.E09Route })),
);
const StockReceivingRoute = lazy(() => import('../stock/receiving/StockReceivingRoute'));
const SearchRoute = lazy(() =>
  import('../search/SearchRoute').then((m) => ({ default: m.SearchRoute })),
);
const TradeRoute = lazy(() =>
  import('../trade/TradeRoute').then((m) => ({ default: m.TradeRoute })),
);
const StyleGuideCompareRoute = lazy(() => import('../screens/e38/StyleGuideCompareRoute'));
const StartBatchRoute = lazy(() => import('../batches/start/StartBatchRoute'));

function go(hash: string): void {
  window.location.hash = hash;
}

export function ScreenRouteContent({ match }: { match: ScreenRouteMatch }) {
  const workspace = useWorkspace();
  const access = useModuleAccess(match.route.moduleId);
  const coreAccess = useModuleAccess('core');
  const stockAccess = useModuleAccess('stock');
  const translate = useTranslate();
  const locale = useLocale();
  if (workspace.status !== 'ready') return <WorkspaceStatus />;

  const canWrite = access === 'on';
  const canRead = access === 'on' || access === 'read_only';
  const workspaceId = workspace.workspaceId;
  const { params } = match;
  const may = (permission: string) =>
    workspace.permissions === undefined || workspace.permissions.includes(permission);

  switch (match.route.key) {
    case 'E01':
      return (
        <NewRecipeRoute
          workspaceId={workspaceId}
          userId={workspace.userId}
          onCreated={(recipe) => go(recipeHash(recipe.id))}
          onCancel={() => go(RECIPES_HASH)}
        />
      );
    case 'E02':
      if (!params.recipeId) return null;
      return (
        <E02Route key={params.recipeId} workspaceId={workspaceId} recipeId={params.recipeId} />
      );
    case 'E04':
      if (!params.batchId) return null;
      return (
        <BrewDayRoute
          workspaceId={workspaceId}
          batchId={params.batchId}
          canRecord={workspace.permissions?.includes('batch.record') === true}
          onBack={() => go(BATCHES_HASH)}
        />
      );
    case 'E15':
      if (!params.batchId) return null;
      return (
        <BatchSummaryRoute
          key={params.batchId}
          workspaceId={workspaceId}
          batchId={params.batchId}
          onClose={() => go(BATCHES_HASH)}
        />
      );
    case 'E06':
      if (!params.batchId) return null;
      return (
        <E06Route
          workspaceId={workspaceId}
          batchId={params.batchId}
          canRecord={workspace.permissions?.includes('batch.record') === true}
          canFill={workspace.permissions?.includes('container.status') === true}
        />
      );
    case 'E21':
      if (!params.batchId) return null;
      return (
        <E21Route
          workspaceId={workspaceId}
          batchId={params.batchId}
          canManageSpecs={workspace.permissions?.includes('release.approve') === true}
        />
      );
    case 'E07':
      return (
        <InventoryRoute
          workspaceId={workspaceId}
          canRead={canRead}
          canEditIngredients={
            coreAccess === 'on' &&
            (!workspace.permissions || workspace.permissions.includes('recipe.edit'))
          }
          canCorrectStock={canWrite && may('stock.move')}
        />
      );
    case 'E08':
      return <ConnectedAppsRoute />;
    case 'E09':
      return (
        <E09Route
          workspaceId={workspaceId}
          allowed={canRead}
          canAddTank={
            canWrite &&
            (workspace.permissions === undefined ||
              workspace.permissions.includes('settings.equipment'))
          }
        />
      );
    case 'E09P':
      return (
        <TankPlanScreen
          workspaceId={workspaceId}
          allowed={canRead}
          canPlan={
            canWrite &&
            (workspace.permissions === undefined || workspace.permissions.includes('batch.plan'))
          }
        />
      );
    case 'E26C':
      return (
        <BatchCostScreen
          workspaceId={workspaceId}
          allowed={
            canRead &&
            (workspace.permissions === undefined || workspace.permissions.includes('cost.view'))
          }
        />
      );
    case 'E14':
      return (
        <ImportScreen
          workspaceId={workspaceId}
          canWrite={
            canWrite &&
            (workspace.permissions === undefined || workspace.permissions.includes('recipe.edit'))
          }
        />
      );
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
    case 'E19':
      return (
        <E19Route
          workspaceId={workspaceId}
          locale={locale}
          onOpenBatches={() => go(BATCHES_HASH)}
        />
      );
    case 'E25':
      return (
        <E25Route
          workspaceId={workspaceId}
          batchId={params.batch}
          mode={workspace.mode}
          canWrite={canWrite && (workspace.permissions?.includes('recipe.edit') ?? true)}
        />
      );
    case 'E22':
      return (
        <E22Route
          workspaceId={workspaceId}
          vesselId={params.vessel}
          canWrite={
            canWrite &&
            (workspace.permissions === undefined ||
              workspace.permissions.includes('container.status'))
          }
          canMakeLot={
            workspace.mode !== 'home' &&
            canWrite &&
            (workspace.permissions === undefined ||
              workspace.permissions.includes('packaging.manage'))
          }
        />
      );
    case 'E26':
      return <E26Route workspaceId={workspaceId} />;
    case 'E35':
      return (
        <E35Route
          workspaceId={workspaceId}
          mode={workspace.mode}
          canManage={workspace.permissions?.includes('billing.manage') === true}
        />
      );
    case 'E39':
      return <E39Route workspaceId={workspaceId} actorId={workspace.userId ?? ''} />;
    case 'E45':
      return <E45Route workspaceId={workspaceId} />;
    case 'E51':
      if (!params.versionId) return null;
      return <E51Route workspaceId={workspaceId} versionId={params.versionId} />;
    case 'E20':
      return (
        <E20Route
          workspaceId={workspaceId}
          home={workspace.mode === 'home'}
          permissions={workspace.permissions}
          go={go}
        />
      );
    case 'E56':
      return (
        <E56Route
          workspaceId={workspaceId}
          canWrite={canWrite}
          canTax={workspace.permissions?.includes('reports.export') === true}
          home={workspace.mode === 'home'}
          onDone={() => go('#/')}
        />
      );
    case 'E49':
      if (!params.vesselId) return null;
      return (
        <E49Route
          workspaceId={workspaceId}
          vesselId={params.vesselId}
          canManage={may('settings.equipment')}
          onDeleted={() => go(PRODUCTION_BOARD_HASH)}
        />
      );
    case 'E50':
      // The key drops the search and the trace of the old workspace on a workspace change.
      return <E50Route key={workspaceId} workspaceId={workspaceId} />;
    case 'E27':
      return (
        <E27ProfilesRoute
          key={workspaceId}
          workspaceId={workspaceId}
          profileId={params.profileId}
          canWrite={
            canWrite &&
            (workspace.permissions === undefined ||
              workspace.permissions.includes('settings.equipment'))
          }
          onOpen={(profileId) => go(fermentationProfileHash(profileId))}
        />
      );
    case 'E28':
      return <AlertRulesScreen workspaceId={workspaceId} />;
    case 'E29':
      return <EquipmentScreen workspaceId={workspaceId} canManage={may('settings.equipment')} />;
    case 'E30':
      return <DevicesScreen workspaceId={workspaceId} canPair={may('devices.manage')} />;
    case 'E31':
      return (
        <StockReceivingRoute
          workspaceId={workspaceId}
          canWrite={canWrite}
          canCorrect={canWrite && may('stock.move')}
          correctionLotId={params.lot}
          onSaved={() => go(INVENTORY_HASH)}
        />
      );
    case 'E32':
      return <CalendarScreen workspaceId={workspaceId} />;
    case 'E33':
      return (
        <AlternativeRecipeRoute
          workspaceId={workspaceId}
          canWrite={canWrite}
          onCreated={(recipe) => go(recipeHash(recipe.id))}
        />
      );
    case 'E36':
      return (
        <SearchRoute
          workspaceId={workspaceId}
          locale={locale}
          onSelect={(hit) => go(searchHitHash(hit))}
        />
      );
    case 'E38':
      return (
        <StyleGuideCompareRoute
          workspaceId={workspaceId}
          bjcpGuideId={params.bjcpGuideId}
          baGuideId={params.baGuideId}
          canWrite={canWrite && (workspace.permissions?.includes('recipe.edit') ?? true)}
        />
      );
    case 'E41':
      return (
        <InvitationScreen
          workspaceId={workspaceId}
          canWrite={canWrite}
          labels={invitationLabels(translate)}
        />
      );
    case 'E41M':
      return (
        <MembersScreen
          key={workspaceId}
          workspaceId={workspaceId}
          canWrite={canWrite}
          userId={workspace.userId ?? null}
        />
      );
    case 'E41S':
      return (
        <MySharesScreen
          key={workspaceId}
          workspaceId={workspaceId}
          mode={workspace.mode}
          canWrite={canWrite}
        />
      );
    case 'E42':
      return <E42Route workspaceId={workspaceId} />;
    case 'E44':
      if (!params.containerId) return null;
      return (
        <E44Route
          workspaceId={workspaceId}
          containerId={params.containerId}
          canWrite={canWrite}
          locale={locale}
        />
      );
    case 'E44L':
      return (
        <LabelSheetRoute
          key={workspaceId}
          workspaceId={workspaceId}
          canPrint={
            canWrite &&
            (workspace.permissions === undefined ||
              workspace.permissions.includes('container.manage'))
          }
          canReadLots={stockAccess === 'on' || stockAccess === 'read_only'}
        />
      );
    case 'E46':
      if (!params.recipeId) return null;
      return (
        <StartBatchRoute
          workspaceId={workspaceId}
          recipeId={params.recipeId}
          canWrite={canWrite}
          onCreated={() => go(BATCHES_HASH)}
        />
      );
    case 'E12':
      if (!params.versionId) return null;
      return (
        <E12RecipeRoute
          workspaceId={workspaceId}
          versionId={params.versionId}
          canWrite={canWrite}
        />
      );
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
      // A batch has no route of its own, so the batch list opens (as for a search hit).
      return <OperatorScreen workspaceId={workspaceId} onOpenBatch={() => go(BATCHES_HASH)} />;
    case 'E57':
      return (
        <NotificationRoutingScreen
          workspaceId={workspaceId}
          canWrite={canWrite}
          mode={workspace.mode}
          canManage={workspace.permissions?.includes('workspace.manage') === true}
          canRecord={workspace.permissions?.includes('batch.record') === true}
          userId={workspace.userId}
        />
      );
    case 'E58':
      return (
        <E58Route
          workspaceId={workspaceId}
          mode={workspace.mode}
          canManage={workspace.permissions?.includes('workspace.manage') ?? true}
        />
      );
    case 'E59':
      return <PackageTypesScreen workspaceId={workspaceId} canWrite={canWrite} />;
    case 'E61':
      return (
        <NotificationInbox
          workspaceId={workspaceId}
          onOpenBatch={() => go(BATCHES_HASH)}
          onOpenRecord={go}
        />
      );
    case 'E62':
      return <SecurityScreen workspaceId={workspaceId} />;
    case 'E63':
      return <E63Route workspaceId={workspaceId} locale={locale} />;
    case 'E65':
    case 'E65I':
    case 'E65D':
    case 'E67':
    case 'E67N':
    case 'E67D':
    case 'E68':
    case 'E70':
    case 'E70N':
    case 'E70D':
    case 'E23C':
    case 'E26S':
    case 'E26A':
    case 'E74':
    case 'E74N':
    case 'E74D':
    case 'E79':
    case 'E79S':
    case 'E80':
    case 'E81':
    case 'E82':
    case 'E82D':
    case 'E83':
    case 'E83P':
    case 'E83T':
    case 'E83D':
    case 'E08V':
    case 'E77':
    case 'E77D':
    case 'E78':
    case 'E85':
    case 'E85R':
    case 'E85D':
    case 'E87':
    case 'E87D':
    case 'E88':
    case 'E88N':
    case 'E88D':
    case 'E88I':
    case 'E88V':
    case 'E90':
    case 'E90D':
    case 'E90T':
    case 'E73':
    case 'E73D':
    case 'E75':
    case 'E75N':
    case 'E75D':
    case 'E76':
    case 'E08I':
    case 'E08W':
    case 'E08F':
    case 'E08L':
    case 'E66':
      return (
        <TradeRoute
          key={workspaceId}
          screen={match.route.key}
          params={params}
          workspaceId={workspaceId}
          mode={workspace.mode}
          permissions={workspace.permissions}
          userId={workspace.userId}
          canWrite={canWrite}
          go={go}
        />
      );
  }
}
