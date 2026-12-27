'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileCheck2,
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  History,
  List,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { DocSummary } from '@/types/docs';
import {
  formatCommitRelativeTime,
  type PullRequestStatus,
  type VcsBranch,
  type VcsCommit,
  type VcsOverviewPayload,
  type VcsPullRequest,
} from '@/lib/core/versionControl';
import { copyTextSafely } from '@/components/ui/clipboard';
import { DiffViewer } from '@/components/admin/DiffViewer';
import { DocHistoryDrawer } from '@/components/admin/DocHistoryDrawer';
import { notifyStudioCountsUpdated } from '@/components/layout/StudioShell';
import { ModalPortal } from '@/components/ui/ModalPortal';

export interface CommitsClientProps {
  initialOverview: VcsOverviewPayload;
  recentDocs: DocSummary[];
}

export function CommitsClient({ initialOverview, recentDocs }: CommitsClientProps) {
  const [overview, setOverview] = useState<VcsOverviewPayload>(initialOverview);
  const [activeTab, setActiveTab] = useState<'commits' | 'prs' | 'branches'>('commits');
  const [commitView, setCommitView] = useState<'timeline' | 'table'>('timeline');
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [prStatusFilter, setPrStatusFilter] = useState<'all' | PullRequestStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [copiedSha, setCopiedSha] = useState<string | null>(null);

  // Expanded commits with loaded diff details
  const [expandedCommitShas, setExpandedCommitShas] = useState<Set<string>>(new Set());
  const [commitDetails, setCommitDetails] = useState<Record<string, VcsCommit>>({});
  const [loadingCommitDetails, setLoadingCommitDetails] = useState<Record<string, boolean>>({});

  // Modals state
  const [createBranchOpen, setCreateBranchOpen] = useState(false);
  const [newBranchInput, setNewBranchInput] = useState('');
  const [fromBranchInput, setFromBranchInput] = useState(initialOverview.defaultBranch || 'main');
  const [branchError, setBranchError] = useState<string | null>(null);
  const [submittingBranch, setSubmittingBranch] = useState(false);

  const [createPrOpen, setCreatePrOpen] = useState(false);
  const [prTitleInput, setPrTitleInput] = useState('');
  const [prBodyInput, setPrBodyInput] = useState('');
  const [prSourceBranch, setPrSourceBranch] = useState(
    initialOverview.branches.find((b) => !b.isDefault)?.name || ''
  );
  const [prTargetBranch, setPrTargetBranch] = useState(initialOverview.defaultBranch || 'main');
  const [prError, setPrError] = useState<string | null>(null);
  const [submittingPr, setSubmittingPr] = useState(false);

  // PR Merge state
  const [mergingPrNumber, setMergingPrNumber] = useState<number | null>(null);
  const [mergeMethod, setMergeMethod] = useState<'squash' | 'merge' | 'rebase'>('squash');
  const [mergeTitle, setMergeTitle] = useState('');
  const [submittingMerge, setSubmittingMerge] = useState(false);

  // Per-document History Drawer
  const [historyDrawerSlug, setHistoryDrawerSlug] = useState<string | null>(null);
  const [historyDrawerTitle, setHistoryDrawerTitle] = useState<string | undefined>(undefined);

  // Toast
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const showToast = (text: string, kind: 'ok' | 'err' = 'ok') => {
    setToast({ kind, text });
    window.setTimeout(() => setToast(null), 3500);
  };

  const reloadOverview = async (branch?: string) => {
    setRefreshing(true);
    try {
      const q = branch && branch !== 'all' ? `?branch=${encodeURIComponent(branch)}` : '';
      const res = await fetch(`/api/vcs${q}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { overview?: VcsOverviewPayload };
      if (data.overview) {
        setOverview(data.overview);
      }
    } catch {
      showToast('Network error while reloading VCS state.', 'err');
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopySha = async (sha: string) => {
    await copyTextSafely(sha);
    setCopiedSha(sha);
    window.setTimeout(() => setCopiedSha((prev) => (prev === sha ? null : prev)), 1600);
    showToast(`Copied ${sha.slice(0, 7)}`);
  };

  const toggleExpandCommit = async (sha: string) => {
    const isExpanded = expandedCommitShas.has(sha);
    if (isExpanded) {
      setExpandedCommitShas((prev) => {
        const next = new Set(prev);
        next.delete(sha);
        return next;
      });
      return;
    }

    setExpandedCommitShas((prev) => new Set(prev).add(sha));
    if (commitDetails[sha]) return;

    setLoadingCommitDetails((prev) => ({ ...prev, [sha]: true }));
    try {
      const res = await fetch(`/api/vcs/commits/${sha}`, { cache: 'no-store' });
      if (!res.ok) return;
      const data = (await res.json()) as { commit?: VcsCommit };
      if (data.commit) {
        setCommitDetails((prev) => ({ ...prev, [sha]: data.commit! }));
      }
    } catch {
      // Ignore
    } finally {
      setLoadingCommitDetails((prev) => ({ ...prev, [sha]: false }));
    }
  };

  const handleCreateBranch = async () => {
    setBranchError(null);
    if (!newBranchInput.trim()) {
      setBranchError('Enter a branch name.');
      return;
    }

    setSubmittingBranch(true);
    try {
      const res = await fetch('/api/vcs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_branch',
          name: newBranchInput.trim(),
          fromBranch: fromBranchInput || overview.defaultBranch,
        }),
      });
      const data = (await res.json()) as {
        branch?: VcsBranch;
        overview?: VcsOverviewPayload;
        error?: string;
      };
      if (!res.ok || !data.branch) {
        setBranchError(data.error || 'Failed to create branch.');
        return;
      }
      if (data.overview) setOverview(data.overview);
      notifyStudioCountsUpdated();
      showToast(`Branch "${data.branch.name}" created`);
      setCreateBranchOpen(false);
      setNewBranchInput('');
    } catch {
      setBranchError('Network error while creating branch.');
    } finally {
      setSubmittingBranch(false);
    }
  };

  const handleCreatePr = async () => {
    setPrError(null);
    if (!prTitleInput.trim()) {
      setPrError('Enter a Pull Request title.');
      return;
    }
    if (!prSourceBranch || prSourceBranch === prTargetBranch) {
      setPrError('Source branch must be different from target branch.');
      return;
    }

    setSubmittingPr(true);
    try {
      const res = await fetch('/api/vcs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_pr',
          title: prTitleInput.trim(),
          body: prBodyInput.trim(),
          sourceBranch: prSourceBranch,
          targetBranch: prTargetBranch || overview.defaultBranch,
        }),
      });
      const data = (await res.json()) as {
        pullRequest?: VcsPullRequest;
        overview?: VcsOverviewPayload;
        error?: string;
      };
      if (!res.ok || !data.pullRequest) {
        setPrError(data.error || 'Failed to open Pull Request.');
        return;
      }
      if (data.overview) setOverview(data.overview);
      notifyStudioCountsUpdated();
      showToast(`Opened Pull Request #${data.pullRequest.number}`);
      setCreatePrOpen(false);
      setPrTitleInput('');
      setPrBodyInput('');
      setActiveTab('prs');
    } catch {
      setPrError('Network error while creating Pull Request.');
    } finally {
      setSubmittingPr(false);
    }
  };

  const handleMergePr = async (prNumber: number) => {
    setSubmittingMerge(true);
    try {
      const res = await fetch('/api/vcs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'merge_pr',
          number: prNumber,
          mergeMethod,
          commitTitle: mergeTitle.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        merged?: boolean;
        overview?: VcsOverviewPayload;
        error?: string;
      };
      if (!res.ok || !data.merged) {
        showToast(data.error || `Could not merge PR #${prNumber}.`, 'err');
        return;
      }
      if (data.overview) setOverview(data.overview);
      notifyStudioCountsUpdated();
      showToast(`Merged Pull Request #${prNumber}`);
      setMergingPrNumber(null);
    } catch {
      showToast('Network error while merging Pull Request.', 'err');
    } finally {
      setSubmittingMerge(false);
    }
  };

  const handleClosePr = async (prNumber: number) => {
    if (!window.confirm(`Close Pull Request #${prNumber} without merging?`)) return;
    try {
      const res = await fetch('/api/vcs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'close_pr',
          number: prNumber,
        }),
      });
      const data = (await res.json()) as {
        closed?: boolean;
        overview?: VcsOverviewPayload;
        error?: string;
      };
      if (!res.ok || !data.closed) {
        showToast(data.error || `Could not close PR #${prNumber}.`, 'err');
        return;
      }
      if (data.overview) setOverview(data.overview);
      notifyStudioCountsUpdated();
      showToast(`Closed Pull Request #${prNumber}`);
    } catch {
      showToast('Network error while closing Pull Request.', 'err');
    }
  };

  // Filtered Commits
  const filteredCommits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return overview.commits
      .filter((c) => (branchFilter === 'all' ? true : c.branch === branchFilter))
      .filter((c) => {
        if (!q) return true;
        return (
          c.message.toLowerCase().includes(q) ||
          c.author.toLowerCase().includes(q) ||
          c.shortSha.toLowerCase().includes(q) ||
          c.sha.toLowerCase().includes(q)
        );
      });
  }, [overview.commits, branchFilter, searchQuery]);

  // Filtered PRs
  const filteredPrs = useMemo(() => {
    return overview.pullRequests.filter((pr) =>
      prStatusFilter === 'all' ? true : pr.status === prStatusFilter
    );
  }, [overview.pullRequests, prStatusFilter]);

  const openPrCount =
    overview.openPullRequestCount ??
    overview.pullRequests.filter((pr) => pr.status === 'open').length;
  const totalCommitCount = overview.totalCommitCount ?? overview.commits.length;

  return (
    <div className="motion-page-enter flex flex-col gap-6 pb-10">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-[24px] font-bold leading-[30px] tracking-[-0.25px] text-[#1D1F20] dark:text-[#F4F4F5]">
              Commit Logs &amp; Pull Requests
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[#FAAE40]/35 px-2.5 py-0.5 font-mono text-[12px] font-semibold text-[#1D1F20] dark:bg-[#F38020]/20 dark:text-[#FDBA74]">
              <GitBranch className="h-3.5 w-3.5 text-[#D96B10] dark:text-[#FAAE40]" aria-hidden="true" />
              <span>{overview.defaultBranch}</span>
            </span>
          </div>
          <p className="text-[14px] font-medium leading-[20px] text-[#404041] dark:text-[#A1A1AA]">
            Track repository commits, inspect MDX diffs, and merge pull requests on{' '}
            <span className="font-mono text-[12px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
              {overview.repository}
            </span>
            .
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void reloadOverview(branchFilter)}
            disabled={refreshing}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[10px] border border-[#E5E7EB] bg-white px-3.5 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] active:scale-[0.98] disabled:opacity-60 dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>Sync</span>
          </button>

          <button
            type="button"
            onClick={() => setCreateBranchOpen(true)}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[10px] border border-[#E5E7EB] bg-white px-3.5 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] active:scale-[0.98] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
          >
            <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Branch</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPrTitleInput('');
              setPrBodyInput('');
              setCreatePrOpen(true);
            }}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-[10px] bg-[#F38020] px-4 text-[13px] font-semibold text-[#1D1F20] shadow-xs transition-colors hover:bg-[#D96B10] active:scale-[0.98]"
          >
            <GitPullRequest className="h-3.5 w-3.5" aria-hidden="true" />
            <span>New Pull Request</span>
          </button>
        </div>
      </div>

      {overview.warning ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-amber-200 bg-[#FEF3C7]/70 px-4 py-3 text-[13px] text-[#78350F] dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{overview.warning}</span>
          </div>
          <Link
            href="/sync"
            className="shrink-0 font-semibold text-[#D96B10] hover:underline dark:text-[#FB923C]"
          >
            Configure GitHub App &amp; Sync →
          </Link>
        </div>
      ) : null}

      {/* KPI Summary Strip matching commits_prs HTML */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
              Commits
            </span>
            <span className="font-display text-[22px] font-bold leading-[28px] tracking-[-0.15px] tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
              {totalCommitCount.toLocaleString('en-US')}
            </span>
            <span className="truncate text-[12px] font-medium text-[#15803D] dark:text-emerald-400">
              {overview.source === 'github'
                ? 'Live GitHub API'
                : overview.source === 'github-public'
                  ? 'Live GitHub API (read-only)'
                  : 'Connect GitHub repo'}
            </span>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#FAAE40]/35 text-[#D96B10] dark:bg-[#F38020]/20 dark:text-[#FAAE40]">
            <GitCommitHorizontal className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
              Open Pull Requests
            </span>
            <div className="flex items-baseline gap-2">
              <span className="font-display text-[22px] font-bold leading-[28px] tracking-[-0.15px] tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
                {openPrCount}
              </span>
              <span className="text-[12px] font-medium text-[#404041] tabular-nums dark:text-[#A1A1AA]">
                / {overview.pullRequests.length} total
              </span>
            </div>
            <span className="truncate text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
              Review &amp; squash merge
            </span>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#E0F2FE] text-[#0C4A6E] dark:bg-sky-500/20 dark:text-sky-300">
            <GitMerge className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
              Active Branches
            </span>
            <span className="font-display text-[22px] font-bold leading-[28px] tracking-[-0.15px] tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
              {overview.branches.length}
            </span>
            <span className="truncate text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
              Default: <span className="font-mono font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">{overview.defaultBranch}</span>
            </span>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#FEF3C7] text-[#78350F] dark:bg-amber-500/20 dark:text-amber-300">
            <GitBranch className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="flex min-w-0 flex-col gap-0.5">
            <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
              Tracked Docs
            </span>
            <span className="font-display text-[22px] font-bold leading-[28px] tracking-[-0.15px] tabular-nums text-[#1D1F20] dark:text-[#F4F4F5]">
              {overview.docVersions.length}
            </span>
            <span className="truncate text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
              Full revision history
            </span>
          </div>
          <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300">
            <FileCheck2 className="h-5 w-5" aria-hidden="true" />
          </span>
        </div>
      </div>

      {/* Primary Segmented Section Tabs & View Switch */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-[12px] border border-[#E5E7EB] bg-white p-1 dark:border-[#27272A] dark:bg-[#111114]">
          <button
            type="button"
            onClick={() => setActiveTab('commits')}
            className={`cursor-pointer rounded-[8px] px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
              activeTab === 'commits'
                ? 'bg-[#F38020] text-[#1D1F20] shadow-xs'
                : 'text-[#404041] hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <span>Commit Log</span>
            <span className="ml-1.5 font-mono text-[11px] tabular-nums opacity-85">
              {filteredCommits.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('prs')}
            className={`cursor-pointer rounded-[8px] px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
              activeTab === 'prs'
                ? 'bg-[#F38020] text-[#1D1F20] shadow-xs'
                : 'text-[#404041] hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <span>Pull Requests</span>
            <span className="ml-1.5 font-mono text-[11px] tabular-nums opacity-85">
              {overview.pullRequests.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('branches')}
            className={`cursor-pointer rounded-[8px] px-3.5 py-1.5 text-[13px] font-semibold transition-colors ${
              activeTab === 'branches'
                ? 'bg-[#F38020] text-[#1D1F20] shadow-xs'
                : 'text-[#404041] hover:bg-[#F9FAFB] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#18181B] dark:hover:text-[#F4F4F5]'
            }`}
          >
            <span>Branches &amp; Doc Versions</span>
            <span className="ml-1.5 font-mono text-[11px] tabular-nums opacity-85">
              {overview.branches.length}
            </span>
          </button>
        </div>

        {activeTab === 'commits' ? (
          <div className="inline-flex items-center rounded-[10px] border border-[#E5E7EB] bg-white p-0.5 dark:border-[#27272A] dark:bg-[#111114]" role="group" aria-label="Commit layout view">
            <button
              type="button"
              onClick={() => setCommitView('timeline')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-[12px] font-bold transition-colors ${
                commitView === 'timeline'
                  ? 'bg-[#F38020] text-[#1D1F20]'
                  : 'text-[#404041] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <GitCommitHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Timeline</span>
            </button>
            <button
              type="button"
              onClick={() => setCommitView('table')}
              className={`inline-flex cursor-pointer items-center gap-1.5 rounded-[8px] px-2.5 py-1 text-[12px] font-bold transition-colors ${
                commitView === 'table'
                  ? 'bg-[#F38020] text-[#1D1F20]'
                  : 'text-[#404041] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
              }`}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Table</span>
            </button>
          </div>
        ) : activeTab === 'prs' ? (
          <div className="inline-flex items-center gap-1 rounded-[10px] border border-[#E5E7EB] bg-white p-1 dark:border-[#27272A] dark:bg-[#111114]">
            {(['all', 'open', 'merged', 'closed'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setPrStatusFilter(st)}
                className={`cursor-pointer rounded-[8px] px-2.5 py-1 text-[12px] font-bold capitalize transition-colors ${
                  prStatusFilter === st
                    ? 'bg-[#1D1F20] text-white dark:bg-[#F4F4F5] dark:text-[#1D1F20]'
                    : 'text-[#404041] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                }`}
              >
                {st}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      {/* TAB 1: COMMIT LOG */}
      {activeTab === 'commits' ? (
        <div className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#111114]">
          {/* Toolbar Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] bg-[#F9FAFB] px-4 py-2.5 dark:border-[#27272A] dark:bg-[#16161A]">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2">
                <GitCommitHorizontal className="h-4 w-4 text-[#D96B10] dark:text-[#FAAE40]" aria-hidden="true" />
                <span className="text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Recent Commits
                </span>
                <span className="rounded-full border border-[#E5E7EB] bg-white px-2 py-0.5 font-mono text-[12px] font-semibold tabular-nums text-[#404041] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#A1A1AA]">
                  {filteredCommits.length}
                </span>
              </div>

              <select
                aria-label="Filter commits by branch"
                value={branchFilter}
                onChange={(e) => {
                  setBranchFilter(e.target.value);
                  void reloadOverview(e.target.value);
                }}
                className="h-8 rounded-[10px] border border-[#E5E7EB] bg-white px-2.5 font-mono text-[12px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
              >
                <option value="all">All branches</option>
                {overview.branches.map((b) => (
                  <option key={b.name} value={b.name}>
                    {b.name}
                    {b.isDefault ? ' (default)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#404041] dark:text-[#A1A1AA]"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search commits or SHAs..."
                className="h-8 w-52 rounded-[10px] border border-[#E5E7EB] bg-white pl-8 pr-3 text-[13px] text-[#1D1F20] placeholder-[#6B7280] focus:border-[#F38020] focus:outline-none sm:w-64 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
              />
            </div>
          </div>

          {filteredCommits.length === 0 ? (
            <div className="p-8 text-center text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
              {overview.commits.length === 0
                ? 'No real commits loaded yet. Connect your GitHub App credentials on /sync to sync repository history.'
                : 'No commits match your filter.'}
            </div>
          ) : commitView === 'table' ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] border-collapse text-left">
                <thead className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:border-[#27272A] dark:bg-[#16161A] dark:text-[#A1A1AA]">
                  <tr>
                    <th className="px-4 py-2.5">Commit</th>
                    <th className="px-3 py-2.5">Author</th>
                    <th className="px-3 py-2.5">Branch</th>
                    <th className="px-3 py-2.5">SHA</th>
                    <th className="px-3 py-2.5 text-right">Changes</th>
                    <th className="px-4 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#27272A]">
                  {filteredCommits.map((commit) => {
                    const isExpanded = expandedCommitShas.has(commit.sha);
                    const detail = commitDetails[commit.sha];
                    const loadingDetail = loadingCommitDetails[commit.sha];
                    const displayFiles = detail?.files ?? commit.files;

                    return (
                      <tr
                        key={commit.sha}
                        className="group transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#16161A]/60"
                      >
                        <td className="px-4 py-3 align-top">
                          <div className="text-[14px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                            {commit.message}
                          </div>
                          <div className="mt-0.5 text-[12px] text-[#404041] tabular-nums dark:text-[#A1A1AA]">
                            {formatCommitRelativeTime(commit.timestampIso)}
                          </div>
                          {isExpanded ? (
                            <div className="mt-3 space-y-3 rounded-[10px] border border-[#E5E7EB] bg-[#F9FAFB] p-3 dark:border-[#27272A] dark:bg-[#16161A]">
                              {loadingDetail ? (
                                <p className="text-[12px] text-[#404041] dark:text-[#A1A1AA]">
                                  Loading diffs for {commit.shortSha}...
                                </p>
                              ) : displayFiles.length === 0 ? (
                                <p className="text-[12px] text-[#404041] dark:text-[#A1A1AA]">
                                  No file changes recorded for this commit.
                                </p>
                              ) : (
                                displayFiles.map((file) => (
                                  <DiffViewer
                                    key={file.filePath}
                                    diff={file.diff}
                                    filePath={file.filePath}
                                    status={file.status}
                                    maxHeightClass="max-h-[260px]"
                                  />
                                ))
                              )}
                            </div>
                          ) : null}
                        </td>
                        <td className="px-3 py-3 align-top text-[13px] font-medium text-[#404041] whitespace-nowrap dark:text-[#D4D4D8]">
                          {commit.author}
                        </td>
                        <td className="px-3 py-3 align-top">
                          <span className="inline-flex items-center gap-1 rounded border border-[#E5E7EB] bg-[#F9FAFB] px-1.5 py-0.5 font-mono text-[12px] font-medium text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#E4E4E7]">
                            <GitBranch className="h-3 w-3 text-[#D96B10]" aria-hidden="true" />
                            {commit.branch}
                          </span>
                        </td>
                        <td className="px-3 py-3 align-top">
                          <button
                            type="button"
                            onClick={() => void handleCopySha(commit.sha)}
                            className="inline-flex cursor-pointer items-center gap-1 rounded border border-[#E5E7EB] bg-[#F9FAFB] px-2 py-0.5 font-mono text-[12px] font-semibold text-[#1D1F20] hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                          >
                            <span>{commit.shortSha}</span>
                            {copiedSha === commit.sha ? (
                              <Check className="h-3 w-3 text-[#15803D]" aria-hidden="true" />
                            ) : (
                              <Copy className="h-3 w-3 text-[#404041] dark:text-[#A1A1AA]" aria-hidden="true" />
                            )}
                          </button>
                        </td>
                        <td className="px-3 py-3 align-top text-right font-mono text-[12px] tabular-nums whitespace-nowrap">
                          {commit.stats.additions > 0 || commit.stats.deletions > 0 ? (
                            <span>
                              <span className="text-[#15803D] dark:text-emerald-400">
                                +{commit.stats.additions}
                              </span>{' '}
                              <span className="text-red-700 dark:text-red-400">
                                -{commit.stats.deletions}
                              </span>
                            </span>
                          ) : (
                            <span className="text-[#6B7280]">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 align-top text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => void toggleExpandCommit(commit.sha)}
                            className="cursor-pointer text-[12px] font-bold text-[#D96B10] hover:underline dark:text-[#FAAE40]"
                          >
                            {isExpanded ? 'Hide Diff' : 'View Diff'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#27272A]">
              {filteredCommits.map((commit) => {
                const isExpanded = expandedCommitShas.has(commit.sha);
                const detail = commitDetails[commit.sha];
                const loadingDetail = loadingCommitDetails[commit.sha];
                const displayFiles = detail?.files ?? commit.files;

                return (
                  <div key={commit.sha} className="flex flex-col">
                    <div className="flex flex-wrap items-center justify-between gap-3 p-4 transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#16161A]/50">
                      <div className="flex min-w-0 flex-1 items-start gap-3">
                        <button
                          type="button"
                          onClick={() => void toggleExpandCommit(commit.sha)}
                          title="Click to view file diffs"
                          aria-label={`Toggle commit diff for ${commit.shortSha}`}
                          className="mt-0.5 inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-[10px] bg-[#FAAE40]/30 text-[#D96B10] transition-colors hover:bg-[#F38020]/30 dark:bg-[#F38020]/20 dark:text-[#FAAE40]"
                        >
                          <GitCommitHorizontal className="h-4 w-4" aria-hidden="true" />
                        </button>

                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-baseline gap-2">
                            <span className="text-[15px] font-bold leading-[22px] text-[#1D1F20] dark:text-[#F4F4F5]">
                              {commit.message}
                            </span>
                          </div>

                          {commit.description ? (
                            <p className="line-clamp-2 text-[13px] leading-[18px] text-[#404041] dark:text-[#A1A1AA]">
                              {commit.description}
                            </p>
                          ) : null}

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                            <span className="text-[#1D1F20] dark:text-[#F4F4F5]">
                              {commit.author}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">
                              {formatCommitRelativeTime(commit.timestampIso)}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 rounded border border-[#E5E7EB] bg-[#F9FAFB] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#E4E4E7]">
                              <GitBranch className="h-3 w-3 text-[#D96B10]" aria-hidden="true" />
                              {commit.branch}
                            </span>
                            {commit.prNumber ? (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono text-[12px] font-semibold text-[#D96B10] dark:text-[#FB923C]">
                                  PR #{commit.prNumber}
                                </span>
                              </>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {commit.stats.additions > 0 || commit.stats.deletions > 0 ? (
                          <span className="font-mono text-[12px] font-semibold tabular-nums">
                            <span className="text-[#15803D] dark:text-emerald-400">
                              +{commit.stats.additions}
                            </span>{' '}
                            <span className="text-red-700 dark:text-red-400">
                              -{commit.stats.deletions}
                            </span>
                          </span>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => void handleCopySha(commit.sha)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-[#E5E7EB] bg-[#F9FAFB] px-2 py-1 font-mono text-[12px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                        >
                          <span>{commit.shortSha}</span>
                          {copiedSha === commit.sha ? (
                            <Check className="h-3 w-3 text-[#15803D]" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3 text-[#404041] dark:text-[#A1A1AA]" aria-hidden="true" />
                          )}
                        </button>

                        {commit.htmlUrl ? (
                          <a
                            href={commit.htmlUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open commit ${commit.shortSha} on GitHub`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#E5E7EB] text-[#404041] hover:border-[#F38020] hover:text-[#1D1F20] dark:border-[#27272A] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        ) : null}

                        <button
                          type="button"
                          onClick={() => void toggleExpandCommit(commit.sha)}
                          className="cursor-pointer rounded-md border border-[#E5E7EB] bg-white px-2.5 py-1 text-[12px] font-bold text-[#1D1F20] transition-colors hover:border-[#F38020] hover:text-[#D96B10] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5] dark:hover:text-[#FAAE40]"
                        >
                          {isExpanded ? 'Hide Diff' : 'View Diff'}
                        </button>
                      </div>
                    </div>

                    {/* Expanded Diff Area */}
                    {isExpanded ? (
                      <div className="border-t border-[#E5E7EB] bg-[#F9FAFB] p-4 dark:border-[#27272A] dark:bg-[#16161A]/60">
                        {loadingDetail ? (
                          <div className="py-6 text-center text-[12px] text-[#404041] dark:text-[#A1A1AA]">
                            Loading full line diffs for {commit.shortSha}...
                          </div>
                        ) : displayFiles.length === 0 ? (
                          <div className="py-4 text-center text-[12px] text-[#404041] dark:text-[#A1A1AA]">
                            No file changes recorded for this commit.
                          </div>
                        ) : (
                          <div className="space-y-4">
                            {displayFiles.map((file) => {
                              const docSlug =
                                file.slug ||
                                (file.filePath.startsWith('content/docs/')
                                  ? file.filePath.replace(/^content\/docs\//, '').replace(/\.mdx$/, '')
                                  : null);

                              return (
                                <div key={file.filePath} className="space-y-2">
                                  <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                                    <div className="flex items-center gap-2 text-[12px]">
                                      <FileCode2 className="h-3.5 w-3.5 text-[#D96B10]" aria-hidden="true" />
                                      <span className="font-mono font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                                        {file.filePath}
                                      </span>
                                    </div>
                                    {docSlug ? (
                                      <Link
                                        href={`/editor/${docSlug}`}
                                        className="text-[12px] font-bold text-[#D96B10] hover:underline dark:text-[#FAAE40]"
                                      >
                                        Open in Editor →
                                      </Link>
                                    ) : null}
                                  </div>

                                  <DiffViewer
                                    diff={file.diff}
                                    filePath={file.filePath}
                                    status={file.status}
                                    maxHeightClass="max-h-[300px]"
                                  />
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 2: PULL REQUESTS */}
      {activeTab === 'prs' ? (
        <div className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#111114]">
          {filteredPrs.length === 0 ? (
            <div className="p-8 text-center text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
              No pull requests found. Click &ldquo;New Pull Request&rdquo; to open a review branch.
            </div>
          ) : (
            <div className="divide-y divide-[#E5E7EB] dark:divide-[#27272A]">
              {filteredPrs.map((pr) => {
                const statusTone =
                  pr.status === 'open'
                    ? 'bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300'
                    : pr.status === 'merged'
                      ? 'bg-[#E0F2FE] text-[#0C4A6E] dark:bg-sky-500/20 dark:text-sky-300'
                      : 'bg-red-100 text-red-900 dark:bg-red-500/20 dark:text-red-300';

                const statusText =
                  pr.status === 'open'
                    ? 'text-[#15803D] dark:text-emerald-400'
                    : pr.status === 'merged'
                      ? 'text-[#0369A1] dark:text-sky-300'
                      : 'text-red-700 dark:text-red-400';

                return (
                  <div
                    key={pr.number}
                    className="flex flex-wrap items-start justify-between gap-4 p-5 transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#16161A]/50"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <span
                        className={`mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] ${statusTone}`}
                      >
                        {pr.status === 'merged' ? (
                          <GitMerge className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <GitPullRequest className="h-4 w-4" aria-hidden="true" />
                        )}
                      </span>

                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-baseline gap-2">
                          <span className="text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                            {pr.title}
                          </span>
                          <span className="font-mono text-[12px] font-semibold text-[#404041] dark:text-[#A1A1AA]">
                            #{pr.number}
                          </span>
                          <span className={`font-mono text-[12px] font-bold capitalize ${statusText}`}>
                            {pr.status}
                          </span>
                        </div>

                        {pr.body ? (
                          <p className="line-clamp-2 text-[13px] leading-[18px] text-[#404041] dark:text-[#A1A1AA]">
                            {pr.body}
                          </p>
                        ) : null}

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                          <span className="inline-flex items-center gap-1 rounded border border-[#E5E7EB] bg-[#F9FAFB] px-1.5 py-0.5 font-mono text-[12px] font-semibold text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]">
                            <span>{pr.sourceBranch}</span>
                            <ArrowRight className="h-3 w-3 text-[#404041] dark:text-[#A1A1AA]" aria-hidden="true" />
                            <span>{pr.targetBranch}</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-[#1D1F20] dark:text-[#F4F4F5]">{pr.author}</span>
                          <span aria-hidden="true">·</span>
                          <span className="tabular-nums">
                            {formatCommitRelativeTime(pr.createdAt)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[12px] tabular-nums">
                            +{pr.additions} / -{pr.deletions}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {pr.changedFilesCount} {pr.changedFilesCount === 1 ? 'file' : 'files'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {pr.htmlUrl ? (
                        <a
                          href={pr.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-8 items-center gap-1 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[12px] font-semibold text-[#1D1F20] hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                        >
                          <span>GitHub</span>
                          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                        </a>
                      ) : null}

                      {pr.status === 'open' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              setMergingPrNumber(pr.number);
                              setMergeTitle(`Merge pull request #${pr.number} (${pr.title})`);
                            }}
                            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[10px] bg-[#F38020] px-3 text-[12px] font-semibold text-[#1D1F20] transition-colors hover:bg-[#D96B10]"
                          >
                            <GitMerge className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Merge PR</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleClosePr(pr.number)}
                            className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[12px] font-semibold text-[#404041] hover:border-red-300 hover:text-red-700 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-red-400"
                          >
                            <span>Close</span>
                          </button>
                        </>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 3: BRANCHES & DOCUMENT VERSION MATRIX */}
      {activeTab === 'branches' ? (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
          {/* Branches Table */}
          <div className="space-y-3 xl:col-span-5">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                Repository Branches ({overview.branches.length})
              </h2>
              <button
                type="button"
                onClick={() => setCreateBranchOpen(true)}
                className="cursor-pointer text-[12px] font-bold text-[#D96B10] hover:underline dark:text-[#FAAE40]"
              >
                + New Branch
              </button>
            </div>

            <div className="overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#111114]">
              <div className="divide-y divide-[#E5E7EB] dark:divide-[#27272A]">
                {overview.branches.map((b) => (
                  <div
                    key={b.name}
                    className="flex items-center justify-between gap-3 p-3.5 text-[13px] transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#18181B]"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <GitBranch className="h-3.5 w-3.5 text-[#D96B10]" aria-hidden="true" />
                        <span className="truncate font-mono font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                          {b.name}
                        </span>
                        {b.isDefault ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#DCFCE7] px-2 py-0.5 font-mono text-[10px] font-bold text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300">
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            Default
                          </span>
                        ) : null}
                      </div>

                      <div className="text-[12px] text-[#404041] dark:text-[#A1A1AA]">
                        {b.lastCommitMessage ? (
                          <span className="line-clamp-1">{b.lastCommitMessage}</span>
                        ) : (
                          <span>Head: {b.sha.slice(0, 7) || 'active'}</span>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {!b.isDefault ? (
                        <button
                          type="button"
                          onClick={() => {
                            setPrSourceBranch(b.name);
                            setPrTargetBranch(overview.defaultBranch);
                            setPrTitleInput(`Merge branch '${b.name}'`);
                            setCreatePrOpen(true);
                          }}
                          className="cursor-pointer rounded-[8px] border border-[#E5E7EB] bg-white px-2.5 py-1 font-mono text-[11px] font-semibold text-[#1D1F20] hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                        >
                          Open PR
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Document Version Matrix */}
          <div className="space-y-3 xl:col-span-7">
            <div className="flex items-center justify-between">
              <h2 className="text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                Document Version Matrix ({overview.docVersions.length} docs)
              </h2>
              <span className="text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
                Full update logs &amp; revert
              </span>
            </div>

            <div className="overflow-x-auto rounded-[14px] border border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#111114]">
              <table className="w-full min-w-[560px] border-collapse text-left text-[13px]">
                <thead className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:border-[#27272A] dark:bg-[#16161A] dark:text-[#A1A1AA]">
                  <tr>
                    <th className="px-4 py-2.5">Document</th>
                    <th className="px-3 py-2.5">Branch</th>
                    <th className="px-3 py-2.5">Latest Rev</th>
                    <th className="px-3 py-2.5 text-right">Revisions</th>
                    <th className="px-4 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#27272A]">
                  {overview.docVersions.map((doc) => (
                    <tr
                      key={doc.slug}
                      className="transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#18181B]"
                    >
                      <td className="px-4 py-3">
                        <Link
                          href={`/editor/${doc.slug}`}
                          className="font-semibold text-[#1D1F20] hover:text-[#D96B10] dark:text-[#F4F4F5] dark:hover:text-[#FAAE40]"
                        >
                          {doc.title}
                        </Link>
                        <p className="font-mono text-[11px] text-[#404041] dark:text-[#71717A]">
                          {doc.slug}.mdx
                        </p>
                      </td>
                      <td className="px-3 py-3 font-mono text-[12px] text-[#404041] dark:text-[#D4D4D8]">
                        {doc.branch}
                      </td>
                      <td className="px-3 py-3">
                        <code className="font-mono text-[12px] font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                          {doc.latestShortSha}
                        </code>
                      </td>
                      <td className="px-3 py-3 text-right font-mono tabular-nums text-[#404041] dark:text-[#D4D4D8]">
                        {doc.revisionCount}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setHistoryDrawerSlug(doc.slug);
                              setHistoryDrawerTitle(doc.title);
                            }}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-[8px] border border-[#E5E7EB] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                          >
                            <History className="h-3 w-3 text-[#D96B10]" aria-hidden="true" />
                            <span>History</span>
                          </button>
                          <Link
                            href={`/editor/${doc.slug}`}
                            className="inline-flex items-center rounded-[8px] border border-[#E5E7EB] bg-white px-2.5 py-1 text-[12px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                          >
                            Edit
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {/* CREATE BRANCH MODAL */}
      {createBranchOpen ? (
        <ModalPortal>
          <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-4">
            <div
              className="fixed inset-0 bg-black/55 backdrop-blur-[1px]"
              onClick={() => setCreateBranchOpen(false)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              className="relative z-10 w-full max-w-md overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white shadow-2xl dark:border-[#27272A] dark:bg-[#111114]"
            >
            <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F9FAFB] px-6 py-4 dark:border-[#27272A] dark:bg-[#16161A]">
              <h3 className="font-display text-base font-bold text-[#18181B] dark:text-[#F4F4F5]">
                Create New Branch
              </h3>
              <button
                type="button"
                onClick={() => setCreateBranchOpen(false)}
                className="text-[#71717A] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-4 text-[13px]">
              <label className="block space-y-1.5">
                <span className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Branch Name
                </span>
                <input
                  type="text"
                  value={newBranchInput}
                  onChange={(e) => setNewBranchInput(e.target.value)}
                  placeholder="docs/new-guide"
                  className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 font-mono text-[13px] text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Branch From
                </span>
                <select
                  value={fromBranchInput}
                  onChange={(e) => setFromBranchInput(e.target.value)}
                  className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 font-mono text-[13px] text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                >
                  {overview.branches.map((b) => (
                    <option key={b.name} value={b.name}>
                      {b.name}
                      {b.isDefault ? ' (default)' : ''}
                    </option>
                  ))}
                </select>
              </label>

              {branchError ? (
                <div className="flex items-center gap-2 rounded-[10px] bg-red-50 p-2.5 text-[12px] text-red-800 dark:bg-red-950/40 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{branchError}</span>
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] px-6 py-3.5 dark:border-[#27272A]">
              <button
                type="button"
                onClick={() => setCreateBranchOpen(false)}
                className="h-9 cursor-pointer rounded-[10px] border border-[#E5E7EB] bg-white px-3.5 text-[13px] font-semibold text-[#1D1F20] hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingBranch}
                onClick={() => void handleCreateBranch()}
                className="h-9 cursor-pointer rounded-[10px] bg-[#F38020] px-4 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:bg-[#D96B10] disabled:opacity-60"
              >
                {submittingBranch ? 'Creating...' : 'Create Branch'}
              </button>
            </div>
          </div>
          </div>
        </ModalPortal>
      ) : null}

      {/* CREATE PULL REQUEST MODAL */}
      {createPrOpen ? (
        <ModalPortal>
          <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-4">
            <div
              className="fixed inset-0 bg-black/55 backdrop-blur-[1px]"
              onClick={() => setCreatePrOpen(false)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              className="relative z-10 w-full max-w-lg overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white shadow-2xl dark:border-[#27272A] dark:bg-[#111114]"
            >
            <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F9FAFB] px-6 py-4 dark:border-[#27272A] dark:bg-[#16161A]">
              <div className="flex items-center gap-2">
                <GitPullRequest className="h-4 w-4 text-[#F38020]" />
                <h3 className="font-display text-base font-bold text-[#18181B] dark:text-[#F4F4F5]">
                  Open Pull Request
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setCreatePrOpen(false)}
                className="text-[#71717A] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-4 text-[13px]">
              <div className="grid grid-cols-2 gap-3">
                <label className="block space-y-1.5">
                  <span className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                    Source (Head)
                  </span>
                  <select
                    value={prSourceBranch}
                    onChange={(e) => setPrSourceBranch(e.target.value)}
                    className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-2.5 font-mono text-[12px] text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                  >
                    <option value="">Choose branch...</option>
                    {overview.branches.map((b) => (
                      <option key={b.name} value={b.name}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                    Target (Base)
                  </span>
                  <select
                    value={prTargetBranch}
                    onChange={(e) => setPrTargetBranch(e.target.value)}
                    className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-2.5 font-mono text-[12px] text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                  >
                    {overview.branches.map((b) => (
                      <option key={b.name} value={b.name}>
                        {b.name}
                        {b.isDefault ? ' (default)' : ''}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1.5">
                <span className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">PR Title</span>
                <input
                  type="text"
                  value={prTitleInput}
                  onChange={(e) => setPrTitleInput(e.target.value)}
                  placeholder="e.g. docs: add authentication reference"
                  className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Description
                </span>
                <textarea
                  rows={3}
                  value={prBodyInput}
                  onChange={(e) => setPrBodyInput(e.target.value)}
                  placeholder="Describe your documentation changes..."
                  className="w-full rounded-[10px] border border-[#E5E7EB] bg-white p-2.5 text-[13px] text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                />
              </label>

              {prError ? (
                <div className="flex items-center gap-2 rounded-[10px] bg-red-50 p-2.5 text-[12px] text-red-800 dark:bg-red-950/40 dark:text-red-300">
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{prError}</span>
                </div>
              ) : null}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] px-6 py-3.5 dark:border-[#27272A]">
              <button
                type="button"
                onClick={() => setCreatePrOpen(false)}
                className="h-9 cursor-pointer rounded-[10px] border border-[#E5E7EB] bg-white px-3.5 text-[13px] font-semibold text-[#1D1F20] hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingPr}
                onClick={() => void handleCreatePr()}
                className="h-9 cursor-pointer rounded-[10px] bg-[#F38020] px-4 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:bg-[#D96B10] disabled:opacity-60"
              >
                {submittingPr ? 'Opening...' : 'Open Pull Request'}
              </button>
            </div>
          </div>
          </div>
        </ModalPortal>
      ) : null}

      {/* MERGE CONFIRMATION MODAL */}
      {mergingPrNumber !== null ? (
        <ModalPortal>
          <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-4">
            <div
              className="fixed inset-0 bg-black/55 backdrop-blur-[1px]"
              onClick={() => setMergingPrNumber(null)}
              aria-hidden="true"
            />
            <div
              role="dialog"
              aria-modal="true"
              className="relative z-10 w-full max-w-md overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white shadow-2xl dark:border-[#27272A] dark:bg-[#111114]"
            >
            <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-[#F9FAFB] px-6 py-4 dark:border-[#27272A] dark:bg-[#16161A]">
              <div className="flex items-center gap-2">
                <GitMerge className="h-4 w-4 text-[#F38020]" />
                <h3 className="font-display text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Merge Pull Request #{mergingPrNumber}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setMergingPrNumber(null)}
                className="text-[#404041] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-4 px-6 py-4 text-[13px]">
              <label className="block space-y-1.5">
                <span className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Merge Method
                </span>
                <select
                  value={mergeMethod}
                  onChange={(e) =>
                    setMergeMethod(e.target.value as 'squash' | 'merge' | 'rebase')
                  }
                  className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                >
                  <option value="squash">Squash and merge (1 commit on base)</option>
                  <option value="merge">Create a merge commit</option>
                  <option value="rebase">Rebase and merge</option>
                </select>
              </label>

              <label className="block space-y-1.5">
                <span className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
                  Commit Title (Optional)
                </span>
                <input
                  type="text"
                  value={mergeTitle}
                  onChange={(e) => setMergeTitle(e.target.value)}
                  placeholder="Merge commit message"
                  className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                />
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-[#E5E7EB] px-6 py-3.5 dark:border-[#27272A]">
              <button
                type="button"
                onClick={() => setMergingPrNumber(null)}
                className="h-9 cursor-pointer rounded-[10px] border border-[#E5E7EB] bg-white px-3.5 text-[13px] font-semibold text-[#1D1F20] hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submittingMerge}
                onClick={() => void handleMergePr(mergingPrNumber)}
                className="h-9 cursor-pointer rounded-[10px] bg-[#F38020] px-4 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:bg-[#D96B10] disabled:opacity-60"
              >
                {submittingMerge ? 'Merging...' : 'Confirm Merge'}
              </button>
            </div>
          </div>
          </div>
        </ModalPortal>
      ) : null}

      {/* DOCUMENT HISTORY DRAWER */}
      {historyDrawerSlug ? (
        <DocHistoryDrawer
          open={Boolean(historyDrawerSlug)}
          onClose={() => setHistoryDrawerSlug(null)}
          slug={historyDrawerSlug}
          title={historyDrawerTitle}
          defaultBranch={overview.defaultBranch}
          editorHrefBase="/editor"
          commitsHref="/commits"
          onRestored={async () => {
            await reloadOverview(branchFilter);
            notifyStudioCountsUpdated();
          }}
        />
      ) : null}

      {/* Toast Notification */}
      {toast ? (
        <ModalPortal>
          <div
            role="status"
            className={`fixed bottom-6 right-6 z-[110] flex items-center gap-2 rounded-xl border bg-white px-4 py-3 shadow-lg dark:bg-[#111114] ${
              toast.kind === 'err'
                ? 'border-red-500 text-red-700 dark:text-red-300'
                : 'border-[#F38020] text-[#1D1F20] dark:text-[#F4F4F5]'
            }`}
          >
            {toast.kind === 'err' ? (
              <AlertCircle className="h-4 w-4 shrink-0 text-red-500" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#15803D] dark:text-emerald-400" />
            )}
            <span className="text-xs font-semibold">{toast.text}</span>
          </div>
        </ModalPortal>
      ) : null}
    </div>
  );
}
