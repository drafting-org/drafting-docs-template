'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BookOpen,
  ChevronsUpDown,
  ExternalLink,
  FileText,
  Folder,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  Globe,
  Image as ImageIcon,
  LayoutGrid,
  LogOut,
  Menu,
  Moon,
  Search,
  SlidersHorizontal,
  SquarePen,
  Sun,
  X,
} from 'lucide-react';
import type { ShellCounts, SiteSettings } from '@/types/docs';
import type { ShellSyncStatus } from '@/lib/core/github-sync';
import { useTheme } from '@/components/theme/ThemeProvider';
import { BrandMark } from '@/components/ui/BrandMark';
import { SearchModal } from '@/components/ui/SearchModal';

export interface StudioHeaderState {
  breadcrumb: string;
  badge?: string;
  showSearch: boolean;
  headerActions?: ReactNode;
}

interface StudioHeaderContextValue {
  setHeader: (path: string, next: StudioHeaderState) => void;
  updateSettings: (next: SiteSettings) => void;
  updateCounts: (patch: Partial<ShellCounts>) => void;
}

const StudioHeaderContext = createContext<StudioHeaderContextValue | null>(null);

export function StudioPageConfig({
  breadcrumb,
  badge,
  showSearch = true,
  headerActions,
}: {
  breadcrumb: string;
  badge?: string;
  showSearch?: boolean;
  headerActions?: ReactNode;
}) {
  const ctx = useContext(StudioHeaderContext);
  const pathname = usePathname();

  useEffect(() => {
    if (!ctx) return;
    ctx.setHeader(pathname, { breadcrumb, badge, showSearch, headerActions });
  }, [ctx, pathname, breadcrumb, badge, showSearch, headerActions]);

  return null;
}

interface StudioShellProps {
  settings: SiteSettings;
  counts: ShellCounts;
  syncStatus: ShellSyncStatus;
  children: ReactNode;
  breadcrumb?: string;
  badge?: string;
  showSearch?: boolean;
  headerActions?: ReactNode;
}

interface NavItem {
  href: string;
  label: string;
  count?: number;
  icon:
    | 'overview'
    | 'docs'
    | 'folders'
    | 'editor'
    | 'sidebar'
    | 'media'
    | 'commits'
    | 'sync'
    | 'analytics'
    | 'settings';
}

function NavIcon({ kind }: { kind: NavItem['icon'] }) {
  const cls = 'h-[17px] w-[17px] shrink-0';
  switch (kind) {
    case 'overview':
      return <LayoutGrid className={cls} aria-hidden="true" />;
    case 'docs':
      return <FileText className={cls} aria-hidden="true" />;
    case 'folders':
      return <Folder className={cls} aria-hidden="true" />;
    case 'editor':
      return <SquarePen className={cls} aria-hidden="true" />;
    case 'sidebar':
      return <GitFork className={cls} aria-hidden="true" />;
    case 'media':
      return <ImageIcon className={cls} aria-hidden="true" />;
    case 'commits':
      return <GitCommitHorizontal className={cls} aria-hidden="true" />;
    case 'sync':
      return <GitBranch className={cls} aria-hidden="true" />;
    case 'analytics':
      return <Activity className={cls} aria-hidden="true" />;
    case 'settings':
      return <SlidersHorizontal className={cls} aria-hidden="true" />;
  }
}

export const STUDIO_SETTINGS_EVENT = 'studio:settings-updated';
export const STUDIO_SYNC_STATUS_EVENT = 'studio:sync-status-updated';
export const STUDIO_COUNTS_UPDATED_EVENT = 'studio:counts-updated';

export function notifyStudioCountsUpdated(patch?: Partial<ShellCounts>): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent<Partial<ShellCounts> | undefined>(STUDIO_COUNTS_UPDATED_EVENT, { detail: patch }));
}

