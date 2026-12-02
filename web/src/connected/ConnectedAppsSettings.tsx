import { resolveLocale } from '../i18n/catalog';
import { useText } from '../i18n/useText';
import { ConnectedAppsScreen, type ConnectedAppsLabels } from './ConnectedAppsScreen';

// Settings section for the caller's connected apps (E08, pane-st). It uses the
// existing settings route and needs no workspace: the API lists the user's grants.
export function ConnectedAppsSettings() {
  const labels: ConnectedAppsLabels = {
    title: useText('ui.connected_apps.title'),
    loading: useText('ui.connected_apps.loading'),
    loadError: useText('ui.connected_apps.error_title'),
    retry: useText('ui.connected_apps.error_retry'),
    empty: useText('ui.connected_apps.empty_title'),
    appName: useText('ui.connected_apps.col_app'),
    workspace: useText('ui.connected_apps.col_workspace'),
    scopes: useText('ui.connected_apps.col_scopes'),
    lastUsed: useText('ui.connected_apps.last_used'),
    neverUsed: useText('ui.connected_apps.never_used'),
    remove: useText('ui.connected_apps.remove'),
    confirm: useText('ui.connected_apps.confirm_remove'),
    cancel: useText('ui.connected_apps.confirm_cancel'),
    removing: useText('ui.connected_apps.removing'),
    removeError: useText('ui.connected_apps.error_revoke'),
  };

  return <ConnectedAppsScreen labels={labels} locale={resolveLocale()} />;
}
