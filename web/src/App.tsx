import { BrewReturnStrip } from './brew-return/BrewReturnStrip';
import { PaddleCheckoutHost } from './settings/PaddleCheckoutHost';
import { useLocale } from './i18n/locale';
import { useText } from './i18n/useText';
import { OfflineBoundary } from './offline/OfflineBoundary';
import { NotificationBell } from './notifications/live/NotificationBell';
import { AppShell, type ShellLabels } from './shell/AppShell';
import { NavigationProfileProvider } from './shell/NavigationProfile';
import { RouteContent } from './shell/routes';
import { ThemeProvider } from './shell/ThemeProvider';
import { UnauthorizedRedirect } from './shell/UnauthorizedRedirect';
import { ModulesProvider } from './modules/ModulesProvider';
import { WorkspaceProvider } from './workspace/WorkspaceProvider';
import './shell/shell.css';

export default function App() {
  const locale = useLocale();
  const labels: ShellLabels = {
    appName: useText('ui.shell.app_name'),
    skipToContent: useText('ui.shell.skip_to_content'),
    navigation: useText('ui.shell.navigation'),
    home: useText('ui.nav.home'),
    recipes: useText('ui.nav.recipes'),
    batches: useText('ui.nav.batches'),
    stock: useText('ui.module.stock'),
    containers: useText('ui.nav.containers'),
    settings: useText('ui.nav.settings'),
    readOnly: useText('ui.modules.read_only'),
    theme: useText('ui.theme.label'),
    light: useText('ui.theme.light'),
    dark: useText('ui.theme.dark'),
    highContrast: useText('ui.theme.high_contrast'),
  };

  return (
    <ThemeProvider>
      <WorkspaceProvider>
        <UnauthorizedRedirect />
        <ModulesProvider>
          <NavigationProfileProvider>
            <AppShell
              labels={labels}
              returnStrip={<BrewReturnStrip />}
              headerTools={<NotificationBell />}
            >
              {/* Screens read the locale when they mount, so a new locale mounts them again. */}
              <OfflineBoundary>
                <PaddleCheckoutHost />
                <RouteContent key={locale} labels={labels} />
              </OfflineBoundary>
            </AppShell>
          </NavigationProfileProvider>
        </ModulesProvider>
      </WorkspaceProvider>
    </ThemeProvider>
  );
}
