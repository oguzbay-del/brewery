import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { RootErrorBoundary } from './components/RootErrorBoundary';
import { resolveLocale, translate } from './i18n/catalog';
import './styles/tokens.css';
import './styles/global.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <RootErrorBoundary fallback={translate('ui.connected_apps.error_title', resolveLocale())}>
      <App />
    </RootErrorBoundary>
  </StrictMode>,
);
