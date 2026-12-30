import { useNavigationProfile } from '../../shell/NavigationProfile';
import { WorkspaceStatus } from '../../workspace/WorkspaceGate';
import { useWorkspace } from '../../workspace/useWorkspace';
import { TradeSettingsScreen } from './TradeSettingsScreen';

/**
 * The trade settings in Business mode. It reads the workspace first, so it sends no request
 * before the workspace is ready. Unknown permissions hide nothing; the server still checks them.
 */
export function TradeSettingsRoute() {
  const workspace = useWorkspace();
  const { permissions } = useNavigationProfile();

  if (workspace.status !== 'ready') return <WorkspaceStatus />;

  const can = (code: string) => permissions === null || permissions.includes(code);

  return (
    <TradeSettingsScreen
      workspaceId={workspace.workspaceId}
      canViewPurchase={can('purchasing.view')}
      canViewSales={can('sales.view')}
    />
  );
}

export default TradeSettingsRoute;
