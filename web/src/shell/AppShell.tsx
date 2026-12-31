import { useEffect, useState, type ReactNode } from 'react';
import { setLocale, useLocale } from '../i18n/locale';
import { useText, useTranslate } from '../i18n/useText';
import { Dialog } from '../kit/Dialog/Dialog';
import { Button } from '../kit/Button/Button';
import { Icon } from '../kit/Icon/Icon';
import { Popover } from '../kit/Popover/Popover';
import { SelectField } from '../kit/SelectField/SelectField';
import { Toolbar, type ToolbarAction } from '../kit/Toolbar/Toolbar';
import { AccountMenu } from './AccountMenu';
import { BrandSymbol } from './BrandSymbol';
import { PrimaryActionProvider } from './PrimaryAction';
import { useWorkspaceName } from '../workspace/WorkspaceProvider';
import { useNavAccess, type NavEntryAccess } from './navAccess';
import { navIcon } from './navIcons';
import { currentNavTarget, type NavTarget } from './navCurrent';
import { NAV_GROUPS, screenHash, type AppRoute, type NavEntry } from './navigation';
import { useHashLocation } from './routes';
import { useTheme, type ThemeChoice } from './ThemeProvider';
import { useNavGroups } from './useNavGroups';
import { useShellLayout } from './useShellLayout';
import { useSidebarCollapsed } from './useSidebarCollapsed';
import { TextLink } from '../kit/Elements/Elements';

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
  /** E60: the "back to brew day" strip: above the sidebar, or under the content when the sidebar does not show. */
  returnStrip?: ReactNode;
  /** Controls in the header before the profile button (the notification bell). */
  headerTools?: ReactNode;
}

function entryHash(entry: NavEntry): string {
  return entry.kind === 'route' ? `#${entry.route}` : screenHash(entry.key);
}

function isCurrent(entry: NavEntry, target: NavTarget | null): boolean {
  if (!target) return false;
  if (entry.kind === 'route') return target.kind === 'route' && target.route === entry.route;
  return target.kind === 'screen' && target.key === entry.key;
}

/** The global search entry (E36). The Cmd+K or Ctrl+K shortcut opens it. */
function isSearchEntry(entry: NavEntry): boolean {
  return entry.kind === 'screen' && entry.key === 'E36';
}

function findSearchEntry(): NavEntry | undefined {
  for (const group of NAV_GROUPS) {
    for (const entry of group.entries) {
      if (isSearchEntry(entry)) return entry;
    }
  }
  return undefined;
}

function searchShortcutLabel(): string {
  if (typeof navigator === 'undefined') return 'Ctrl+K';
  const platform = navigator.platform || '';
  const userAgent = navigator.userAgent || '';
  const isMac = /Mac|iPhone|iPad|iPod/i.test(platform) || /Mac|iPhone|iPad|iPod/i.test(userAgent);
  return isMac ? '⌘K' : 'Ctrl+K';
}

function isModalDialogOpen(): boolean {
  if (typeof document === 'undefined') return false;
  return document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]') !== null;
}

/** A window with a side column (the usual sidebar symbol). */
function SidebarSymbol() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.6">
        <rect x="2" y="3.5" width="16" height="13" rx="2.5" />
        <path d="M7.5 3.5v13" />
      </g>
    </svg>
  );
}

function NavLink({
  entry,
  label,
  access,
  current,
  readOnlyLabel,
  shortcut,
  onNavigate,
}: {
  entry: NavEntry;
  label: string;
  access: NavEntryAccess;
  current: boolean;
  readOnlyLabel: string;
  shortcut?: string;
  onNavigate?: () => void;
}) {
  const icon = navIcon(entry);
  return (
    <TextLink
      href={entryHash(entry)}
      aria-current={current ? 'page' : undefined}
      onClick={onNavigate}
    >
      {icon && <Icon name={icon} size={16} />}
      <span className="app-shell__nav-label">{label}</span>
      {access === 'read_only' && <span className="app-shell__nav-mark"> ({readOnlyLabel})</span>}
      {shortcut && (
        <kbd className="app-shell__nav-shortcut" aria-hidden="true">
          {shortcut}
        </kbd>
      )}
    </TextLink>
  );
}

