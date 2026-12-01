import { useText } from '../i18n/useText';
import { useWorkspace } from '../workspace/useWorkspace';
import BatchListScreen from './BatchListScreen';

export default function BatchRoute() {
  const workspace = useWorkspace();
  const loading = useText('ui.modules.loading');
  const empty = useText('ui.modules.empty');
  const error = useText('ui.connected_apps.error_title');

  if (workspace.status === 'loading') return <p role="status">{loading}</p>;
  if (workspace.status === 'empty') return <p>{empty}</p>;
  if (workspace.status === 'error') return <p role="alert">{error}</p>;
  return (
    <BatchListScreen
      key={workspace.workspaceId}
      workspaceId={workspace.workspaceId}
      workspaceCanRecord={workspace.permissions.includes('batch.record')}
    />
  );
}
