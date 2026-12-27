'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Copy,
  GitBranch,
  GitCommitHorizontal,
  History,
  Languages,
  LayoutGrid,
  ListTree,
  Moon,
  PanelLeft,
  Search,
  SquarePen,
  Sun,
  Terminal,
  ThumbsDown,
  ThumbsUp,
  Webhook,
} from 'lucide-react';
import type { DocRecord, SidebarConfig, SiteSettings } from '@/types/docs';
import { formatShortDate } from '@/lib/format';
import { resolveDefaultGroupIcon } from '@/lib/core/sidebar-icons';
import { SidebarLucideIcon } from '@/components/docs/SidebarLucideIcon';
import { useTheme } from '@/components/theme/ThemeProvider';
import { BrandMark } from '@/components/ui/BrandMark';
import { MdxRenderer } from '@/components/mdx/MdxRenderer';
import { StatusLabel } from '@/components/ui/StatusLabel';
import { SearchModal } from '@/components/ui/SearchModal';
import { copyTextSafely } from '@/components/ui/clipboard';

const SIDEBAR_ICONS_KEY = 'drafting_sidebar_icons';

interface DocsReaderClientProps {
  doc: DocRecord;
  sidebar: SidebarConfig;
  settings: SiteSettings;
}

function readIconOverrides(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const parsed = JSON.parse(window.localStorage.getItem(SIDEBAR_ICONS_KEY) || '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

const FEEDBACK_STORAGE_KEY = 'drafting_doc_feedback';

function readSavedFeedback(slug: string): 'good' | 'bad' | null {
  if (typeof window === 'undefined') return null;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(FEEDBACK_STORAGE_KEY) || '{}');
    const val = parsed?.[slug];
    return val === 'good' || val === 'bad' ? val : null;
  } catch {
    return null;
  }
}

