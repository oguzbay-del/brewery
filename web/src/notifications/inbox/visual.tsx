import { createRoot } from 'react-dom/client';
import { ModulesProvider } from '../../modules/ModulesProvider';
import { WorkspaceProvider } from '../../workspace/WorkspaceProvider';
import NotificationInbox from './NotificationInbox';
import '../../styles/tokens.css';
import '../../styles/global.css';

const query = new URLSearchParams(location.search);
const locale = query.get('locale') === 'tr' ? 'tr' : 'en';
document.documentElement.lang = locale;
document.documentElement.dataset.theme = query.get('theme') ?? 'light';
localStorage.setItem('demleme.locale', locale);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

createRoot(root).render(
  <WorkspaceProvider>
    <ModulesProvider>
      <NotificationInbox
        workspaceId="visual-workspace"
        resolveNotificationText={(notification) =>
          locale === 'tr'
            ? `${notification.params.batch_name}: fermantasyon hatırlatıcısı`
            : `${notification.params.batch_name}: fermentation reminder`
        }
      />
    </ModulesProvider>
  </WorkspaceProvider>,
);
