'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  FileText,
  Folder,
  GitCommitHorizontal,
} from 'lucide-react';
import type { AnalyticsSnapshot, RepoCommit, SiteSettings } from '@/types/docs';
import type { ShellSyncStatus } from '@/lib/core/github-sync';
import { formatNumber, formatShortDate } from '@/lib/format';
import { StatusLabel } from '@/components/ui/StatusLabel';
import { useTheme } from '@/components/theme/ThemeProvider';
import { cachedFetchJson } from '@/lib/core/browser-cache';

interface DashboardClientProps {
  initialSnapshot: AnalyticsSnapshot;
  commits: RepoCommit[];
  settings: SiteSettings;
  syncStatus: ShellSyncStatus;
}

const RANGE_OPTIONS: Array<{ label: string; days: number }> = [
  { label: 'Last 7 Days', days: 7 },
  { label: 'Last 30 Days', days: 30 },
  { label: 'Last 90 Days', days: 90 },
];

export function DashboardClient({
  initialSnapshot,
  commits,
  settings,
  syncStatus,
}: DashboardClientProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#27272A' : '#E5E7EB';
  const axisColor = isDark ? '#A1A1AA' : '#6B7280';
  const [snapshot, setSnapshot] = useState<AnalyticsSnapshot>(initialSnapshot);
  const [windowDays, setWindowDays] = useState<number>(initialSnapshot.windowDays || 30);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const activeDaysRef = useRef<number>(initialSnapshot.windowDays || 30);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleEsc = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDropdownOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, []);

  const handleSelectRange = async (days: number) => {
    setDropdownOpen(false);
    activeDaysRef.current = days;
    setLoading(true);
    try {
      const next = await cachedFetchJson<AnalyticsSnapshot>(`/api/analytics?days=${days}`, {
        ttlMs: 45_000,
        staleGraceMs: 180_000,
        onRevalidate: (fresh) => {
          if (activeDaysRef.current === days) {
            setSnapshot(fresh as AnalyticsSnapshot);
          }
        },
      });
      if (activeDaysRef.current === days) {
        setSnapshot(next);
        setWindowDays(days);
      }
    } catch {
      // Keep current snapshot on transient error.
    } finally {
      if (activeDaysRef.current === days) {
        setLoading(false);
      }
    }
  };

  const { totals } = snapshot;
  const activeRangeLabel =
    RANGE_OPTIONS.find((opt) => opt.days === windowDays)?.label ?? `Last ${windowDays} Days`;

  const chartData = snapshot.timeline.map((point) => ({
    label: point.label,
    updatedDocs: point.updatedDocs,
    cumulativeDocs: point.cumulativeDocs,
  }));

  return (
    <div className="motion-page-enter flex flex-col gap-6 pb-10">
      {/* Hero Welcome + Sync Status */}
      <section className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-[24px] font-bold leading-[30px] tracking-[-0.25px] text-[#1D1F20] dark:text-[#F4F4F5]">
              MDX Repository Overview
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAAE40]/35 px-2.5 py-0.5 font-mono text-[12px] font-semibold text-[#1D1F20] dark:bg-[#F38020]/20 dark:text-[#FDBA74]">
              <span>{settings.branch}</span>
            </span>
          </div>
          <p className="text-[14px] font-medium leading-[20px] text-[#404041] dark:text-[#A1A1AA]">
            Manage{' '}
            <code className="rounded bg-[#E5E7EB]/60 px-1 py-0.5 font-mono text-[12px] text-[#1D1F20] dark:bg-[#27272A] dark:text-[#E4E4E7]">
              .mdx
            </code>{' '}
            and{' '}
            <code className="rounded bg-[#E5E7EB]/60 px-1 py-0.5 font-mono text-[12px] text-[#1D1F20] dark:bg-[#27272A] dark:text-[#E4E4E7]">
              .md
            </code>{' '}
            files, frontmatter metadata, and commits on{' '}
            <code className="rounded bg-[#E5E7EB]/60 px-1 py-0.5 font-mono text-[12px] text-[#1D1F20] dark:bg-[#27272A] dark:text-[#E4E4E7]">
              {settings.repository}
            </code>
            .
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Link
            href="/sync"
            title={syncStatus.statusDetail}
            className={`inline-flex h-9 items-center gap-1.5 rounded-[10px] border px-3.5 text-[12px] font-bold transition-colors ${
              syncStatus.connectionState === 'connected'
                ? 'border-[#DCFCE7] bg-[#DCFCE7] text-[#14532D] dark:border-emerald-500/30 dark:bg-emerald-500/20 dark:text-emerald-300'
                : syncStatus.appInstalled
                  ? 'border-[#E0F2FE] bg-[#E0F2FE] text-[#0C4A6E] dark:border-sky-500/30 dark:bg-sky-500/20 dark:text-sky-300'
                  : syncStatus.connectionState === 'not_configured'
                    ? 'border-[#FEF3C7] bg-[#FEF3C7] text-[#78350F] dark:border-amber-500/30 dark:bg-amber-500/20 dark:text-amber-300'
                    : 'border-red-200 bg-red-100 text-red-900 dark:border-red-500/30 dark:bg-red-500/20 dark:text-red-300'
            }`}
          >
            {syncStatus.connectionState === 'connected' || syncStatus.appInstalled ? (
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : syncStatus.connectionState === 'not_configured' ? (
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>GitHub · {syncStatus.statusLabel}</span>
          </Link>
        </div>
      </section>

      {/* 4 Repo & MDX KPI Cards matching commits_prs HTML KPI strip */}
      <section
        aria-label="Repository metrics"
        className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <article className="flex items-center justify-between gap-3 rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
              MDX &amp; MD Files
            </span>
            <p className="font-display text-[22px] font-bold leading-[28px] tracking-[-0.15px] tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
              {formatNumber(totals.totalDocs)}
            </p>
            <p className="truncate text-[12px] font-medium tabular-nums text-[#15803D] dark:text-emerald-400">
              {totals.publishedDocs} live · {formatNumber(totals.totalWords)} words
            </p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#FAAE40]/35 text-[#D96B10] dark:bg-[#F38020]/20 dark:text-[#FAAE40]">
            <FileText className="h-5 w-5" aria-hidden="true" />
          </span>
        </article>

        <article className="flex items-center justify-between gap-3 rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
              Published Files
            </span>
            <p className="font-display text-[22px] font-bold leading-[28px] tracking-[-0.15px] tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
              {formatNumber(totals.publishedDocs)}
            </p>
            <p className="truncate text-[12px] font-medium tabular-nums text-[#404041] dark:text-[#A1A1AA]">
              {totals.draftDocs} {totals.draftDocs === 1 ? 'draft' : 'drafts'} · {totals.totalReadingMinutes}m read
            </p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </span>
        </article>

        <article className="flex items-center justify-between gap-3 rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
              Total Commits
            </span>
            <p className="font-display text-[22px] font-bold leading-[28px] tracking-[-0.15px] tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
              {formatNumber(totals.totalCommits ?? commits.length)}
            </p>
            <p className="truncate text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
              {(totals.totalCommits ?? commits.length) > 0
                ? `Tracked on ${settings.branch} branch`
                : 'Connect GitHub App keys on /sync'}
            </p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#E0F2FE] text-[#0C4A6E] dark:bg-sky-500/20 dark:text-sky-300">
            <GitCommitHorizontal className="h-5 w-5" aria-hidden="true" />
          </span>
        </article>

        <article className="flex items-center justify-between gap-3 rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
              Doc Folders
            </span>
            <p className="font-display text-[22px] font-bold leading-[28px] tracking-[-0.15px] tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
              {formatNumber(totals.totalFolders)}
            </p>
            <p className="truncate text-[12px] font-medium tabular-nums text-[#404041] dark:text-[#A1A1AA]">
              {totals.sidebarItemCount} sidebar links · {totals.totalCodeBlocks} code
            </p>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#FEF3C7] text-[#78350F] dark:bg-amber-500/20 dark:text-amber-300">
            <Folder className="h-5 w-5" aria-hidden="true" />
          </span>
        </article>
      </section>

      {/* MDX & MD File Commits Chart Card */}
      <section className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#111114]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E7EB] bg-[#F9FAFB] px-5 py-3.5 dark:border-[#27272A] dark:bg-[#16161A]">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-[15px] font-bold leading-[22px] text-[#1D1F20] dark:text-[#F4F4F5]">
              MDX &amp; MD File Commits
            </h2>
            <p className="text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
              Daily file updates and cumulative docs tracked on{' '}
              <code className="font-mono text-[12px] text-[#1D1F20] dark:text-[#E4E4E7]">
                {settings.branch}
              </code>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#404041] dark:text-[#A1A1AA]">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#F38020]" />
                Updated Docs
              </span>
              <span className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#404041] dark:text-[#A1A1AA]">
                <span className="inline-block h-2.5 w-2.5 rounded-xs bg-[#FAAE40]" />
                Cumulative Docs
              </span>
            </div>

            {/* Range Dropdown */}
            <div ref={dropdownRef} className="relative">
              <button
                type="button"
                onClick={() => setDropdownOpen((open) => !open)}
                disabled={loading}
                aria-haspopup="listbox"
                aria-expanded={dropdownOpen}
                className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[12px] font-bold text-[#1D1F20] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
              >
                <span>{loading ? 'Loading...' : activeRangeLabel}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-[#404041] transition-transform duration-150 dark:text-[#A1A1AA] ${
                    dropdownOpen ? 'rotate-180' : ''
                  }`}
                  aria-hidden="true"
                />
              </button>

              {dropdownOpen ? (
                <div
                  role="listbox"
                  className="absolute right-0 z-30 mt-1.5 w-40 rounded-[14px] border border-[#E5E7EB] bg-white py-1 shadow-lg dark:border-[#27272A] dark:bg-[#18181B]"
                >
                  {RANGE_OPTIONS.map((option) => {
                    const isSelected = option.days === windowDays;
                    return (
                      <button
                        key={option.days}
                        type="button"
                        role="option"
                        aria-selected={isSelected}
                        onClick={() => void handleSelectRange(option.days)}
                        className={`flex w-full items-center justify-between px-3.5 py-1.5 text-left text-[13px] transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#27272A] ${
                          isSelected
                            ? 'font-semibold text-[#1D1F20] dark:text-[#F4F4F5]'
                            : 'font-medium text-[#404041] dark:text-[#A1A1AA]'
                        }`}
                      >
                        <span>{option.label}</span>
                        {isSelected ? (
                          <span className="h-1.5 w-1.5 rounded-full bg-[#F38020]" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="p-5">
          <div className="h-52 w-full">
            {chartData.length === 0 ? (
              <div className="flex h-full items-center justify-center text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                No activity recorded in this window.
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
                  <XAxis
                    dataKey="label"
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: axisColor, fontSize: 11 }}
                  />
                  <YAxis
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: axisColor, fontSize: 11 }}
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? 'rgba(243, 128, 32, 0.14)' : 'rgba(243, 128, 32, 0.08)' }}
                    contentStyle={{
                      borderRadius: 10,
                      border: `1px solid ${isDark ? '#27272A' : '#E5E7EB'}`,
                      backgroundColor: isDark ? '#18181B' : '#FFFFFF',
                      color: isDark ? '#F4F4F5' : '#1D1F20',
                      fontSize: 12,
                    }}
                    labelStyle={{ color: isDark ? '#F4F4F5' : '#1D1F20', fontWeight: 600 }}
                    itemStyle={{ color: isDark ? '#D4D4D8' : '#404041' }}
                  />
                  <Bar
                    dataKey="updatedDocs"
                    name="Updated Docs"
                    fill="#F38020"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={32}
                  />
                  <Bar
                    dataKey="cumulativeDocs"
                    name="Cumulative Docs"
                    fill="#FAAE40"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={20}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </section>

      {/* Main Split: Recent MDX Commits + Repo Folder Tree & GitHub API Card */}
      <section className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
        {/* Recent MDX & MD Commits (2 cols) */}
        <div className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white lg:col-span-2 dark:border-[#27272A] dark:bg-[#111114]">
          <header className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F9FAFB] px-5 py-3.5 dark:border-[#27272A] dark:bg-[#16161A]">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                Recent MDX &amp; MD Commits
              </h2>
              <span className="inline-flex items-center rounded border border-[#E5E7EB] bg-white px-2 py-0.5 font-mono text-[11px] font-semibold text-[#1D1F20] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#E4E4E7]">
                {settings.branch}
              </span>
            </div>
            <Link
              href="/documents"
              className="whitespace-nowrap text-[13px] font-semibold text-[#D96B10] transition-colors hover:underline dark:text-[#FAAE40]"
            >
              View all files →
            </Link>
          </header>

          <div className="divide-y divide-[#E5E7EB] dark:divide-[#27272A]">
            {snapshot.recentDocs.length === 0 ? (
              <div className="px-6 py-10 text-center">
                <p className="text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                  {snapshot.source === 'unconnected'
                    ? 'Connect your GitHub repository on /sync to load live documents.'
                    : 'No MDX documents found in this repository yet.'}
                </p>
                <div className="mt-3 flex items-center justify-center gap-3">
                  <Link
                    href={snapshot.source === 'unconnected' ? '/sync' : '/editor'}
                    className="text-[13px] font-semibold text-[#D96B10] hover:underline dark:text-[#FB923C]"
                  >
                    {snapshot.source === 'unconnected' ? 'Connect GitHub →' : 'Create First Document →'}
                  </Link>
                </div>
              </div>
            ) : (
              snapshot.recentDocs.slice(0, 6).map((doc, idx) => {
                const hash = commits[idx]?.shortHash;
                return (
                  <Link
                    key={doc.slug}
                    href={`/editor/${doc.slug}`}
                    className="flex flex-wrap items-center justify-between gap-4 px-5 py-3.5 transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#18181B]"
                  >
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="truncate text-[14px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                        {doc.frontmatter.title}
                      </span>
                      <span className="truncate font-mono text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                        /content/docs/{doc.slug}
                        {doc.frontmatter.author ? ` · ${doc.frontmatter.author}` : ''}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-4">
                      <StatusLabel status={doc.frontmatter.status} />
                      <span className="font-mono text-[12px] font-semibold tabular-nums text-[#404041] dark:text-[#A1A1AA]">
                        {hash || formatShortDate(doc.frontmatter.updatedAt)}
                      </span>
                    </div>
                  </Link>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Repo Folder Tree + GitHub Repository API Card */}
        <div className="flex flex-col gap-4">
          <div className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#111114]">
            <header className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F9FAFB] px-5 py-3.5 dark:border-[#27272A] dark:bg-[#16161A]">
              <h2 className="text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                Repo Folder Tree
              </h2>
              <Link
                href="/documents"
                className="text-[13px] font-semibold text-[#D96B10] transition-colors hover:underline dark:text-[#FAAE40]"
              >
                Browse →
              </Link>
            </header>
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#27272A]">
              {snapshot.folderStats.length === 0 ? (
                <p className="px-5 py-6 text-center text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                  No folders in repository yet.
                </p>
              ) : (
                snapshot.folderStats.map((folder) => (
                  <Link
                    key={folder.folder}
                    href={`/documents?folder=${encodeURIComponent(folder.folder)}`}
                    className="flex items-center justify-between gap-2 px-5 py-2.5 transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#18181B]"
                  >
                    <span className="truncate font-mono text-[12px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                      /{folder.folder}/
                    </span>
                    <span className="shrink-0 text-[13px] font-medium tabular-nums text-[#404041] dark:text-[#A1A1AA]">
                      {folder.docs} {folder.docs === 1 ? 'file' : 'files'}
                    </span>
                  </Link>
                ))
              )}
            </div>
          </div>

          <div className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#111114]">
            <header className="flex items-center justify-between gap-2 border-b border-[#E5E7EB] bg-[#F9FAFB] px-5 py-3.5 dark:border-[#27272A] dark:bg-[#16161A]">
              <h2 className="truncate text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                GitHub Repository API
              </h2>
              <span
                className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  syncStatus.connectionState === 'connected'
                    ? 'bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300'
                    : syncStatus.appInstalled
                      ? 'bg-[#E0F2FE] text-[#0C4A6E] dark:bg-sky-500/20 dark:text-sky-300'
                      : syncStatus.connectionState === 'not_configured'
                        ? 'bg-[#FEF3C7] text-[#78350F] dark:bg-amber-500/20 dark:text-amber-300'
                        : 'bg-red-100 text-red-900 dark:bg-red-500/20 dark:text-red-300'
                }`}
              >
                {syncStatus.statusLabel}
              </span>
            </header>
            <div className="flex flex-col gap-3 p-5">
              <p className="truncate font-mono text-[12px] font-semibold text-[#1D1F20] dark:text-[#E4E4E7]">
                {syncStatus.repository || settings.repository} @ {syncStatus.branch || settings.branch}
              </p>
              <p className="text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                {syncStatus.statusDetail}
              </p>
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Link
                  href="/sync"
                  className="rounded-[10px] border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-1.5 text-[12px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] hover:bg-white active:scale-[0.98] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                >
                  GitHub App &amp; Sync
                </Link>
                <Link
                  href="/sidebar"
                  className="rounded-[10px] border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 py-1.5 text-[12px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] hover:bg-white active:scale-[0.98] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                >
                  Edit sidebar.json
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