export function StudioShell({
  settings: initialSettings,
  counts: initialCounts,
  syncStatus: initialSyncStatus,
  children,
}: StudioShellProps) {
  const pathname = usePathname();
  const { theme, toggleTheme } = useTheme();
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const [settings, setSettings] = useState<SiteSettings>(initialSettings);
  const [counts, setCounts] = useState<ShellCounts>(initialCounts);
  const [syncStatus, setSyncStatus] = useState<ShellSyncStatus>(initialSyncStatus);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Sync server-provided settings/counts if layout re-validates via router.refresh()
  useEffect(() => {
    setSettings(initialSettings);
  }, [initialSettings]);

  useEffect(() => {
    setCounts(initialCounts);
  }, [initialCounts]);

  useEffect(() => {
    setSyncStatus(initialSyncStatus);
  }, [initialSyncStatus]);

  // Listen for live settings & sync status updates dispatched by Settings or GitHub Sync pages
  useEffect(() => {
    const onSettingsUpdated = (event: Event) => {
      const detail = (event as CustomEvent<Partial<SiteSettings>>).detail;
      if (!detail) return;
      setSettings((prev) => ({ ...prev, ...detail }));
    };
    const onSyncStatusUpdated = (event: Event) => {
      const detail = (event as CustomEvent<ShellSyncStatus>).detail;
      if (!detail) return;
      setSyncStatus(detail);
    };
    const refreshCounts = async () => {
      try {
        const res = await fetch('/api/sync?mode=counts', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as { counts?: ShellCounts };
        if (data.counts) setCounts(data.counts);
      } catch {
        // Ignore transient network errors
      }
    };
    const onCountsUpdated = (event: Event) => {
      const detail = (event as CustomEvent<Partial<ShellCounts> | undefined>).detail;
      if (detail) {
        setCounts((prev) => ({ ...prev, ...detail }));
      }
      void refreshCounts();
    };
    window.addEventListener(STUDIO_SETTINGS_EVENT, onSettingsUpdated);
    window.addEventListener(STUDIO_SYNC_STATUS_EVENT, onSyncStatusUpdated);
    window.addEventListener(STUDIO_COUNTS_UPDATED_EVENT, onCountsUpdated);
    const pollId = window.setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const [statusRes] = await Promise.all([
          fetch('/api/sync?mode=status', { cache: 'no-store' }),
          refreshCounts(),
        ]);
        if (!statusRes.ok) return;
        const data = (await statusRes.json()) as { status?: ShellSyncStatus };
        if (data.status) setSyncStatus(data.status);
      } catch {
        // Ignore transient network errors
      }
    }, 45_000);
    return () => {
      window.removeEventListener(STUDIO_SETTINGS_EVENT, onSettingsUpdated);
      window.removeEventListener(STUDIO_SYNC_STATUS_EVENT, onSyncStatusUpdated);
      window.removeEventListener(STUDIO_COUNTS_UPDATED_EVENT, onCountsUpdated);
      window.clearInterval(pollId);
    };
  }, []);

  // Reset right-side scroll cleanly on route change without moving the sidebar
  useEffect(() => {
    setMobileMenuOpen(false);
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [pathname]);

  // Keyboard shortcuts
  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  const setHeader = useCallback((_path: string, _next: StudioHeaderState) => {
    // Right-side sections own their own headers; kept for API compatibility with StudioPageConfig.
  }, []);

  const updateSettings = useCallback((next: SiteSettings) => {
    setSettings(next);
  }, []);

  const updateCounts = useCallback((patch: Partial<ShellCounts>) => {
    setCounts((prev) => ({ ...prev, ...patch }));
  }, []);

  const contextValue = useMemo<StudioHeaderContextValue>(
    () => ({ setHeader, updateSettings, updateCounts }),
    [setHeader, updateSettings, updateCounts]
  );

  const workspaceNav: NavItem[] = useMemo(
    () => [
      { href: '/dashboard', label: 'Overview', icon: 'overview' },
      { href: '/documents', label: 'Documents', count: counts.docs, icon: 'docs' },
      { href: '/folders', label: 'Folders', count: counts.folders, icon: 'folders' },
      { href: '/editor', label: 'Editor', icon: 'editor' },
      { href: '/sidebar', label: 'Sidebar', icon: 'sidebar' },
      { href: '/media', label: 'Media', count: counts.media, icon: 'media' },
    ],
    [counts.docs, counts.folders, counts.media]
  );

  const repoNav: NavItem[] = useMemo(
    () => [
      { href: '/sync', label: 'GitHub App & Sync', icon: 'sync' },
      { href: '/commits', label: 'Commits & PRs', count: counts.commits, icon: 'commits' },
      { href: '/analytics', label: 'Analytics', icon: 'analytics' },
      { href: '/settings', label: 'Site Settings', icon: 'settings' },
    ],
    [counts.commits]
  );

  const isActive = (href: string): boolean => {
    if (href === '/dashboard') return pathname === '/dashboard';
    if (href === '/sync') {
      return pathname === '/sync' || pathname.startsWith('/sync/') || pathname === '/admin';
    }
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  const repoUrl = `https://github.com/${settings.repository}`;

  const renderRailContent = () => (
    <div className="flex min-h-full flex-col justify-between">
      <div className="flex flex-col gap-6 p-4">
        {/* Brand & Workspace Switcher */}
        <Link
          href="/"
          prefetch
          className="flex items-center justify-between gap-2 rounded-[14px] border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 transition-colors hover:border-[#9CA3AF]/70 dark:border-[#27272A] dark:bg-[#16161A] dark:hover:border-[#52525B]"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <BrandMark
              preset={settings.logoPreset}
              customLogoUrl={settings.customLogoDataUrl}
              alt={settings.siteName}
            />
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-[14px] font-bold leading-[18px] text-[#1D1F20] dark:text-[#F4F4F5]">
                {settings.siteName}
              </span>
              <span className="truncate font-mono text-[11px] font-medium leading-[15px] text-[#404041] dark:text-[#A1A1AA]">
                {settings.domain}
              </span>
            </div>
          </div>
          <ChevronsUpDown
            className="h-4 w-4 shrink-0 text-[#404041] dark:text-[#A1A1AA]"
            aria-hidden="true"
          />
        </Link>

        {/* Sidebar Search Bar */}
        <button
          type="button"
          onClick={() => {
            setMobileMenuOpen(false);
            setSearchOpen(true);
          }}
          aria-label="Search documentation files"
          className="flex h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-[10px] border border-[#E5E7EB] bg-[#F9FAFB] px-3 text-[13px] font-medium text-[#404041] transition-colors hover:border-[#F38020] hover:bg-white hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#16161A] dark:text-[#A1A1AA] dark:hover:border-[#F38020] dark:hover:bg-[#18181B] dark:hover:text-[#F4F4F5]"
        >
          <span className="flex min-w-0 items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#404041] dark:text-[#A1A1AA]" aria-hidden="true" />
            <span className="truncate">Search admin...</span>
          </span>
          <kbd className="shrink-0 rounded border border-[#E5E7EB] bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#404041] dark:border-[#27272A] dark:bg-[#0C0C0F] dark:text-[#A1A1AA]">
            ⌘K
          </kbd>
        </button>

        {/* Workspace Nav */}
        <div className="flex flex-col gap-1">
          <span className="px-2.5 pb-1 text-[11px] font-bold uppercase tracking-[0.06em] text-[#404041] dark:text-[#71717A]">
            Workspace
          </span>
          <nav aria-label="Workspace navigation" className="flex flex-col gap-0.5">
            {workspaceNav.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex h-9 items-center justify-between rounded-[10px] px-2.5 text-[13px] transition-colors duration-150 ${
                    active
                      ? 'bg-[#F38020] font-semibold text-[#1D1F20] shadow-xs'
                      : 'font-semibold text-[#404041] hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#16161A] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5 whitespace-nowrap">
                    <NavIcon kind={item.icon} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' ? (
                    <span
                      className={`text-[12px] font-bold tabular-nums ${
                        active ? 'text-[#1D1F20]' : 'text-[#404041] dark:text-[#A1A1AA]'
                      }`}
                    >
                      {item.count}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Repository Nav */}
        <div className="flex flex-col gap-1">
          <span className="px-2.5 pb-1 text-[11px] font-bold uppercase tracking-[0.06em] text-[#404041] dark:text-[#71717A]">
            Repository
          </span>
          <nav aria-label="Repository navigation" className="flex flex-col gap-0.5">
            {repoNav.map((item) => {
              const active = isActive(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`flex h-9 items-center justify-between rounded-[10px] px-2.5 text-[13px] transition-colors duration-150 ${
                    active
                      ? 'bg-[#F38020] font-semibold text-[#1D1F20] shadow-xs'
                      : 'font-semibold text-[#404041] hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#16161A] dark:hover:text-[#F4F4F5]'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5 whitespace-nowrap">
                    <NavIcon kind={item.icon} />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.count === 'number' ? (
                    <span
                      className={`text-[12px] font-bold tabular-nums ${
                        active ? 'text-[#1D1F20]' : 'text-[#404041] dark:text-[#A1A1AA]'
                      }`}
                    >
                      {item.count}
                    </span>
                  ) : null}
                </Link>
              );
            })}
          </nav>
        </div>

        {/* Docs Site Nav */}
        <div className="flex flex-col gap-1">
          <span className="px-2.5 pb-1 text-[11px] font-bold uppercase tracking-[0.06em] text-[#404041] dark:text-[#71717A]">
            Docs Site
          </span>
          <nav aria-label="Public docs links" className="flex flex-col gap-0.5">
            <Link
              href="/docs"
              prefetch
              className="flex h-9 items-center justify-between rounded-[10px] px-2.5 text-[13px] font-semibold text-[#404041] transition-colors duration-150 hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#16161A] dark:hover:text-[#F4F4F5]"
            >
              <span className="flex items-center gap-2.5 whitespace-nowrap">
                <BookOpen className="h-[17px] w-[17px] shrink-0" aria-hidden="true" />
                <span>Docs Reader</span>
              </span>
              <ExternalLink
                className="h-3.5 w-3.5 shrink-0 text-[#404041] dark:text-[#71717A]"
                aria-hidden="true"
              />
            </Link>
            <Link
              href="/"
              prefetch
              className="flex h-9 items-center justify-between rounded-[10px] px-2.5 text-[13px] font-semibold text-[#404041] transition-colors duration-150 hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#16161A] dark:hover:text-[#F4F4F5]"
            >
              <span className="flex items-center gap-2.5 whitespace-nowrap">
                <Globe className="h-[17px] w-[17px] shrink-0" aria-hidden="true" />
                <span>Docs Landing</span>
              </span>
              <ExternalLink
                className="h-3.5 w-3.5 shrink-0 text-[#404041] dark:text-[#71717A]"
                aria-hidden="true"
              />
            </Link>
          </nav>
        </div>
      </div>

      {/* Rail Footer */}
      <div className="mt-auto flex flex-col gap-2.5 border-t border-[#E5E7EB] p-4 dark:border-[#27272A]">
        {/* Theme Switch & GitHub Repo Controls */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={toggleTheme}
            data-testid="theme-toggle"
            aria-label="Toggle color theme"
            aria-pressed={theme === 'dark'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 text-[12px] font-bold text-[#1D1F20] transition-colors hover:border-[#F38020] hover:bg-white active:scale-[0.98] dark:border-[#27272A] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:hover:border-[#F38020] dark:hover:bg-[#18181B]"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="h-3.5 w-3.5 shrink-0 text-[#FAAE40]" aria-hidden="true" />
                <span>Light</span>
              </>
            ) : (
              <>
                <Moon className="h-3.5 w-3.5 shrink-0 text-[#404041]" aria-hidden="true" />
                <span>Dark</span>
              </>
            )}
          </button>

          <a
            href={repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="Open GitHub Repository"
            title={`Open ${settings.repository} on GitHub`}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-[#F9FAFB] px-2.5 text-[12px] font-bold text-[#1D1F20] transition-colors hover:border-[#F38020] hover:bg-white active:scale-[0.98] dark:border-[#27272A] dark:bg-[#16161A] dark:text-[#F4F4F5] dark:hover:border-[#F38020] dark:hover:bg-[#18181B]"
          >
            <GitBranch className="h-3.5 w-3.5 shrink-0 text-[#404041] dark:text-[#A1A1AA]" aria-hidden="true" />
            <span>GitHub</span>
            <ExternalLink
              className="h-3 w-3 shrink-0 text-[#404041] dark:text-[#71717A]"
              aria-hidden="true"
            />
          </a>
        </div>

        <Link
          href="/sync"
          prefetch
          title={syncStatus.statusDetail}
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center justify-between gap-2 rounded-[10px] border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-2 transition-colors hover:border-[#404041] dark:border-[#27272A] dark:bg-[#16161A] dark:hover:border-[#52525B]"
        >
          <span className="flex min-w-0 items-center gap-2 text-[12px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
            <GitBranch
              className={`h-3.5 w-3.5 shrink-0 ${
                syncStatus.connectionState === 'connected'
                  ? 'text-[#15803D] dark:text-emerald-400'
                  : syncStatus.appInstalled
                    ? 'text-[#0369A1] dark:text-sky-400'
                    : syncStatus.connectionState === 'not_configured'
                      ? 'text-[#B45309] dark:text-amber-400'
                      : 'text-red-600 dark:text-red-400'
              }`}
              aria-hidden="true"
            />
            <span className="truncate">
              {syncStatus.appSlug ? `@${syncStatus.appSlug}` : 'GitHub'}
            </span>
          </span>
          <span
            className={`inline-flex shrink-0 items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${
              syncStatus.connectionState === 'connected'
                ? 'bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300'
                : syncStatus.appInstalled
                  ? 'bg-[#E0F2FE] text-[#0C4A6E] dark:bg-sky-500/20 dark:text-sky-300'
                  : syncStatus.connectionState === 'not_configured'
                    ? 'bg-[#FEF3C7] text-[#78350F] dark:bg-amber-500/20 dark:text-amber-300'
                    : 'bg-red-100 text-red-900 dark:bg-red-500/20 dark:text-red-300'
            }`}
          >
            {syncStatus.connectionState === 'connected'
              ? 'Connected'
              : syncStatus.appInstalled
                ? 'Installed'
                : syncStatus.connectionState === 'not_configured'
                  ? 'Not Set'
                  : 'Error'}
          </span>
        </Link>

        <div className="flex items-center justify-between gap-2 px-0.5 pt-0.5">
          <div className="flex min-w-0 items-center gap-2.5">
            {syncStatus.oauthUserAvatarUrl ? (
              <img
                src={syncStatus.oauthUserAvatarUrl}
                alt={syncStatus.oauthUserName || syncStatus.oauthUserLogin || 'Admin'}
                referrerPolicy="no-referrer"
                className="h-8 w-8 shrink-0 rounded-full border border-[#E5E7EB] object-cover dark:border-[#27272A]"
              />
            ) : (
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F38020] text-[12px] font-bold text-[#1D1F20]">
                {(syncStatus.oauthUserName || syncStatus.oauthUserLogin || 'AD')
                  .slice(0, 2)
                  .toUpperCase()}
              </span>
            )}
            <div className="flex min-w-0 flex-col">
              <span className="truncate text-[13px] font-semibold leading-[18px] text-[#1D1F20] dark:text-[#F4F4F5]">
                {syncStatus.oauthUserName || syncStatus.oauthUserLogin || 'Admin'}
              </span>
              <span className="truncate text-[12px] font-medium leading-[16px] text-[#404041] dark:text-[#A1A1AA]">
                {syncStatus.oauthUserLogin ? `@${syncStatus.oauthUserLogin}` : 'Connect GitHub'}
              </span>
            </div>
          </div>
          <Link
            href="/"
            aria-label="Back to landing page"
            title="Back to landing page"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] text-[#404041] transition-colors hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#16161A] dark:hover:text-[#F4F4F5]"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <StudioHeaderContext.Provider value={contextValue}>
      {/* Viewport-locked shell: sidebar stays identical & stationary across every admin page */}
      <div className="flex h-dvh w-full overflow-hidden bg-[#F9FAFB] dark:bg-[#09090B]">
        {/* Stationary Desktop Sidebar */}
        <aside
          aria-label="Admin sidebar"
          className="studio-scroll hidden h-full w-64 shrink-0 flex-col overflow-y-auto overscroll-contain border-r border-[#E5E7EB] bg-white lg:flex dark:border-[#27272A] dark:bg-[#0C0C0F]"
        >
          {renderRailContent()}
        </aside>

        {/* Mobile Slide-Over Drawer */}
        {mobileMenuOpen ? (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
              onClick={() => setMobileMenuOpen(false)}
              aria-hidden="true"
            />
            <aside className="studio-scroll relative z-10 flex h-full w-64 flex-col overflow-y-auto border-r border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#0C0C0F]">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="absolute right-3 top-3 z-10 inline-flex h-8 w-8 items-center justify-center rounded-[10px] text-[#404041] hover:bg-[#F9FAFB] dark:text-[#A1A1AA] dark:hover:bg-[#18181B]"
              >
                <X className="h-4 w-4" />
              </button>
              {renderRailContent()}
            </aside>
          </div>
        ) : null}

        {/* Right Workspace Column — owned entirely by the active section */}
        <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
          {/* Mobile-only navigation trigger bar */}
          <div className="z-30 flex h-12 shrink-0 items-center justify-between gap-3 border-b border-[#E5E7EB] bg-white px-4 lg:hidden dark:border-[#27272A] dark:bg-[#0C0C0F]">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                aria-label="Open navigation menu"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] text-[#404041] dark:border-[#27272A] dark:text-[#A1A1AA]"
              >
                <Menu className="h-4 w-4" />
              </button>
              <span className="truncate text-[14px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                {settings.siteName}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search documentation files"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] text-[#404041] dark:border-[#27272A] dark:bg-[#16161A] dark:text-[#A1A1AA]"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Independently Scrollable Right Content Viewport */}
          <main
            id="studio-main-scroll"
            ref={mainScrollRef}
            className="studio-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain"
          >
            <div className="mx-auto flex w-full max-w-7xl flex-col px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
              {children}
            </div>
          </main>
        </div>

        <SearchModal open={searchOpen} onClose={() => setSearchOpen(false)} targetBase="/editor" />
      </div>
    </StudioHeaderContext.Provider>
  );
}