function saveFeedback(slug: string, value: 'good' | 'bad' | null): void {
  if (typeof window === 'undefined') return;
  try {
    const parsed = JSON.parse(window.localStorage.getItem(FEEDBACK_STORAGE_KEY) || '{}');
    const next = parsed && typeof parsed === 'object' ? { ...parsed } : {};
    if (value === null) {
      delete next[slug];
    } else {
      next[slug] = value;
    }
    window.localStorage.setItem(FEEDBACK_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore restricted storage errors.
  }
}

export function DocsReaderClient({ doc, sidebar, settings }: DocsReaderClientProps) {
  const { theme, toggleTheme } = useTheme();
  const [searchOpen, setSearchOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [scopeOpen, setScopeOpen] = useState(false);
  const [openMenuOpen, setOpenMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const [copiedMd, setCopiedMd] = useState(false);
  const [copiedCli, setCopiedCli] = useState(false);
  const [feedback, setFeedback] = useState<'good' | 'bad' | null>(null);
  const [activeHeadingId, setActiveHeadingId] = useState<string>(doc.headings[0]?.id ?? '');
  const [iconOverrides, setIconOverrides] = useState<Record<string, string>>({});

  const scopeRef = useRef<HTMLDivElement>(null);
  const openMenuRef = useRef<HTMLDivElement>(null);
  const langMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFeedback(readSavedFeedback(doc.slug));
  }, [doc.slug]);

  // Expanded sidebar groups: default to first 2 groups + whichever contains the active page
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(() => {
    const map: Record<string, boolean> = {};
    sidebar.groups.forEach((group, idx) => {
      const hasActive = group.items.some((item) => item.slug === doc.slug);
      map[group.id] = idx < 2 || hasActive;
    });
    return map;
  });

  useEffect(() => {
    setIconOverrides(readIconOverrides());
    const handleStorage = (event: StorageEvent) => {
      if (event.key === SIDEBAR_ICONS_KEY) {
        setIconOverrides(readIconOverrides());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (event.key === 'Escape') {
        setScopeOpen(false);
        setOpenMenuOpen(false);
        setLangMenuOpen(false);
      }
    };
    const handleClick = (event: MouseEvent) => {
      if (scopeRef.current && !scopeRef.current.contains(event.target as Node)) {
        setScopeOpen(false);
      }
      if (openMenuRef.current && !openMenuRef.current.contains(event.target as Node)) {
        setOpenMenuOpen(false);
      }
      if (langMenuRef.current && !langMenuRef.current.contains(event.target as Node)) {
        setLangMenuOpen(false);
      }
    };
    window.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handleClick);
    return () => {
      window.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handleClick);
    };
  }, []);

  useEffect(() => {
    if (doc.headings.length === 0) return;
    setActiveHeadingId(doc.headings[0].id);
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.find((entry) => entry.isIntersecting);
        if (visible?.target.id) {
          setActiveHeadingId(visible.target.id);
        }
      },
      { rootMargin: '-80px 0px -65% 0px', threshold: 0.1 }
    );
    doc.headings.forEach((heading) => {
      const el = document.getElementById(heading.id);
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [doc.headings]);

  const flatItems = useMemo(
    () => sidebar.groups.flatMap((group) => group.items),
    [sidebar.groups]
  );
  const currentIndex = flatItems.findIndex((item) => item.slug === doc.slug);
  const prevItem = currentIndex > 0 ? flatItems[currentIndex - 1] : null;
  const nextItem =
    currentIndex >= 0 && currentIndex < flatItems.length - 1 ? flatItems[currentIndex + 1] : null;

  // Resolve real scope links from sidebar groups
  const findGroupFirstSlug = (matcher: (id: string) => boolean, fallbackSlug: string) => {
    const group = sidebar.groups.find((g) => matcher(g.id.toLowerCase()));
    return group?.items[0]?.slug ? `/docs/${group.items[0].slug}` : fallbackSlug;
  };

  const apiHref = findGroupFirstSlug((id) => id.includes('api'), '/docs');
  const cliHref = findGroupFirstSlug(
    (id) => id.includes('cli') || id.includes('sdk'),
    '/docs'
  );
  const changelogHref = findGroupFirstSlug((id) => id.includes('change'), '/docs');
  const repoUrl = `https://github.com/${settings.repository}`;

  const toggleGroup = (id: string) => {
    setExpandedGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleCopyMarkdown = async () => {
    await copyTextSafely(doc.content);
    setCopiedMd(true);
    window.setTimeout(() => setCopiedMd(false), 1800);
  };

  const handleCopyCli = async () => {
    await copyTextSafely('npx skills add drafting-docs/cli');
    setCopiedCli(true);
    window.setTimeout(() => setCopiedCli(false), 1800);
  };

  const handleFeedback = (choice: 'good' | 'bad') => {
    const next = feedback === choice ? null : choice;
    setFeedback(next);
    saveFeedback(doc.slug, next);
  };

  const activeGroupId = sidebar.groups.find((g) =>
    g.items.some((i) => i.slug === doc.slug)
  )?.id;

  return (
    <div className="flex min-h-screen flex-col bg-white text-[#1D1F20] lg:flex-row dark:bg-[#09090B] dark:text-[#F4F4F5]">
      {/* Left Documentation Sidebar */}
      {!sidebarCollapsed ? (
        <aside className="flex w-full shrink-0 flex-col border-b border-[#E5E7EB] bg-[#F9FAFB] lg:w-64 lg:border-b-0 lg:border-r dark:border-[#27272A] dark:bg-[#0C0C0F]">
          <div className="sticky top-0 flex max-h-screen flex-col gap-4 overflow-y-auto p-4">
            {/* Brand Header */}
            <div className="flex items-center justify-between gap-2">
              <Link href="/" className="group flex min-w-0 items-center gap-2">
                <span className="transition-transform duration-150 group-hover:scale-105">
                  <BrandMark
                    preset={settings.logoPreset}
                    customLogoUrl={settings.customLogoDataUrl}
                    alt={settings.siteName}
                  />
                </span>
                <span className="truncate font-display text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                  {settings.siteName}
                </span>
              </Link>
              <button
                type="button"
                onClick={() => setSidebarCollapsed(true)}
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                className="inline-flex cursor-pointer rounded-md p-1.5 text-[#404041] transition-colors hover:bg-[#E5E7EB]/60 hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#F4F4F5]"
              >
                <PanelLeft className="h-[18px] w-[18px]" aria-hidden="true" />
              </button>
            </div>

            {/* Scope Selector Dropdown */}
            <div ref={scopeRef} className="relative">
              <button
                type="button"
                onClick={() => setScopeOpen((open) => !open)}
                aria-haspopup="listbox"
                aria-expanded={scopeOpen}
                className="flex w-full items-center justify-between gap-2 rounded-[10px] border border-[#E5E7EB] bg-white px-3 py-2 text-left transition-colors hover:border-[#404041]/50 dark:border-[#27272A] dark:bg-[#111114] dark:hover:border-[#52525B]"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <BookOpen className="h-4 w-4 shrink-0 text-[#D96B10]" aria-hidden="true" />
                  <span className="truncate text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                    Documentation
                  </span>
                  <span className="shrink-0 rounded border border-[#E5E7EB] bg-[#F9FAFB] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#404041] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA]">
                    v2.4
                  </span>
                </span>
                <ChevronDown
                  className={`h-4 w-4 shrink-0 text-[#404041] transition-transform duration-150 dark:text-[#A1A1AA] ${
                    scopeOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {scopeOpen ? (
                <div
                  role="listbox"
                  className="absolute left-0 right-0 top-full z-30 mt-1.5 flex flex-col gap-0.5 rounded-[12px] border border-[#E5E7EB] bg-white p-1.5 shadow-lg dark:border-[#27272A] dark:bg-[#111114]"
                >
                  <Link
                    href="/docs"
                    onClick={() => setScopeOpen(false)}
                    className="flex items-center justify-between gap-2 rounded-lg bg-[#F38020]/15 px-2.5 py-2 text-[#1D1F20] dark:text-[#F4F4F5]"
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <BookOpen className="h-4 w-4 shrink-0 text-[#D96B10]" aria-hidden="true" />
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-[13px] font-semibold">Documentation</span>
                        <span className="truncate text-[12px] text-[#404041] dark:text-[#A1A1AA]">
                          Guides, concepts &amp; setup
                        </span>
                      </span>
                    </span>
                    <Check className="h-3.5 w-3.5 shrink-0 text-[#D96B10]" aria-hidden="true" />
                  </Link>
                  <Link
                    href={apiHref}
                    onClick={() => setScopeOpen(false)}
                    className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[#1D1F20] transition-colors hover:bg-[#F9FAFB] dark:text-[#F4F4F5] dark:hover:bg-[#18181B]"
                  >
                    <Code2 className="h-4 w-4 shrink-0 text-[#404041] dark:text-[#A1A1AA]" aria-hidden="true" />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-[13px] font-semibold">API Reference</span>
                      <span className="truncate text-[12px] text-[#404041] dark:text-[#A1A1AA]">
                        REST endpoints &amp; schemas
                      </span>
                    </span>
                  </Link>
                  <Link
                    href={cliHref}
                    onClick={() => setScopeOpen(false)}
                    className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[#1D1F20] transition-colors hover:bg-[#F9FAFB] dark:text-[#F4F4F5] dark:hover:bg-[#18181B]"
                  >
                    <Terminal className="h-4 w-4 shrink-0 text-[#404041] dark:text-[#A1A1AA]" aria-hidden="true" />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-[13px] font-semibold">CLI &amp; SDK</span>
                      <span className="truncate text-[12px] text-[#404041] dark:text-[#A1A1AA]">
                        Commands, flags &amp; tooling
                      </span>
                    </span>
                  </Link>
                  <Link
                    href={changelogHref}
                    onClick={() => setScopeOpen(false)}
                    className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[#1D1F20] transition-colors hover:bg-[#F9FAFB] dark:text-[#F4F4F5] dark:hover:bg-[#18181B]"
                  >
                    <History className="h-4 w-4 shrink-0 text-[#404041] dark:text-[#A1A1AA]" aria-hidden="true" />
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-[13px] font-semibold">Changelog</span>
                      <span className="truncate text-[12px] text-[#404041] dark:text-[#A1A1AA]">
                        Releases &amp; migration notes
                      </span>
                    </span>
                  </Link>
                </div>
              ) : null}
            </div>

            {/* Search Trigger */}
            {settings.enableSearch ? (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                className="flex w-full items-center justify-between gap-2 rounded-[10px] border border-[#E5E7EB] bg-white px-3 py-1.5 text-[#404041] transition-colors hover:border-[#9CA3AF] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA] dark:hover:border-[#52525B] dark:hover:text-[#F4F4F5]"
              >
                <span className="flex items-center gap-2">
                  <Search className="h-[15px] w-[15px] shrink-0" aria-hidden="true" />
                  <span className="text-[13px] font-medium">Search</span>
                </span>
                <kbd className="rounded border border-[#E5E7EB] bg-[#F9FAFB] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-[#404041] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA]">
                  ⌘K
                </kbd>
              </button>
            ) : null}

            {/* Collapsible Navigation Tree */}
            <nav aria-label="Documentation navigation" className="flex flex-col gap-1.5 pt-1">
              {sidebar.groups.map((group) => {
                const isExpanded = expandedGroups[group.id] ?? false;
                const isActiveGroup = group.id === activeGroupId;
                const groupIconName =
                  iconOverrides[`group:${group.id}`] ||
                  resolveDefaultGroupIcon(group.id, group.icon);

                return (
                  <div key={group.id} className="pt-0.5">
                    <button
                      type="button"
                      onClick={() => toggleGroup(group.id)}
                      aria-expanded={isExpanded}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-white dark:hover:bg-[#18181B] ${
                        isActiveGroup
                          ? 'text-[#1D1F20] dark:text-[#F4F4F5]'
                          : 'text-[#404041] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <SidebarLucideIcon
                          name={groupIconName}
                          fallback="folder"
                          className={`h-4 w-4 shrink-0 ${
                            isActiveGroup
                              ? 'text-[#D96B10] dark:text-[#FDBA74]'
                              : 'text-[#404041] dark:text-[#A1A1AA]'
                          }`}
                        />
                        <span className="truncate text-[13px] font-semibold">{group.title}</span>
                      </span>
                      <ChevronRight
                        className={`h-3.5 w-3.5 shrink-0 text-[#6B7280] transition-transform duration-150 ${
                          isExpanded ? 'rotate-90' : ''
                        }`}
                        aria-hidden="true"
                      />
                    </button>

                    {isExpanded ? (
                      <div className="ml-2.5 mt-0.5 flex flex-col gap-0.5 border-l border-[#E5E7EB] pl-3.5 dark:border-[#27272A]">
                        {group.items.map((item) => {
                          const active = item.slug === doc.slug;
                          return (
                            <Link
                              key={item.slug}
                              href={`/docs/${item.slug}`}
                              className={`flex items-center rounded-lg px-2.5 py-1.5 text-[13px] transition-colors ${
                                active
                                  ? 'bg-[#F38020]/15 font-semibold text-[#1D1F20] dark:text-[#F4F4F5]'
                                  : 'font-medium text-[#404041] hover:bg-white hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#F4F4F5]'
                              }`}
                            >
                              <span className="truncate">{item.label}</span>
                            </Link>
                          );
                        })}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </nav>
          </div>
        </aside>
      ) : null}

      {/* Main Documentation Surface */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Utility Header */}
        <header className="flex w-full items-center justify-between gap-2 border-b border-[#E5E7EB]/70 px-6 py-3 dark:border-[#27272A]">
          <div className="flex items-center gap-2">
            {sidebarCollapsed ? (
              <button
                type="button"
                onClick={() => setSidebarCollapsed(false)}
                aria-label="Expand sidebar"
                title="Expand sidebar"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#404041] transition-colors hover:border-[#F38020] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
              >
                <PanelLeft className="h-4 w-4" aria-hidden="true" />
              </button>
            ) : null}
          </div>

          <div className="flex items-center gap-2">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#F38020]/40 bg-[#F38020]/10 px-3.5 py-1.5 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] hover:bg-[#F38020]/20 dark:border-[#F38020]/45 dark:bg-[#F38020]/15 dark:text-[#F4F4F5] dark:hover:bg-[#F38020]/25"
            >
              <LayoutGrid className="h-3.5 w-3.5 text-[#D96B10] dark:text-[#FDBA74]" aria-hidden="true" />
              <span>Admin Panel</span>
            </Link>

            <div ref={langMenuRef} className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setLangMenuOpen((open) => !open)}
                aria-haspopup="menu"
                aria-expanded={langMenuOpen}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-[#404041] transition-colors hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#F4F4F5]"
              >
                <Languages className="h-4 w-4" aria-hidden="true" />
                <span>English</span>
                <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              {langMenuOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 top-full z-30 mt-1.5 w-48 rounded-[12px] border border-[#E5E7EB] bg-white p-1.5 shadow-lg dark:border-[#27272A] dark:bg-[#111114]"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => setLangMenuOpen(false)}
                    className="flex w-full cursor-pointer items-center justify-between rounded-lg bg-[#F38020]/15 px-2.5 py-1.5 text-left text-[12px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]"
                  >
                    <span>English (Default)</span>
                    <Check className="h-3.5 w-3.5 text-[#D96B10]" aria-hidden="true" />
                  </button>
                  <Link
                    href="/settings"
                    role="menuitem"
                    onClick={() => setLangMenuOpen(false)}
                    className="mt-0.5 flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-[12px] font-medium text-[#404041] transition-colors hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#F4F4F5]"
                  >
                    <span>Site &amp; Reader Settings</span>
                    <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </Link>
                </div>
              ) : null}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              data-testid="theme-toggle"
              aria-label="Toggle Light/Dark Mode"
              aria-pressed={theme === 'dark'}
              title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E5E7EB] bg-white text-[#404041] transition-colors hover:border-[#F38020] hover:bg-[#F9FAFB] hover:text-[#1D1F20] active:scale-95 dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA] dark:hover:border-[#F38020] dark:hover:bg-[#18181B] dark:hover:text-[#F4F4F5]"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            <a
              href={repoUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="GitHub Repository"
              title="View on GitHub"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#404041] transition-colors hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#F4F4F5]"
            >
              <GitBranch className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </header>

        {/* Main Article + Right TOC Grid */}
        <div className="mx-auto grid w-full max-w-5xl grid-cols-1 items-start gap-8 px-6 py-8 lg:grid-cols-[minmax(0,1fr)_220px] lg:px-8">
          <main className="flex min-w-0 max-w-3xl flex-col gap-6">
            {/* Title & Subtitle */}
            <div className="flex flex-col gap-2">
              <div className="flex flex-wrap items-center gap-2 text-[12px] text-[#6B7280] dark:text-[#A1A1AA]">
                <StatusLabel status={doc.frontmatter.status} />
                <span aria-hidden="true">·</span>
                <span>{doc.frontmatter.author}</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">{doc.metrics.readingMinutes} min read</span>
              </div>
              <h1 className="font-display text-[36px] font-bold leading-[42px] tracking-[-0.5px] text-balance text-[#1D1F20] dark:text-[#F4F4F5]">
                {doc.frontmatter.title}
              </h1>
              {doc.frontmatter.description ? (
                <p className="text-[18px] font-normal leading-[26px] text-pretty text-[#404041] dark:text-[#A1A1AA]">
                  {doc.frontmatter.description}
                </p>
              ) : null}
            </div>

            {/* Action Buttons Row */}
            <div className="relative flex flex-wrap items-center gap-2">
              {settings.enableCopyMarkdown !== false ? (
                <button
                  type="button"
                  onClick={() => void handleCopyMarkdown()}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-1.5 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:bg-[#E5E7EB]/60 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5] dark:hover:bg-[#27272A]"
                >
                  {copiedMd ? (
                    <Check className="h-[15px] w-[15px] text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-[15px] w-[15px] text-[#404041] dark:text-[#A1A1AA]" />
                  )}
                  <span>{copiedMd ? 'Copied!' : 'Copy Markdown'}</span>
                </button>
              ) : null}

              <div ref={openMenuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setOpenMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={openMenuOpen}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#E5E7EB] bg-[#F9FAFB] px-3 py-1.5 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:bg-[#E5E7EB]/60 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5] dark:hover:bg-[#27272A]"
                >
                  <span>Open</span>
                  <ChevronDown className="h-4 w-4 text-[#404041] dark:text-[#A1A1AA]" />
                </button>
                {openMenuOpen ? (
                  <div
                    role="menu"
                    className="absolute left-0 top-full z-20 mt-1.5 w-52 rounded-[12px] border border-[#E5E7EB] bg-white py-1 shadow-lg dark:border-[#27272A] dark:bg-[#111114]"
                  >
                    <Link
                      href={`/editor/${doc.slug}`}
                      onClick={() => setOpenMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 text-[13px] font-medium text-[#1D1F20] hover:bg-[#F9FAFB] dark:text-[#F4F4F5] dark:hover:bg-[#18181B]"
                    >
                      <SquarePen className="h-4 w-4 text-[#404041] dark:text-[#A1A1AA]" />
                      <span>Edit in Page Editor</span>
                    </Link>
                    <Link
                      href="/documents"
                      onClick={() => setOpenMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 text-[13px] font-medium text-[#1D1F20] hover:bg-[#F9FAFB] dark:text-[#F4F4F5] dark:hover:bg-[#18181B]"
                    >
                      <Code2 className="h-4 w-4 text-[#404041] dark:text-[#A1A1AA]" />
                      <span>View All Documents</span>
                    </Link>
                    <Link
                      href="/commits"
                      onClick={() => setOpenMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 text-[13px] font-medium text-[#1D1F20] hover:bg-[#F9FAFB] dark:text-[#F4F4F5] dark:hover:bg-[#18181B]"
                    >
                      <GitCommitHorizontal className="h-4 w-4 text-[#404041] dark:text-[#A1A1AA]" />
                      <span>GitHub History</span>
                    </Link>
                  </div>
                ) : null}
              </div>
            </div>

            {/* CLI Quick Install Box */}
            <div className="overflow-hidden rounded-[12px] border border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#111114]">
              <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E5E7EB] bg-[#F9FAFB]/80 px-4 py-2.5 dark:border-[#27272A] dark:bg-[#16161A]">
                <span className="text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Working locally?
                </span>
                <span className="text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                  Sync this MDX repository with the Drafting CLI.
                </span>
              </div>
              <div className="flex items-center justify-between gap-4 bg-white px-4 py-3 dark:bg-[#111114]">
                <code className="overflow-x-auto font-mono text-[12px] font-semibold text-[#1D1F20] dark:text-[#E4E4E7]">
                  npx skills add drafting-docs/cli
                </code>
                <button
                  type="button"
                  onClick={() => void handleCopyCli()}
                  aria-label="Copy command"
                  className="shrink-0 rounded-md p-1.5 text-[#404041] transition-colors hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#F4F4F5]"
                >
                  {copiedCli ? (
                    <Check className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <Copy className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            {/* Rendered MDX Document */}
            <article className="min-w-0">
              <MdxRenderer content={doc.content} />
            </article>

            {/* Feedback & Footer Metadata */}
            <div className="flex flex-col gap-4 border-t border-[#E5E7EB] pt-5 dark:border-[#27272A]">
              {settings.enableFeedback !== false ? (
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                    How is this guide?
                  </span>
                  <button
                    type="button"
                    onClick={() => handleFeedback('good')}
                    aria-pressed={feedback === 'good'}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-bold transition-colors ${
                      feedback === 'good'
                        ? 'border-[#F38020] bg-[#F38020]/15 text-[#1D1F20] dark:text-[#F4F4F5]'
                        : 'border-[#E5E7EB] bg-white text-[#404041] hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Good</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFeedback('bad')}
                    aria-pressed={feedback === 'bad'}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[12px] font-bold transition-colors ${
                      feedback === 'bad'
                        ? 'border-[#F38020] bg-[#F38020]/15 text-[#1D1F20] dark:text-[#F4F4F5]'
                        : 'border-[#E5E7EB] bg-white text-[#404041] hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#F4F4F5]'
                    }`}
                  >
                    <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Bad</span>
                  </button>
                  {feedback ? (
                    <span className="text-[13px] font-medium text-[#15803D] dark:text-emerald-400">
                      Thanks for your feedback!
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className="text-[13px] font-medium tabular-nums text-[#6B7280] dark:text-[#71717A]">
                Last updated on {formatShortDate(doc.frontmatter.updatedAt)}
              </div>

              {/* Prev / Next Cards */}
              <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                {prevItem ? (
                  <Link
                    href={`/docs/${prevItem.slug}`}
                    className="group flex flex-col gap-1 rounded-[12px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/60 hover:bg-[#F9FAFB] dark:border-[#27272A] dark:bg-[#111114] dark:hover:bg-[#18181B]"
                  >
                    <span className="inline-flex items-center gap-1 text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                      <ArrowLeft className="h-3.5 w-3.5 transition-transform group-hover:-translate-x-0.5" />
                      <span>Previous Page</span>
                    </span>
                    <span className="font-display text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                      {prevItem.label}
                    </span>
                  </Link>
                ) : (
                  <div />
                )}

                {nextItem ? (
                  <Link
                    href={`/docs/${nextItem.slug}`}
                    className="group flex flex-col items-end gap-1 rounded-[12px] border border-[#E5E7EB] bg-white p-4 text-right transition-colors hover:border-[#F38020]/60 hover:bg-[#F9FAFB] dark:border-[#27272A] dark:bg-[#111114] dark:hover:bg-[#18181B]"
                  >
                    <span className="inline-flex items-center gap-1 text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                      <span>Next Page</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                    </span>
                    <span className="font-display text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                      {nextItem.label}
                    </span>
                  </Link>
                ) : null}
              </div>
            </div>
          </main>

          {/* Right Sticky TOC */}
          {settings.enableToc ? (
            <aside aria-label="On this page" className="sticky top-6 hidden flex-col gap-4 lg:flex">
              <div className="flex items-center gap-2 text-[#404041] dark:text-[#A1A1AA]">
                <ListTree className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="text-[13px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  On this page
                </span>
              </div>

              {doc.headings.length === 0 ? (
                <p className="text-[13px] text-[#6B7280] dark:text-[#71717A]">No subheadings</p>
              ) : (
                <nav className="flex flex-col border-l border-[#E5E7EB] dark:border-[#27272A]">
                  {doc.headings.map((heading) => {
                    const active = activeHeadingId === heading.id;
                    return (
                      <a
                        key={heading.id}
                        href={`#${heading.id}`}
                        onClick={() => setActiveHeadingId(heading.id)}
                        className={`-ml-px border-l-2 py-1.5 text-[13px] transition-colors ${
                          heading.level === 3 ? 'pl-5' : 'pl-3'
                        } ${
                          active
                            ? 'border-[#F38020] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]'
                            : 'border-transparent font-medium text-[#404041] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        {heading.text}
                      </a>
                    );
                  })}
                </nav>
              )}

              {/* Compact Resources Card */}
              <div className="mt-2 flex flex-col gap-2 rounded-[12px] border border-[#E5E7EB] bg-[#F9FAFB]/70 p-3 dark:border-[#27272A] dark:bg-[#111114]">
                <span className="text-[12px] font-bold text-[#404041] dark:text-[#A1A1AA]">
                  Resources
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={apiHref}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-[12px] font-medium text-[#1D1F20] transition-colors hover:border-[#F38020]/60 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                  >
                    <Webhook className="h-3.5 w-3.5 text-[#404041] dark:text-[#A1A1AA]" />
                    <span>API Reference</span>
                  </Link>
                  <Link
                    href={cliHref}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-[12px] font-medium text-[#1D1F20] transition-colors hover:border-[#F38020]/60 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                  >
                    <Terminal className="h-3.5 w-3.5 text-[#404041] dark:text-[#A1A1AA]" />
                    <span>CLI</span>
                  </Link>
                  <Link
                    href={changelogHref}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#E5E7EB] bg-white px-2 py-1 text-[12px] font-medium text-[#1D1F20] transition-colors hover:border-[#F38020]/60 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                  >
                    <History className="h-3.5 w-3.5 text-[#404041] dark:text-[#A1A1AA]" />
                    <span>Changelog</span>
                  </Link>
                </div>
              </div>
            </aside>
          ) : null}
        </div>
      </div>

      <SearchModal
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        targetBase="/docs"
        publishedOnly={true}
      />
    </div>
  );
}
