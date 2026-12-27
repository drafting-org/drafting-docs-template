'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Copy,
  FileCode2,
  GitBranch,
  GitCommitHorizontal,
  History,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import {
  computeLineDiff,
  formatCommitRelativeTime,
  type DocPublishResult,
  type DocRevision,
  type VcsBranch,
  type VcsCommit,
} from '@/lib/core/versionControl';
import { copyTextSafely } from '@/components/ui/clipboard';
import { DiffViewer } from './DiffViewer';

interface DocHistoryResponse {
  history?: {
    slug: string;
    filePath: string;
    storageMode: 'github' | 'local';
    defaultBranch: string;
    branches: VcsBranch[];
    revisions: DocRevision[];
    commits: VcsCommit[];
  };
  error?: string;
}

export interface DocHistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  slug: string | null;
  title?: string;
  defaultBranch?: string;
  editorHrefBase?: string;
  commitsHref?: string;
  onRestored?: (result: DocPublishResult) => void;
}

export function DocHistoryDrawer({
  open,
  onClose,
  slug,
  title,
  defaultBranch = 'main',
  editorHrefBase,
  commitsHref = '/commits',
  onRestored,
}: DocHistoryDrawerProps) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [branchFilter, setBranchFilter] = useState<string>('all');
  const [revisions, setRevisions] = useState<DocRevision[]>([]);
  const [branches, setBranches] = useState<VcsBranch[]>([]);
  const [storageMode, setStorageMode] = useState<'github' | 'local'>('local');
  const [resolvedDefaultBranch, setResolvedDefaultBranch] = useState(defaultBranch);
  const [filePath, setFilePath] = useState('');
  const [selectedSha, setSelectedSha] = useState<string | null>(null);
  const [inspectTab, setInspectTab] = useState<'diff' | 'snapshot'>('diff');
  const [restoreBranch, setRestoreBranch] = useState(defaultBranch);
  const [restoring, setRestoring] = useState(false);
  const [copiedSha, setCopiedSha] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadHistory = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    try {
      const query =
        branchFilter && branchFilter !== 'all'
          ? `?branch=${encodeURIComponent(branchFilter)}`
          : '';
      const res = await fetch(`/api/vcs/docs/${slug}${query}`, {
        credentials: 'include',
        cache: 'no-store',
      });
      const data = (await res.json()) as DocHistoryResponse;
      if (!res.ok || !data.history) {
        setError(data.error || 'Could not load document version history.');
        return;
      }
      setRevisions(data.history.revisions);
      setBranches(data.history.branches);
      setStorageMode(data.history.storageMode);
      setResolvedDefaultBranch(data.history.defaultBranch);
      setFilePath(data.history.filePath);
      setRestoreBranch(
        branchFilter !== 'all' ? branchFilter : data.history.defaultBranch || defaultBranch
      );
      setSelectedSha((prev) => {
        if (prev && data.history?.revisions.some((r) => r.sha === prev)) {
          return prev;
        }
        return data.history?.revisions[0]?.sha ?? null;
      });
    } catch {
      setError('Network error while loading version history.');
    } finally {
      setLoading(false);
    }
  }, [slug, branchFilter, defaultBranch]);

  useEffect(() => {
    if (!open || !slug) return;
    void loadHistory();
  }, [open, slug, loadHistory]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !restoring) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, restoring, onClose]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const selectedIndex = useMemo(
    () => revisions.findIndex((r) => r.sha === selectedSha),
    [revisions, selectedSha]
  );

  const selectedRevision = selectedIndex >= 0 ? revisions[selectedIndex] : revisions[0] ?? null;
  const previousRevision =
    selectedIndex >= 0 && selectedIndex + 1 < revisions.length
      ? revisions[selectedIndex + 1]
      : null;

  const revisionDiff = useMemo(() => {
    if (!selectedRevision) return null;
    const prevText = previousRevision
      ? previousRevision.serializedContent || previousRevision.bodyContent
      : '';
    const nextText = selectedRevision.serializedContent || selectedRevision.bodyContent;
    return computeLineDiff(prevText, nextText);
  }, [selectedRevision, previousRevision]);

  if (!open || !slug) return null;

  const handleCopySha = async (sha: string) => {
    await copyTextSafely(sha);
    setCopiedSha(sha);
    window.setTimeout(() => setCopiedSha((prev) => (prev === sha ? null : prev)), 1600);
  };

  const handleRestoreRevision = async () => {
    if (!selectedRevision) return;
    setRestoring(true);
    setToast(null);
    try {
      const res = await fetch(`/api/vcs/docs/${slug}`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'restore',
          sha: selectedRevision.sha,
          targetBranch: restoreBranch || resolvedDefaultBranch,
          commitMessage: `revert: restore ${slug} to ${selectedRevision.shortSha}`,
        }),
      });
      const data = (await res.json()) as DocPublishResult & { error?: string };
      if (!res.ok || !data.doc) {
        setToast({ kind: 'err', text: data.error || 'Failed to restore this revision.' });
        return;
      }
      setToast({
        kind: 'ok',
        text: `Restored ${selectedRevision.shortSha} on ${data.branch} (${data.commit.shortSha})`,
      });
      await loadHistory();
      onRestored?.(data);
    } catch {
      setToast({ kind: 'err', text: 'Network error while restoring revision.' });
    } finally {
      setRestoring(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/50 backdrop-blur-[1px]"
        onClick={() => {
          if (!restoring) onClose();
        }}
        aria-hidden="true"
      />

      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="doc-history-drawer-title"
        className="relative z-10 flex h-full w-full max-w-5xl flex-col border-l border-[#E4E4E7] bg-white shadow-2xl dark:border-[#27272A] dark:bg-[#0C0C0F]"
      >
        {/* Top Header */}
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] bg-white px-6 py-4 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <History className="h-4 w-4 shrink-0 text-[#F38020]" aria-hidden="true" />
              <h2
                id="doc-history-drawer-title"
                className="truncate font-display text-base font-bold text-[#18181B] dark:text-[#F4F4F5]"
              >
                {title || slug} · Version Control
              </h2>
            </div>
            <p className="mt-0.5 truncate font-mono text-xs text-[#71717A] dark:text-[#A1A1AA]">
              {filePath || `content/docs/${slug}.mdx`} · {revisions.length}{' '}
              {revisions.length === 1 ? 'revision' : 'revisions'} ·{' '}
              {storageMode === 'github' ? 'GitHub History' : 'Local VCS'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter revisions by branch"
              value={branchFilter}
              onChange={(e) => setBranchFilter(e.target.value)}
              className="h-8 rounded-lg border border-[#E4E4E7] bg-[#F9FAFB] px-2.5 font-mono text-xs text-[#18181B] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
            >
              <option value="all">All branches</option>
              {branches.map((branch) => (
                <option key={branch.name} value={branch.name}>
                  {branch.name}
                  {branch.isDefault ? ' (default)' : ''}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => void loadHistory()}
              disabled={loading}
              aria-label="Refresh history"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#E4E4E7] bg-white text-[#52525B] transition-colors hover:border-[#F38020] hover:text-[#18181B] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>

            {editorHrefBase ? (
              <a
                href={`${editorHrefBase}/${slug}`}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E4E7] bg-white px-3 text-xs font-medium text-[#18181B] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
              >
                <span>Open Editor</span>
              </a>
            ) : null}

            <a
              href={commitsHref}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E4E7] bg-white px-3 text-xs font-medium text-[#18181B] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
            >
              <span>Repo Log</span>
            </a>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close version history"
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-[#71717A] transition-colors hover:bg-[#F4F4F5] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:bg-[#27272A] dark:hover:text-[#F4F4F5]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {toast ? (
          <div
            role="status"
            className={`flex items-center gap-2 border-b px-6 py-2.5 text-xs font-medium ${
              toast.kind === 'err'
                ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-900/60 dark:bg-red-950/35 dark:text-red-300'
                : 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/35 dark:text-emerald-300'
            }`}
          >
            {toast.kind === 'err' ? (
              <AlertCircle className="h-4 w-4 shrink-0" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0" />
            )}
            <span>{toast.text}</span>
          </div>
        ) : null}

        {/* Content Split */}
        {loading && revisions.length === 0 ? (
          <div className="flex flex-1 items-center justify-center p-8 text-sm text-[#71717A] dark:text-[#A1A1AA]">
            Loading document commit timeline...
          </div>
        ) : error ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
            <AlertCircle className="h-6 w-6 text-red-600 dark:text-red-400" />
            <p className="text-sm font-medium text-[#18181B] dark:text-[#F4F4F5]">{error}</p>
            <button
              type="button"
              onClick={() => void loadHistory()}
              className="cursor-pointer rounded-lg border border-[#E4E4E7] px-3.5 py-1.5 text-xs font-semibold text-[#18181B] dark:border-[#27272A] dark:text-[#F4F4F5]"
            >
              Retry
            </button>
          </div>
        ) : revisions.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
            <GitCommitHorizontal className="h-6 w-6 text-[#71717A]" />
            <p className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F5]">
              No revisions found on this filter
            </p>
            <p className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
              Switch branch filter to &ldquo;All branches&rdquo; or publish a new commit.
            </p>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
            {/* Timeline Column */}
            <div className="overflow-y-auto border-b border-[#E4E4E7] bg-[#F9FAFB]/60 lg:col-span-5 lg:border-b-0 lg:border-r dark:border-[#27272A] dark:bg-[#111114]/60">
              <div className="divide-y divide-[#E4E4E7] dark:divide-[#27272A]">
                {revisions.map((rev, idx) => {
                  const isSelected = selectedRevision?.sha === rev.sha;
                  const isLatest = idx === 0;
                  return (
                    <button
                      key={`${rev.sha}:${rev.branch}`}
                      type="button"
                      onClick={() => setSelectedSha(rev.sha)}
                      className={`flex w-full cursor-pointer flex-col gap-1.5 px-5 py-3.5 text-left transition-colors ${
                        isSelected
                          ? 'bg-white shadow-[inset_2px_0_0_#F38020] dark:bg-[#18181B]'
                          : 'hover:bg-white/80 dark:hover:bg-[#16161A]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="line-clamp-2 text-xs font-semibold text-[#18181B] dark:text-[#F4F4F5]">
                          {rev.message}
                        </span>
                        <code className="shrink-0 font-mono text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                          {rev.shortSha}
                        </code>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                        <span>{rev.author}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {formatCommitRelativeTime(rev.timestampIso)}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-mono text-[#52525B] dark:text-[#D4D4D8]">
                          <GitBranch className="h-3 w-3" aria-hidden="true" />
                          {rev.branch}
                        </span>
                        {rev.prNumber ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[#D96B10] dark:text-[#FB923C]">
                              PR #{rev.prNumber}
                            </span>
                          </>
                        ) : null}
                        {isLatest ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                              Latest
                            </span>
                          </>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
                        <span className="text-emerald-700 dark:text-emerald-400">
                          +{rev.additions}
                        </span>
                        <span className="text-red-700 dark:text-red-400">-{rev.deletions}</span>
                        <span className="text-[#A1A1AA]">·</span>
                        <span className="capitalize text-[#71717A] dark:text-[#A1A1AA]">
                          {rev.status}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Revision Inspector */}
            <div className="flex min-h-0 flex-col overflow-y-auto bg-white p-5 lg:col-span-7 dark:bg-[#0C0C0F]">
              {selectedRevision ? (
                <div className="flex flex-col gap-4">
                  {/* Revision Header */}
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E4E4E7] pb-4 dark:border-[#27272A]">
                    <div className="min-w-0 space-y-1">
                      <h3 className="text-sm font-bold text-[#18181B] dark:text-[#F4F4F5]">
                        {selectedRevision.message}
                      </h3>
                      {selectedRevision.description ? (
                        <p className="text-xs leading-5 text-[#52525B] dark:text-[#A1A1AA]">
                          {selectedRevision.description}
                        </p>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 pt-0.5 text-xs text-[#71717A] dark:text-[#A1A1AA]">
                        <span>{selectedRevision.author}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">{selectedRevision.branch}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">
                          {new Date(selectedRevision.timestampIso).toLocaleString()}
                        </span>
                        <span aria-hidden="true">·</span>
                        <button
                          type="button"
                          onClick={() => void handleCopySha(selectedRevision.sha)}
                          className="inline-flex cursor-pointer items-center gap-1 font-mono text-[#18181B] hover:text-[#F38020] dark:text-[#E4E4E7]"
                        >
                          <span>{selectedRevision.shortSha}</span>
                          {copiedSha === selectedRevision.sha ? (
                            <Check className="h-3 w-3 text-emerald-600" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {selectedRevision.htmlUrl ? (
                        <a
                          href={selectedRevision.htmlUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#E4E4E7] bg-white px-2.5 text-xs font-medium text-[#18181B] hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                        >
                          <span>GitHub</span>
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </a>
                      ) : null}
                    </div>
                  </div>

                  {/* Action Bar: Diff/Source tabs + Restore */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="inline-flex items-center gap-1 rounded-lg border border-[#E4E4E7] bg-[#F9FAFB] p-0.5 dark:border-[#27272A] dark:bg-[#141418]">
                      <button
                        type="button"
                        onClick={() => setInspectTab('diff')}
                        className={`cursor-pointer rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                          inspectTab === 'diff'
                            ? 'bg-white text-[#18181B] shadow-2xs dark:bg-[#27272A] dark:text-[#F4F4F5]'
                            : 'text-[#71717A] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        Changes vs Previous
                      </button>
                      <button
                        type="button"
                        onClick={() => setInspectTab('snapshot')}
                        className={`inline-flex cursor-pointer items-center gap-1 rounded-md px-3 py-1 text-xs font-semibold transition-colors ${
                          inspectTab === 'snapshot'
                            ? 'bg-white text-[#18181B] shadow-2xs dark:bg-[#27272A] dark:text-[#F4F4F5]'
                            : 'text-[#71717A] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                        }`}
                      >
                        <FileCode2 className="h-3.5 w-3.5" />
                        <span>Full Snapshot</span>
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        aria-label="Restore target branch"
                        value={restoreBranch}
                        onChange={(e) => setRestoreBranch(e.target.value)}
                        className="h-8 rounded-lg border border-[#E4E4E7] bg-[#F9FAFB] px-2.5 font-mono text-xs text-[#18181B] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                      >
                        {branches.length === 0 ? (
                          <option value={resolvedDefaultBranch}>{resolvedDefaultBranch}</option>
                        ) : (
                          branches.map((b) => (
                            <option key={b.name} value={b.name}>
                              → {b.name}
                            </option>
                          ))
                        )}
                      </select>

                      <button
                        type="button"
                        disabled={restoring}
                        onClick={() => void handleRestoreRevision()}
                        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-[#F38020] px-3 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#E07012] disabled:opacity-60"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        <span>{restoring ? 'Restoring...' : 'Restore Version'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Diff or Snapshot Body */}
                  {inspectTab === 'diff' && revisionDiff ? (
                    <DiffViewer
                      diff={revisionDiff}
                      filePath={filePath || `content/docs/${slug}.mdx`}
                      status={previousRevision ? 'modified' : 'added'}
                      maxHeightClass="max-h-[460px]"
                    />
                  ) : (
                    <div className="overflow-hidden rounded-xl border border-[#E4E4E7] bg-[#F9FAFB] dark:border-[#27272A] dark:bg-[#111114]">
                      <div className="flex items-center justify-between border-b border-[#E4E4E7] px-4 py-2 text-xs text-[#71717A] dark:border-[#27272A] dark:text-[#A1A1AA]">
                        <span className="font-mono">{filePath || `${slug}.mdx`}</span>
                        <span>
                          Title: {selectedRevision.title} · Status: {selectedRevision.status}
                        </span>
                      </div>
                      <pre className="max-h-[460px] overflow-auto p-4 font-mono text-xs leading-5 text-[#18181B] dark:text-[#E4E4E7]">
                        {selectedRevision.serializedContent || selectedRevision.bodyContent}
                      </pre>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
