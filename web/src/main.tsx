import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { RootErrorBoundary } from './components/RootErrorBoundary';
import { redirectConsentLink } from './consent/link';
import { resolveLocale, translate } from './i18n/catalog';
import { startDocumentLocaleSync } from './i18n/locale';
import { redirectInviteLink } from './shell/inviteLink';
import { redirectSignInLink } from './shell/signInLink';
import { reportRenderError, startSentry } from './telemetry/sentry';
import './styles/tokens.css';
import './styles/global.css';
import './styles/controls.css';

// An e-mailed invitation uses the path /invite?token=...; map it before the first render.
redirectInviteLink();
// The authorization server sends an AI agent's user to /oauth/consent?request=...
redirectConsentLink();
// The e-mailed sign-in link and a failed Apple or Google sign-in use paths too.
redirectSignInLink();
// Keep <html lang> equal to the active locale.
startDocumentLocaleSync();
// Error reporting starts only when VITE_SENTRY_DSN is set at build time (ADR-0010).
void startSentry({
  VITE_SENTRY_DSN: import.meta.env.VITE_SENTRY_DSN as string | undefined,
  VITE_APP_VERSION: import.meta.env.VITE_APP_VERSION as string | undefined,
  VITE_SENTRY_ENVIRONMENT: import.meta.env.VITE_SENTRY_ENVIRONMENT as string | undefined,
});

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');

createRoot(root).render(
  <StrictMode>
    <RootErrorBoundary
      fallback={translate('ui.connected_apps.error_title', resolveLocale())}
      onError={reportRenderError}
    >
      <App />
    </RootErrorBoundary>
  </StrictMode>,
);
