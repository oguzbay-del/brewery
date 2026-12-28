import { useEffect, useState, type ReactNode } from 'react';
import { setLocale, useLocale } from '../i18n/locale';
import { useText, useTranslate } from '../i18n/useText';
import { Dialog } from '../kit/Dialog/Dialog';
import { Button } from '../kit/Button/Button';
import { Toolbar, type ToolbarAction } from '../kit/Toolbar/Toolbar';
import { BrandSymbol } from './BrandSymbol';
import { useNavAccess, type NavEntryAccess } from './navAccess';
import { currentNavTarget, type NavTarget } from './navCurrent';
import { NAV_GROUPS, screenHash, type AppRoute, type NavEntry } from './navigation';
import { useHashLocation } from './routes';
import { useTheme, type ThemeChoice } from './ThemeProvider';
import { useShellLayout } from './useShellLayout';
import { useSidebarCollapsed } from './useSidebarCollapsed';
import { Label, Option, SelectBox, TextLink } from '../kit/Elements/Elements';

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
  return (
    <TextLink
      href={entryHash(entry)}
      aria-current={current ? 'page' : undefined}
      onClick={onNavigate}
    >
      {label}
      {access === 'read_only' && <span className="app-shell__nav-mark"> ({readOnlyLabel})</span>}
      {shortcut && (
        <kbd className="app-shell__nav-shortcut" aria-hidden="true">
          {shortcut}
        </kbd>
      )}
    </TextLink>
  );
}

export function AppShell({ labels, children, returnStrip }: AppShellProps) {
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
  const [collapsed, toggleSidebar] = useSidebarCollapsed();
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
  const onNavigate = compact ? () => setSidebarOpen(false) : undefined;
  const navigation = (
    <nav className="app-shell__navigation" aria-label={labels.navigation}>
      {NAV_GROUPS.map((group) => {
        const items = group.entries.flatMap((entry) => {
          const access = navAccess(entry);
          return access === 'hidden' ? [] : [{ entry, access }];
        });
        // A group without a visible entry shows no heading.
        if (items.length === 0) return null;
        const headingId = `app-shell-nav-${group.id}`;
        return (
          <div
            key={group.id}
            className="app-shell__nav-group"
            role={group.label ? 'group' : undefined}
            aria-labelledby={group.label ? headingId : undefined}
          >
            {group.label && (
              <p className="app-shell__nav-heading" id={headingId}>
                {translate(group.label)}
              </p>
            )}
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
        <Label className="app-shell__theme-control">
          <span>{labels.theme}</span>
          <SelectBox
            aria-label={labels.theme}
            value={theme}
            onChange={(event) => setTheme(event.currentTarget.value as ThemeChoice)}
          >
            <Option value="light">{labels.light}</Option>
            <Option value="dark">{labels.dark}</Option>
            <Option value="high-contrast">{labels.highContrast}</Option>
          </SelectBox>
        </Label>
        <Label className="app-shell__language-control">
          <span>{languageLabel}</span>
          <SelectBox
            aria-label={languageLabel}
            value={locale}
            onChange={(event) => setLocale(event.currentTarget.value === 'tr' ? 'tr' : 'en')}
          >
            <Option value="tr" lang="tr">
              {turkish}
            </Option>
            <Option value="en" lang="en">
              {english}
            </Option>
          </SelectBox>
        </Label>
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
        <div className="app-shell__sidebar" id="app-shell-sidebar" hidden={collapsed}>
          {!collapsed && returnStrip}
          {navigation}
        </div>
      )}
      <main className="app-shell__main" id="main-content" tabIndex={-1}>
        {children}
        {(compact || sidebarHidden) && returnStrip}
      </main>
    </div>
  );
}
