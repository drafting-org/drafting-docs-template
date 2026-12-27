'use client';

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
  AlertTriangle,
  CheckCircle2,
  Clock,
  Code2,
  GitBranch,
  GitCommitHorizontal,
  GitFork,
  GitPullRequest,
  Info,
  ShieldAlert,
  Star,
} from 'lucide-react';
import type { AnalyticsSnapshot } from '@/types/docs';
import { formatNumber } from '@/lib/format';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { StatCard } from '@/components/ui/StatCard';
import { EmptyState } from '@/components/ui/EmptyState';
import { LinkButton } from '@/components/ui/Button';
import { DocsTimelineChart } from '@/components/charts/DocsTimelineChart';
import { FolderBarChart } from '@/components/charts/FolderBarChart';
import { StatusDonutChart } from '@/components/charts/StatusDonutChart';
import { CompositionChart } from '@/components/charts/CompositionChart';
import { useTheme } from '@/components/theme/ThemeProvider';

interface AnalyticsClientProps {
  snapshot: AnalyticsSnapshot;
}

function CommitTimelineChart({
  data,
}: {
  data: Array<{ date: string; label: string; commits: number }>;
}) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#27272A' : '#E5E7EB';
  const axisColor = isDark ? '#A1A1AA' : '#6B7280';

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-[#6B7280] dark:text-[#A1A1AA]">
        No commit activity recorded from GitHub yet.
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: axisColor }}
            tickLine={false}
            axisLine={{ stroke: gridColor }}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: axisColor }}
            tickLine={false}
            axisLine={false}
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
            dataKey="commits"
            name="Commits"
            fill="#F38020"
            radius={[4, 4, 0, 0]}
            maxBarSize={28}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function AnalyticsClient({ snapshot }: AnalyticsClientProps) {
  const { totals, repoMeta } = snapshot;
  const isUnconnected =
    snapshot.source !== 'github' &&
    snapshot.source !== 'github-public' &&
    totals.totalDocs === 0 &&
    (totals.totalCommits ?? 0) === 0;

  return (
    <div className="motion-page-enter space-y-6 pb-10">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-[24px] font-bold leading-[30px] tracking-[-0.25px] text-[#1D1F20] dark:text-[#F4F4F5]">
            Analytics
          </h1>
          <p className="mt-1 text-[14px] font-medium leading-[20px] text-[#404041] dark:text-[#A1A1AA]">
            Live GitHub repository metrics, commit activity, contributors, and content checks
            {snapshot.repository ? ` · ${snapshot.repository}@${snapshot.branch || 'main'}` : ''}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {repoMeta?.language ? (
            <span className="inline-flex items-center rounded-[10px] border border-[#E5E7EB] bg-white px-2.5 py-1 font-mono text-[12px] font-semibold text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#D4D4D8]">
              {repoMeta.language}
            </span>
          ) : null}
          {repoMeta ? (
            <span className="inline-flex items-center rounded-[10px] border border-[#E5E7EB] bg-white px-2.5 py-1 text-[12px] font-semibold capitalize text-[#404041] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#D4D4D8]">
              {repoMeta.visibility}
            </span>
          ) : null}
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-[12px] font-bold ${
              snapshot.source === 'github'
                ? 'bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300'
                : snapshot.source === 'github-public'
                  ? 'bg-[#E0F2FE] text-[#0C4A6E] dark:bg-sky-500/20 dark:text-sky-300'
                  : 'bg-[#FEF3C7] text-[#78350F] dark:bg-amber-500/20 dark:text-amber-300'
            }`}
          >
            {snapshot.source === 'github'
              ? 'Live GitHub Repo'
              : snapshot.source === 'github-public'
                ? 'Live GitHub (Public Read-Only)'
                : 'Not Connected'}
          </span>
        </div>
      </div>

      {snapshot.warning ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-amber-200 bg-[#FEF3C7]/70 px-4 py-3 text-[13px] text-[#78350F] dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{snapshot.warning}</span>
          </div>
          <Link
            href="/sync"
            className="shrink-0 font-semibold text-[#D96B10] hover:underline dark:text-[#FB923C]"
          >
            Open GitHub App &amp; Sync →
          </Link>
        </div>
      ) : null}

      {isUnconnected ? (
        <Card>
          <CardBody>
            <EmptyState
              title="No GitHub repository connected"
              description="Connect your GitHub repository on /sync to load live commit activity, contributors, repository metadata, and document analytics."
              action={
                <LinkButton href="/sync" variant="primary" size="sm">
                  Connect GitHub Repository
                </LinkButton>
              }
            />
          </CardBody>
        </Card>
      ) : (
        <>
          {repoMeta ? (
            <section
              aria-label="GitHub repository metrics"
              className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6"
            >
              <div className="rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
                  <span>Total Commits</span>
                  <GitCommitHorizontal className="h-3.5 w-3.5 text-[#F38020]" aria-hidden="true" />
                </div>
                <p className="mt-1.5 font-display text-[20px] font-bold tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
                  {formatNumber(repoMeta.totalCommits)}
                </p>
              </div>
              <div className="rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
                  <span>Open PRs</span>
                  <GitPullRequest className="h-3.5 w-3.5 text-[#0369A1] dark:text-sky-400" aria-hidden="true" />
                </div>
                <p className="mt-1.5 font-display text-[20px] font-bold tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
                  {formatNumber(repoMeta.openPulls)}
                </p>
              </div>
              <div className="rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
                  <span>Branches</span>
                  <GitBranch className="h-3.5 w-3.5 text-[#B45309] dark:text-amber-400" aria-hidden="true" />
                </div>
                <p className="mt-1.5 font-display text-[20px] font-bold tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
                  {formatNumber(repoMeta.branchesCount)}
                </p>
              </div>
              <div className="rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
                  <span>Stars</span>
                  <Star className="h-3.5 w-3.5 text-[#F38020]" aria-hidden="true" />
                </div>
                <p className="mt-1.5 font-display text-[20px] font-bold tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
                  {formatNumber(repoMeta.stars)}
                </p>
              </div>
              <div className="rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
                  <span>Forks</span>
                  <GitFork className="h-3.5 w-3.5 text-[#404041] dark:text-[#A1A1AA]" aria-hidden="true" />
                </div>
                <p className="mt-1.5 font-display text-[20px] font-bold tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
                  {formatNumber(repoMeta.forks)}
                </p>
              </div>
              <div className="rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
                  <span>Open Issues</span>
                  <Info className="h-3.5 w-3.5 text-[#15803D] dark:text-emerald-400" aria-hidden="true" />
                </div>
                <p className="mt-1.5 font-display text-[20px] font-bold tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
                  {formatNumber(repoMeta.openIssues)}
                </p>
              </div>
            </section>
          ) : null}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Published Rate"
              value={
                totals.totalDocs > 0
                  ? `${Math.round((totals.publishedDocs / totals.totalDocs) * 100)}%`
                  : '0%'
              }
              helper={`${totals.publishedDocs} of ${totals.totalDocs} documents published`}
              icon={<CheckCircle2 className="h-5 w-5" aria-hidden="true" />}
              tone="success"
            />
            <StatCard
              label="Total Reading Time"
              value={`${totals.totalReadingMinutes} min`}
              helper={`Across ${formatNumber(totals.totalWords)} prose words`}
              icon={<Clock className="h-5 w-5" aria-hidden="true" />}
              tone="info"
            />
            <StatCard
              label="Technical Elements"
              value={formatNumber(totals.totalCodeBlocks + totals.totalTables)}
              helper={`${totals.totalCodeBlocks} code blocks · ${totals.totalTables} tables`}
              icon={<Code2 className="h-5 w-5" aria-hidden="true" />}
              tone="orange"
            />
            <StatCard
              label="Open Findings"
              value={formatNumber(snapshot.healthChecks.length)}
              helper={`${totals.brokenSidebarLinks} broken sidebar links`}
              icon={<ShieldAlert className="h-5 w-5" aria-hidden="true" />}
              tone="warning"
            />
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader
                title="GitHub Commit Activity"
                description="Real commits per day recorded on the connected repository branch."
              />
              <CardBody>
                <CommitTimelineChart data={snapshot.commitTimeline ?? []} />
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Cumulative Growth"
                description="Total documents tracked across frontmatter update dates."
              />
              <CardBody>
                <DocsTimelineChart data={snapshot.timeline} metric="cumulativeDocs" />
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Content Structure"
                description="Parsed counts of headings, lists, code blocks, links, and tables."
              />
              <CardBody>
                <CompositionChart data={snapshot.contentStructure} />
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Words by Folder"
                description="Total prose word volume per directory inside content/docs."
              />
              <CardBody>
                <FolderBarChart data={snapshot.folderStats} metric="words" />
              </CardBody>
            </Card>
          </div>

          <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
            <Card>
              <CardHeader
                title="Workflow Status Breakdown"
                description="Live distribution of document statuses from content/docs/status."
              />
              <CardBody>
                <StatusDonutChart data={snapshot.statusBreakdown} />
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Quality Audit"
                description="Automated checks across all MDX files and sidebar links."
              />
              <CardBody className="space-y-2.5">
                {snapshot.healthChecks.length === 0 ? (
                  <p className="py-8 text-center text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                    Zero issues detected.
                  </p>
                ) : (
                  snapshot.healthChecks.map((issue, idx) => (
                    <Link
                      key={`${issue.slug}-${issue.issue}-${idx}`}
                      href={`/editor/${issue.slug}`}
                      className="flex items-start gap-2.5 rounded-lg border border-[#E5E7EB] px-3 py-2.5 transition-colors hover:bg-[#F9FAFB] dark:border-[#27272A] dark:hover:bg-[#18181B]"
                    >
                      {issue.severity === 'warning' ? (
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                      ) : (
                        <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#6B7280] dark:text-[#A1A1AA]" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                          {issue.issue} · {issue.title}
                        </p>
                        <p className="mt-0.5 text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                          {issue.detail}
                        </p>
                      </div>
                    </Link>
                  ))
                )}
              </CardBody>
            </Card>
          </div>

          <Card>
            <CardHeader
              title="Contributors"
              description="Combined from GitHub repository contributors and document frontmatter authors."
            />
            <div className="overflow-x-auto">
              {snapshot.authors.length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                  No contributor activity found for this repository yet.
                </p>
              ) : (
                <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
                  <thead className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:border-[#27272A] dark:bg-[#16161A] dark:text-[#A1A1AA]">
                    <tr>
                      <th className="px-5 py-2.5">Contributor</th>
                      <th className="px-4 py-2.5 text-right">Commits</th>
                      <th className="px-4 py-2.5 text-right">Docs</th>
                      <th className="px-4 py-2.5 text-right">Published</th>
                      <th className="px-4 py-2.5 text-right">Words</th>
                      <th className="px-5 py-2.5 text-right">Code</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#27272A]">
                    {snapshot.authors.map((author) => (
                      <tr
                        key={author.author}
                        className="transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#16161A]/60"
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2.5">
                            {author.avatarUrl ? (
                              <img
                                src={author.avatarUrl}
                                alt={author.author}
                                referrerPolicy="no-referrer"
                                className="h-6 w-6 shrink-0 rounded-full border border-[#E5E7EB] object-cover dark:border-[#27272A]"
                              />
                            ) : (
                              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#FAAE40]/35 text-[10px] font-bold text-[#D96B10] dark:bg-[#F38020]/20 dark:text-[#FDBA74]">
                                {getInitials(author.author)}
                              </span>
                            )}
                            <span className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                              {author.author}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[12px] font-bold tabular-nums text-[#D96B10] dark:text-[#FAAE40]">
                          {formatNumber(author.commits ?? 0)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[12px] font-medium tabular-nums text-[#404041] dark:text-[#D4D4D8]">
                          {author.docs}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[12px] font-semibold tabular-nums text-[#15803D] dark:text-emerald-400">
                          {author.published}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-[12px] font-medium tabular-nums text-[#404041] dark:text-[#D4D4D8]">
                          {formatNumber(author.words)}
                        </td>
                        <td className="px-5 py-3 text-right font-mono text-[12px] font-medium tabular-nums text-[#404041] dark:text-[#D4D4D8]">
                          {author.codeBlocks}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