export function AppShell({ labels, children, returnStrip, headerTools }: AppShellProps) {
  const { theme, setTheme } = useTheme();
  const layout = useShellLayout();
  const target = currentNavTarget(useHashLocation());
  const navAccess = useNavAccess();
  const translate = useTranslate();
  const openNavigation = useText('ui.shell.open_navigation');
  const hideNavigation = useText('ui.shell.hide_navigation');
  const showNavigation = useText('ui.shell.show_navigation');
  const close = useText('ui.shell.close');
  const toolbarLabel = useText('ui.shell.actions');
  const more = useText('ui.shell.more');
  const locale = useLocale();
  const languageLabel = useText('ui.shell.language');
  const turkish = useText('ui.shell.language_tr');
  const english = useText('ui.shell.language_en');
  const [previousLayout, setPreviousLayout] = useState(layout);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [primarySlot, setPrimarySlot] = useState<HTMLElement | null>(null);
  const [collapsed, toggleSidebar] = useSidebarCollapsed();
  const navGroups = useNavGroups();
  const workspaceName = useWorkspaceName();
  const profileLabel = useText('ui.shell.profile');
  const searchShortcut = searchShortcutLabel();
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      if (event.key.toLowerCase() !== 'k') return;
      if (sidebarOpen || isModalDialogOpen()) return;
      const searchEntry = findSearchEntry();
      if (!searchEntry) return;
      event.preventDefault();
      window.location.hash = entryHash(searchEntry);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sidebarOpen]);
  if (previousLayout !== layout) {
    setPreviousLayout(layout);
    setSidebarOpen(false);
  }
  const compact = layout === 'compact';
  const sidebarHidden = !compact && collapsed;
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
  // The page fills this slot. It is empty when the page has no primary action. On a narrow screen
  // it comes after the navigation button, so the focus order follows the rows.
  const primaryAction = <div className="app-shell__primary" ref={setPrimarySlot} />;
  const onNavigate = compact ? () => setSidebarOpen(false) : undefined;
  // "Group › Screen" of the current sidebar entry. The page heading already names the screen
  // for assistive technology.
  const currentGroup = NAV_GROUPS.find((group) =>
    group.entries.some((entry) => isCurrent(entry, target)),
  );
  const currentEntry = currentGroup?.entries.find((entry) => isCurrent(entry, target));
  const breadcrumb =
    currentGroup?.label && currentEntry
      ? `${translate(currentGroup.label)} › ${
          currentEntry.kind === 'route'
            ? routeLabels[currentEntry.route]
            : translate(currentEntry.label)
        }`
      : null;
  const navigation = (
    <nav className="app-shell__navigation" aria-label={labels.navigation}>
      {workspaceName && <p className="app-shell__workspace">{workspaceName}</p>}
      {NAV_GROUPS.map((group) => {
        const items = group.entries.flatMap((entry) => {
          const access = navAccess(entry);
          return access === 'hidden' ? [] : [{ entry, access }];
        });
        // A group without a visible entry shows no heading.
        if (items.length === 0) return null;
        const headingId = `app-shell-nav-${group.id}`;
        const listId = `${headingId}-list`;
        const holdsCurrent = items.some(({ entry }) => isCurrent(entry, target));
        const open = !group.label || navGroups.isOpen(group.id, holdsCurrent);
        return (
          <div
            key={group.id}
            className="app-shell__nav-group"
            role={group.label ? 'group' : undefined}
            aria-labelledby={group.label ? headingId : undefined}
          >
            {group.label && (
              <Button
                variant="plain"
                className="app-shell__nav-heading"
                aria-expanded={open}
                aria-controls={listId}
                onPress={() => navGroups.setOpen(group.id, !open)}
              >
                <span id={headingId}>{translate(group.label)}</span>
                <span className="app-shell__nav-chevron" aria-hidden="true" />
              </Button>
            )}
            <div className="app-shell__nav-items" id={listId} hidden={!open}>
              {items.map(({ entry, access }) => (
                <NavLink
                  key={entry.kind === 'route' ? entry.route : entry.key}
                  entry={entry}
                  label={entry.kind === 'route' ? routeLabels[entry.route] : translate(entry.label)}
                  access={access}
                  current={isCurrent(entry, target)}
                  readOnlyLabel={labels.readOnly}
                  shortcut={isSearchEntry(entry) ? searchShortcut : undefined}
                  onNavigate={onNavigate}
                />
              ))}
            </div>
          </div>
        );
      })}
    </nav>
  );

  return (
    <div
      className="app-shell"
      data-layout={layout}
      data-sidebar={sidebarHidden ? 'collapsed' : 'open'}
    >
      <TextLink
        className="app-shell__skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault();
          const content = document.getElementById('main-content');
          content?.focus();
        }}
      >
        {labels.skipToContent}
      </TextLink>
      <header className="app-shell__header">
        <div className="app-shell__start">
          {!compact && (
            <Button
              variant="plain"
              iconOnly
              className="app-shell__sidebar-toggle"
              aria-label={collapsed ? showNavigation : hideNavigation}
              aria-expanded={!collapsed}
              aria-controls="app-shell-sidebar"
              onPress={toggleSidebar}
            >
              <SidebarSymbol />
            </Button>
          )}
          <TextLink className="app-shell__brand" href="#/" aria-label={labels.appName}>
            <BrandSymbol />
            <span className="app-shell__wordmark">{labels.appName}</span>
          </TextLink>
        </div>
        {breadcrumb && (
          <p className="app-shell__breadcrumb" aria-hidden="true">
            {breadcrumb}
          </p>
        )}
        {!compact && primaryAction}
        <div className="app-shell__tools">{headerTools}</div>
        <div className="app-shell__profile">
          <Popover trigger={<Icon name="profile" label={profileLabel} />} label={profileLabel}>
            <div className="app-shell__preference">
              <SelectField
                label={labels.theme}
                value={theme}
                onChange={(value) => setTheme(value as ThemeChoice)}
                options={[
                  { value: 'light', label: labels.light },
                  { value: 'dark', label: labels.dark },
                  { value: 'high-contrast', label: labels.highContrast },
                ]}
              />
            </div>
            <div className="app-shell__preference">
              <SelectField
                label={languageLabel}
                value={locale}
                onChange={(value) => setLocale(value === 'tr' ? 'tr' : 'en')}
                options={[
                  { value: 'tr', label: turkish, lang: 'tr' },
                  { value: 'en', label: english, lang: 'en' },
                ]}
              />
            </div>
            <AccountMenu />
          </Popover>
        </div>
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
        {compact && primaryAction}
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
        <div className="app-shell__sidebar" id="app-shell-sidebar" hidden={collapsed}>
          {!collapsed && returnStrip}
          {navigation}
        </div>
      )}
      <main className="app-shell__main" id="main-content" tabIndex={-1}>
        <PrimaryActionProvider slot={primarySlot}>{children}</PrimaryActionProvider>
        {(compact || sidebarHidden) && returnStrip}
      </main>
    </div>
  );
}
