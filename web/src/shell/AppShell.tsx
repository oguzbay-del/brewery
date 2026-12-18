import { useState, type ReactNode } from 'react';
import { setLocale, useLocale } from '../i18n/locale';
import { useText } from '../i18n/useText';
import { Dialog } from '../kit/Dialog/Dialog';
import { InspectorPanel } from '../kit/InspectorPanel/InspectorPanel';
import { Toolbar, type ToolbarAction } from '../kit/Toolbar/Toolbar';
import { useModuleAccess, type ModuleAccess } from '../modules/ModulesProvider';
import { BrandSymbol } from './BrandSymbol';
import { ROUTES, ROUTE_MODULES, type AppRoute } from './navigation';
import { useHashRoute } from './routes';
import { useTheme, type ThemeChoice } from './ThemeProvider';
import { useShellLayout } from './useShellLayout';

export interface ShellLabels {
  appName: string;
  skipToContent: string;
  navigation: string;
  home: string;
  recipes: string;
  batches: string;
  stock: string;
  containers: string;
  settings: string;
  readOnly: string;
  theme: string;
  light: string;
  dark: string;
  highContrast: string;
}

interface AppShellProps {
  labels: ShellLabels;
  children: ReactNode;
}

function NavLink({
  route,
  label,
  currentRoute,
  readOnlyLabel,
  onNavigate,
}: {
  route: AppRoute;
  label: string;
  currentRoute: AppRoute;
  readOnlyLabel: string;
  onNavigate?: () => void;
}) {
  const access = useModuleAccess(ROUTE_MODULES[route]);
  if (access === 'off') return null;
  return (
    <a
      href={`#${route}`}
      aria-current={currentRoute === route ? 'page' : undefined}
      onClick={onNavigate}
    >
      {label}
      {access === 'read_only' && <span className="app-shell__nav-mark"> ({readOnlyLabel})</span>}
    </a>
  );
}

export function AppShell({ labels, children }: AppShellProps) {
  const { theme, setTheme } = useTheme();
  const layout = useShellLayout();
  const currentRoute = useHashRoute();
  const moduleId = ROUTE_MODULES[currentRoute];
  const moduleAccess = useModuleAccess(moduleId);
  const openNavigation = useText('ui.shell.open_navigation');
  const inspector = useText('ui.shell.inspector');
  const close = useText('ui.shell.close');
  const toolbarLabel = useText('ui.shell.actions');
  const more = useText('ui.shell.more');
  const locale = useLocale();
  const languageLabel = useText('ui.shell.language');
  const turkish = useText('ui.shell.language_tr');
  const english = useText('ui.shell.language_en');
  const moduleStatus: Record<ModuleAccess, string> = {
    on: useText('ui.modules.on'),
    off: useText('ui.modules.off'),
    read_only: labels.readOnly,
    loading: useText('ui.modules.loading'),
    unknown: useText('ui.modules.error'),
  };
  const [previousLayout, setPreviousLayout] = useState(layout);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  if (previousLayout !== layout) {
    setPreviousLayout(layout);
    setSidebarOpen(false);
    setInspectorOpen(false);
  }
  const compact = layout === 'compact';
  const wide = layout === 'wide';
  const routeLabels: Record<AppRoute, string> = {
    '/': labels.home,
    '/recipes': labels.recipes,
    '/batches': labels.batches,
    '/stock': labels.stock,
    '/containers': labels.containers,
    '/settings': labels.settings,
  };
  const actions: ToolbarAction[] = [];
  if (compact) {
    actions.push({
      id: 'navigation',
      label: openNavigation,
      onAction: () => setSidebarOpen(true),
      opensDialog: true,
    });
  }
  if (!wide) {
    actions.push({
      id: 'inspector',
      label: inspector,
      onAction: () => setInspectorOpen(true),
      opensDialog: true,
    });
  }
  const navigation = (
    <nav className="app-shell__navigation" aria-label={labels.navigation}>
      {ROUTES.map((route) => (
        <NavLink
          key={route}
          route={route}
          label={routeLabels[route]}
          currentRoute={currentRoute}
          readOnlyLabel={labels.readOnly}
          onNavigate={compact ? () => setSidebarOpen(false) : undefined}
        />
      ))}
    </nav>
  );

  return (
    <div className="app-shell" data-layout={layout}>
      <a
        className="app-shell__skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          const content = document.getElementById('main-content');
          content?.focus();
        }}
      >
        {labels.skipToContent}
      </a>
      <header className="app-shell__header">
        <a className="app-shell__brand" href="#/" aria-label={labels.appName}>
          <BrandSymbol />
          <span className="app-shell__wordmark">{labels.appName}</span>
        </a>
        <label className="app-shell__theme-control">
          <span>{labels.theme}</span>
          <select
            aria-label={labels.theme}
            value={theme}
            onChange={(event) => setTheme(event.currentTarget.value as ThemeChoice)}
          >
            <option value="light">{labels.light}</option>
            <option value="dark">{labels.dark}</option>
            <option value="high-contrast">{labels.highContrast}</option>
          </select>
        </label>
        <label className="app-shell__language-control">
          <span>{languageLabel}</span>
          <select
            aria-label={languageLabel}
            value={locale}
            onChange={(event) => setLocale(event.currentTarget.value === 'tr' ? 'tr' : 'en')}
          >
            <option value="tr" lang="tr">
              {turkish}
            </option>
            <option value="en" lang="en">
              {english}
            </option>
          </select>
        </label>
        {actions.length > 0 && (
          <div className="app-shell__actions">
            <Toolbar
              label={toolbarLabel}
              moreLabel={more}
              primaryActions={actions}
              additionalActions={[]}
            />
          </div>
        )}
      </header>
      {compact ? (
        <Dialog
          title={labels.navigation}
          placement="inline-start"
          closeLabel={close}
          isOpen={sidebarOpen}
          onOpenChange={setSidebarOpen}
        >
          {navigation}
        </Dialog>
      ) : (
        <div className="app-shell__sidebar">{navigation}</div>
      )}
      <main className="app-shell__main" id="main-content" tabIndex={-1}>
        {children}
      </main>
      <InspectorPanel
        title={inspector}
        mode={wide ? 'persistent' : 'sheet'}
        closeLabel={close}
        sheet={{ isOpen: inspectorOpen, onOpenChange: setInspectorOpen }}
      >
        <p className="app-shell__inspector-context">
          {routeLabels[currentRoute]}
          {moduleId && <span>{moduleStatus[moduleAccess]}</span>}
        </p>
      </InspectorPanel>
    </div>
  );
}
