import { useState } from 'react';
import { connectedAppsLabels } from '../i18n/productScreenLabels';
import { useLocale, useTranslate } from '../i18n/useText';
import { useWorkspace } from '../workspace/useWorkspace';
import { ConnectedAppsScreen } from './ConnectedAppsScreen';
import { McpSwitch } from './McpSwitch';

/**
 * Settings › Connected apps (E08) with its catalog labels. An administrator of a Business
 * workspace also gets the MCP switch of that workspace.
 */
export default function ConnectedAppsRoute() {
  const translate = useTranslate();
  const locale = useLocale();
  const workspace = useWorkspace();
  const [listRevision, setListRevision] = useState(0);
  const administers =
    workspace.status === 'ready' &&
    workspace.mode === 'business' &&
    workspace.permissions?.includes('workspace.manage') === true;

  return (
    <div className="connected-apps-page">
      <ConnectedAppsScreen
        key={listRevision}
        labels={connectedAppsLabels(translate)}
        locale={locale}
      />
      {administers ? (
        <McpSwitch
          key={workspace.workspaceId}
          workspaceId={workspace.workspaceId}
          workspaceName={workspace.name}
          onTurnedOff={() => setListRevision((revision) => revision + 1)}
        />
      ) : null}
    </div>
  );
}
