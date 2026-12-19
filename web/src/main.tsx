import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { RootErrorBoundary } from './components/RootErrorBoundary';
import { resolveLocale, translate } from './i18n/catalog';
import { startDocumentLocaleSync } from './i18n/locale';
import { redirectInviteLink } from './shell/inviteLink';
import { redirectSignInLink } from './shell/signInLink';
import './styles/tokens.css';
import './styles/global.css';

// An e-mailed invitation uses the path /invite?token=...; map it before the first render.
redirectInviteLink();
// The e-mailed sign-in link and a failed Apple or Google sign-in use paths too.
redirectSignInLink();
// Keep <html lang> equal to the active locale.
startDocumentLocaleSync();

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <RootErrorBoundary fallback={translate('ui.connected_apps.error_title', resolveLocale())}>
      <App />
    </RootErrorBoundary>
  </StrictMode>,
);
