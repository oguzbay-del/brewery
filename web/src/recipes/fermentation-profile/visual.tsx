import { createRoot } from 'react-dom/client';
import { ModulesProvider } from '../../modules/ModulesProvider';
import { WorkspaceProvider } from '../../workspace/WorkspaceProvider';
import FermentationProfileEditor from './FermentationProfileEditor';
import '../../styles/tokens.css';
import '../../styles/global.css';

const query = new URLSearchParams(location.search);
const locale = query.get('locale') === 'tr' ? 'tr' : 'en';
document.documentElement.dataset.theme = query.get('theme') ?? 'light';
localStorage.setItem('demleme.locale', locale);

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

createRoot(root).render(
  <WorkspaceProvider>
    <ModulesProvider>
      <FermentationProfileEditor workspaceId="visual-workspace" />
    </ModulesProvider>
  </WorkspaceProvider>,
);

const editLabel = locale === 'tr' ? 'Düzenle' : 'Edit';
const openEditor = (): void => {
  const button = [...document.querySelectorAll('button')].find(
    (candidate) => candidate.textContent?.trim() === editLabel,
  );
  if (button) button.click();
  else setTimeout(openEditor, 50);
};
setTimeout(openEditor, 50);
