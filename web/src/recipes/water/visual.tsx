import { createRoot } from 'react-dom/client';
import { waterProfileText } from './text';
import WaterProfiles from './WaterProfiles';
import '../../styles/tokens.css';
import '../../styles/global.css';

const query = new URLSearchParams(location.search);
const locale = query.get('locale') === 'tr' ? 'tr' : 'en';
document.documentElement.dataset.theme = query.get('theme') ?? 'light';
localStorage.setItem('demleme.locale', locale);

const labels = waterProfileText();
const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

createRoot(root).render(
  <WaterProfiles
    workspaceId="visual-workspace"
    canWrite
    labels={labels}
    sourceDocumentId="document-1"
    onSelect={() => undefined}
    onWorkspaceStale={() => undefined}
  />,
);

const openEditor = (): void => {
  const button = [...document.querySelectorAll('button')].find(
    (candidate) => candidate.textContent?.trim() === labels.edit,
  );
  if (button) button.click();
  else setTimeout(openEditor, 50);
};
setTimeout(openEditor, 50);
