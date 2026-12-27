'use client';

import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  GitBranch,
  GitCommitHorizontal,
  GitPullRequest,
  Plus,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { DocStatus } from '@/types/docs';
import { DOC_STATUSES } from '@/lib/format';
import {
  computeLineDiff,
  sanitizeBranchName,
  suggestBranchName,
  suggestCommitMessage,
  type DocPublishResult,
  type DocPublishVcsOptions,
  type PublishStrategy,
  type VcsBranch,
} from '@/lib/core/versionControl';
import { DiffViewer } from './DiffViewer';

export interface PublishCommitModalProps {
  open: boolean;
  onClose: () => void;
  mode: 'create' | 'update';
  repository: string;
  defaultBranch: string;
  branches: VcsBranch[];
  storageMode: 'github' | 'local';
  folder: string;
  slug: string;
  title: string;
  status: DocStatus;
  onStatusChange: (status: DocStatus) => void;
  previousContent: string;
  nextContent: string;
  initialStrategy?: PublishStrategy;
  initialBranch?: string;
  commitsHref?: string;
  onPublished?: (result: DocPublishResult) => void;
  onSubmitPublish: (options: DocPublishVcsOptions, status: DocStatus) => Promise<DocPublishResult>;
}

const STRATEGY_CARDS: Array<{
  id: 'direct_main' | 'new_branch' | 'existing_branch';
  title: string;
  subtitle: string;
  icon: 'main' | 'new_branch' | 'existing';
}> = [
  {
    id: 'direct_main',
    title: 'Commit to main',
    subtitle: 'Publish directly to the default branch (no PR needed)',
    icon: 'main',
  },
  {
    id: 'new_branch',
    title: 'Commit to new branch',
    subtitle: 'Create a new branch, with optional Pull Request',
    icon: 'new_branch',
  },
  {
    id: 'existing_branch',
    title: 'Commit to existing branch',
    subtitle: 'Commit onto another branch, with optional Pull Request',
    icon: 'existing',
  },
];

export function PublishCommitModal({
  open,
  onClose,
  mode,
  repository,
  defaultBranch,
  branches,
  storageMode,
  folder,
  slug,
  title,
  status,
  onStatusChange,
  previousContent,
  nextContent,
  initialStrategy = 'direct_main',
  initialBranch,
  commitsHref = '/commits',
  onPublished,
  onSubmitPublish,
}: PublishCommitModalProps) {
  const [strategy, setStrategy] = useState<'direct_main' | 'new_branch' | 'existing_branch'>(
    initialStrategy === 'new_branch_pr' ? 'new_branch' : initialStrategy
  );
  const [openPr, setOpenPr] = useState<boolean>(initialStrategy === 'new_branch_pr');
  const [newBranchName, setNewBranchName] = useState('');
  const [existingBranch, setExistingBranch] = useState(defaultBranch);
  const [baseBranch, setBaseBranch] = useState(defaultBranch);
  const [commitMessage, setCommitMessage] = useState('');
  const [commitDescription, setCommitDescription] = useState('');
  const [prTitle, setPrTitle] = useState('');
  const [prBody, setPrBody] = useState('');
  const [showDiff, setShowDiff] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publishedResult, setPublishedResult] = useState<DocPublishResult | null>(null);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const nonDefaultBranches = useMemo(
    () => branches.filter((b) => b.name !== defaultBranch),
    [branches, defaultBranch]
  );

  const diffSummary = useMemo(
    () => computeLineDiff(previousContent, nextContent),
    [previousContent, nextContent]
  );

  useEffect(() => {
    if (!open) return;
    setError(null);
    setPublishedResult(null);
    setShowDiff(false);

    const suggestedBranch = suggestBranchName(folder, slug || title || 'doc');
    const suggestedCommit = suggestCommitMessage(mode, folder, slug || 'doc', title);
    const defaultExisting =
      initialBranch && initialBranch !== defaultBranch
        ? initialBranch
        : nonDefaultBranches[0]?.name || defaultBranch;

    setStrategy(initialStrategy === 'new_branch_pr' ? 'new_branch' : initialStrategy);
    setOpenPr(initialStrategy === 'new_branch_pr');
    setNewBranchName(suggestedBranch);
    setExistingBranch(defaultExisting);
    setBaseBranch(defaultBranch);
    setCommitMessage(suggestedCommit);
    setCommitDescription('');
    setPrTitle(
      title.trim()
        ? `${mode === 'create' ? 'Add' : 'Update'} ${title.trim()} (${folder}/${slug || 'doc'})`
        : suggestedCommit
    );
    setPrBody(
      `Summary of documentation changes for \`content/docs/${folder}/${slug || 'document'}.mdx\`.`
    );
  }, [
    open,
    mode,
    folder,
    slug,
    title,
    defaultBranch,
    initialStrategy,
    initialBranch,
    nonDefaultBranches,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, submitting, onClose]);

  if (!open || !mounted) return null;

  const cleanNewBranch = sanitizeBranchName(newBranchName);
  const resolvedTargetBranch =
    strategy === 'direct_main'
      ? defaultBranch
      : strategy === 'existing_branch'
        ? existingBranch || defaultBranch
        : cleanNewBranch;

  const isTargetDefaultBranch =
    strategy === 'direct_main' || !resolvedTargetBranch || resolvedTargetBranch === defaultBranch;
  const canCreatePr = !isTargetDefaultBranch;
  const effectiveOpenPr = canCreatePr && openPr;

  const handleSubmit = async () => {
    setError(null);

    if (!commitMessage.trim()) {
      setError('Enter a commit message describing this update.');
      return;
    }

    if (strategy === 'new_branch' && !cleanNewBranch) {
      setError('Enter a valid branch name using lowercase letters, numbers, hyphens, or slashes.');
      return;
    }

    if (strategy === 'new_branch' && cleanNewBranch === baseBranch) {
      setError(`New branch must be different from base branch "${baseBranch}".`);
      return;
    }

    if (effectiveOpenPr && !prTitle.trim()) {
      setError('Enter a Pull Request title.');
      return;
    }

    setSubmitting(true);
    try {
      const effectiveStrategy: PublishStrategy =
        strategy === 'new_branch' && effectiveOpenPr ? 'new_branch_pr' : strategy;
      const options: DocPublishVcsOptions = {
        strategy: effectiveStrategy,
        targetBranch: resolvedTargetBranch,
        baseBranch,
        commitMessage: commitMessage.trim(),
        commitDescription: commitDescription.trim() || undefined,
        createPr: effectiveOpenPr,
        prTitle: effectiveOpenPr ? prTitle.trim() : undefined,
        prBody: effectiveOpenPr ? prBody.trim() : undefined,
      };
      const result = await onSubmitPublish(options, status);
      setPublishedResult(result);
      onPublished?.(result);
    } catch (err) {
      setError((err as Error).message || 'Failed to publish commit.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center overflow-y-auto p-4">
      <div
        className="fixed inset-0 bg-black/55 backdrop-blur-[2px]"
        onClick={() => {
          if (!submitting) onClose();
        }}
        aria-hidden="true"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="publish-commit-modal-title"
        className="relative z-10 flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#E4E4E7] bg-white shadow-2xl dark:border-[#27272A] dark:bg-[#111114]"
      >
        {/* Header */}
        <header className="flex items-center justify-between gap-4 border-b border-[#E4E4E7] px-6 py-4 dark:border-[#27272A]">
          <div className="min-w-0">
            <h2
              id="publish-commit-modal-title"
              className="font-display text-lg font-bold tracking-tight text-[#18181B] dark:text-[#F4F4F5]"
            >
              {publishedResult
                ? 'Changes Committed'
                : mode === 'create'
                  ? 'Publish Document'
                  : 'Commit Document Changes'}
            </h2>
            <p className="mt-0.5 truncate font-mono text-xs text-[#71717A] dark:text-[#A1A1AA]">
              {repository || 'local-workspace'} · content/docs/{folder}/{slug || 'untitled'}.mdx ·{' '}
              {storageMode === 'github' ? 'GitHub API' : 'Local VCS'}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close publish dialog"
            className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#71717A] transition-colors hover:bg-[#F4F4F5] hover:text-[#18181B] dark:text-[#A1A1AA] dark:hover:bg-[#27272A] dark:hover:text-[#F4F4F5]"
          >
            <X className="h-4 w-4" />
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {publishedResult ? (
            <div className="space-y-5 py-2">
              <div className="flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/60 dark:bg-emerald-950/30">
                <CheckCircle2
                  className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700 dark:text-emerald-400"
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-sm font-semibold text-[#18181B] dark:text-[#F4F4F5]">
                    {publishedResult.pullRequest
                      ? `Committed to ${publishedResult.branch} and opened PR #${publishedResult.pullRequest.number}`
                      : `Committed to branch ${publishedResult.branch}`}
                  </p>
                  <p className="font-mono text-xs text-[#52525B] dark:text-[#A1A1AA]">
                    {publishedResult.commit.shortSha} · {publishedResult.commit.message}
                  </p>
                </div>
              </div>

              <dl className="divide-y divide-[#E4E4E7] rounded-xl border border-[#E4E4E7] text-xs dark:divide-[#27272A] dark:border-[#27272A]">
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <dt className="text-[#71717A] dark:text-[#A1A1AA]">Commit SHA</dt>
                  <dd className="font-mono font-semibold text-[#18181B] dark:text-[#F4F4F5]">
                    {publishedResult.commit.shortSha}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <dt className="text-[#71717A] dark:text-[#A1A1AA]">Target Branch</dt>
                  <dd className="font-mono font-semibold text-[#18181B] dark:text-[#F4F4F5]">
                    {publishedResult.branch}
                    {publishedResult.targetIsDefaultBranch ? ' (default)' : ''}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 px-4 py-3">
                  <dt className="text-[#71717A] dark:text-[#A1A1AA]">Line Changes</dt>
                  <dd className="font-mono font-semibold tabular-nums">
                    <span className="text-emerald-700 dark:text-emerald-400">
                      +{publishedResult.commit.stats.additions}
                    </span>{' '}
                    <span className="text-red-700 dark:text-red-400">
                      -{publishedResult.commit.stats.deletions}
                    </span>
                  </dd>
                </div>
                {publishedResult.pullRequest ? (
                  <div className="flex items-center justify-between gap-4 px-4 py-3">
                    <dt className="text-[#71717A] dark:text-[#A1A1AA]">Pull Request</dt>
                    <dd className="font-mono font-semibold text-[#18181B] dark:text-[#F4F4F5]">
                      #{publishedResult.pullRequest.number} · {publishedResult.pullRequest.sourceBranch}{' '}
                      → {publishedResult.pullRequest.targetBranch}
                    </dd>
                  </div>
                ) : null}
              </dl>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
                {publishedResult.pullRequest?.htmlUrl ? (
                  <a
                    href={publishedResult.pullRequest.htmlUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-3.5 text-xs font-semibold text-[#18181B] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                  >
                    <span>Open PR on GitHub</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </a>
                ) : null}
                <a
                  href={commitsHref}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4E4E7] bg-white px-3.5 text-xs font-semibold text-[#18181B] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                >
                  <GitPullRequest className="h-3.5 w-3.5" />
                  <span>Open Version Control</span>
                </a>
                <button
                  type="button"
                  onClick={onClose}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-[#F38020] px-4 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#E07012]"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* Strategy Selector */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#18181B] dark:text-[#F4F4F5]">
                    Target Branch &amp; Workflow
                  </span>
                  <span className="font-mono text-xs tabular-nums text-[#71717A] dark:text-[#A1A1AA]">
                    <span className="text-emerald-700 dark:text-emerald-400">
                      +{diffSummary.additions}
                    </span>{' '}
                    /{' '}
                    <span className="text-red-700 dark:text-red-400">
                      -{diffSummary.deletions}
                    </span>{' '}
                    lines
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  {STRATEGY_CARDS.map((card) => {
                    const active = strategy === card.id;
                    const Icon =
                      card.icon === 'main'
                        ? ShieldCheck
                        : card.icon === 'new_branch'
                          ? Plus
                          : GitBranch;

                    return (
                      <button
                        key={card.id}
                        type="button"
                        onClick={() => {
                          setStrategy(card.id);
                          if (card.id === 'direct_main') {
                            setOpenPr(false);
                          }
                        }}
                        className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-left transition-colors ${
                          active
                            ? 'border-[#F38020] bg-[#FFF7ED] dark:border-[#F38020] dark:bg-[#F38020]/10'
                            : 'border-[#E4E4E7] bg-white hover:border-[#D4D4D8] dark:border-[#27272A] dark:bg-[#18181B]/50 dark:hover:border-[#3F3F46]'
                        }`}
                      >
                        <span
                          className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                            active
                              ? 'bg-[#F38020] text-[#18181B]'
                              : 'bg-[#F4F4F5] text-[#52525B] dark:bg-[#27272A] dark:text-[#A1A1AA]'
                          }`}
                        >
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#18181B] dark:text-[#F4F4F5]">
                            {card.id === 'direct_main'
                              ? `Commit to ${defaultBranch}`
                              : card.title}
                          </div>
                          <div className="mt-0.5 text-[11px] leading-4 text-[#71717A] dark:text-[#A1A1AA]">
                            {card.subtitle}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Branch Controls */}
              {strategy === 'new_branch' ? (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <label className="space-y-1.5 text-xs sm:col-span-2">
                    <span className="font-semibold text-[#404041] dark:text-[#A1A1AA]">
                      New Branch Name
                    </span>
                    <input
                      type="text"
                      value={newBranchName}
                      onChange={(e) => setNewBranchName(e.target.value)}
                      placeholder="docs/feature-update"
                      className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-[#F9FAFB] px-3 font-mono text-xs text-[#18181B] focus:border-[#F38020] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                    />
                    {cleanNewBranch && cleanNewBranch !== newBranchName ? (
                      <span className="block font-mono text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                        Branch ref: {cleanNewBranch}
                      </span>
                    ) : null}
                  </label>

                  <label className="space-y-1.5 text-xs">
                    <span className="font-semibold text-[#404041] dark:text-[#A1A1AA]">
                      Base Branch
                    </span>
                    <select
                      value={baseBranch}
                      onChange={(e) => setBaseBranch(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-[#F9FAFB] px-3 font-mono text-xs text-[#18181B] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                    >
                      {branches.length === 0 ? (
                        <option value={defaultBranch}>{defaultBranch}</option>
                      ) : (
                        branches.map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.name}
                          </option>
                        ))
                      )}
                    </select>
                  </label>
                </div>
              ) : null}

              {strategy === 'existing_branch' ? (
                <div className="space-y-1.5 text-xs">
                  <label className="block space-y-1.5">
                    <span className="font-semibold text-[#404041] dark:text-[#A1A1AA]">
                      Select Target Branch
                    </span>
                    <select
                      value={existingBranch}
                      onChange={(e) => setExistingBranch(e.target.value)}
                      className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-[#F9FAFB] px-3 font-mono text-xs text-[#18181B] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                    >
                      {branches.length === 0 ? (
                        <option value={defaultBranch}>{defaultBranch}</option>
                      ) : (
                        branches.map((b) => (
                          <option key={b.name} value={b.name}>
                            {b.name}
                            {b.isDefault ? ' (default)' : ''}
                          </option>
                        ))
                      )}
                    </select>
                  </label>
                  {nonDefaultBranches.length === 0 ? (
                    <p className="text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                      Only {defaultBranch} exists right now — pick &ldquo;Commit to new branch&rdquo; to
                      create a feature branch.
                    </p>
                  ) : null}
                </div>
              ) : null}

              {/* Optional Pull Request section — hidden when committing to default/main branch */}
              {canCreatePr ? (
                <div className="space-y-3 rounded-xl border border-[#E4E4E7] bg-[#F9FAFB] p-4 dark:border-[#27272A] dark:bg-[#16161A]">
                  <label className="flex cursor-pointer items-center justify-between gap-3 text-xs">
                    <span className="flex items-center gap-2 font-semibold text-[#18181B] dark:text-[#F4F4F5]">
                      <input
                        type="checkbox"
                        checked={openPr}
                        onChange={(e) => setOpenPr(e.target.checked)}
                        className="h-4 w-4 rounded border-[#D4D4D8] accent-[#F38020]"
                      />
                      <GitPullRequest className="h-3.5 w-3.5 text-[#F38020]" />
                      <span>Open a Pull Request after committing</span>
                    </span>
                    <span className="font-mono text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                      {resolvedTargetBranch || 'new-branch'} → {baseBranch}
                    </span>
                  </label>

                  {effectiveOpenPr ? (
                    <div className="space-y-3 pt-1">
                      <label className="block space-y-1 text-xs">
                        <span className="font-medium text-[#52525B] dark:text-[#A1A1AA]">PR Title</span>
                        <input
                          type="text"
                          value={prTitle}
                          onChange={(e) => setPrTitle(e.target.value)}
                          placeholder="Describe this pull request"
                          className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-white px-3 text-xs text-[#18181B] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                        />
                      </label>

                      <label className="block space-y-1 text-xs">
                        <span className="font-medium text-[#52525B] dark:text-[#A1A1AA]">
                          PR Description
                        </span>
                        <textarea
                          rows={2}
                          value={prBody}
                          onChange={(e) => setPrBody(e.target.value)}
                          placeholder="Context for reviewers..."
                          className="w-full rounded-lg border border-[#E4E4E7] bg-white p-2.5 text-xs text-[#18181B] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
                        />
                      </label>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {/* Commit Message + Doc Status */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <label className="space-y-1.5 text-xs sm:col-span-2">
                  <span className="font-semibold text-[#404041] dark:text-[#A1A1AA]">
                    Commit Message
                  </span>
                  <input
                    type="text"
                    value={commitMessage}
                    onChange={(e) => setCommitMessage(e.target.value)}
                    placeholder="docs(scope): describe your change"
                    className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-[#F9FAFB] px-3 text-xs font-medium text-[#18181B] focus:border-[#F38020] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                  />
                </label>

                <label className="space-y-1.5 text-xs">
                  <span className="font-semibold text-[#404041] dark:text-[#A1A1AA]">
                    Document Status
                  </span>
                  <select
                    value={status}
                    onChange={(e) => onStatusChange(e.target.value as DocStatus)}
                    className="h-9 w-full rounded-lg border border-[#E4E4E7] bg-[#F9FAFB] px-3 text-xs font-medium text-[#18181B] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                  >
                    {DOC_STATUSES.map((item) => (
                      <option key={item} value={item}>
                        {item}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="block space-y-1.5 text-xs">
                <span className="font-semibold text-[#404041] dark:text-[#A1A1AA]">
                  Extended Commit Notes (Optional)
                </span>
                <textarea
                  rows={2}
                  value={commitDescription}
                  onChange={(e) => setCommitDescription(e.target.value)}
                  placeholder="Optional details saved to the commit log..."
                  className="w-full rounded-lg border border-[#E4E4E7] bg-[#F9FAFB] p-2.5 text-xs text-[#18181B] focus:border-[#F38020] focus:bg-white focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
                />
              </label>

              {/* Diff Preview Toggle */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setShowDiff((prev) => !prev)}
                    className="cursor-pointer text-xs font-semibold text-[#D96B10] hover:underline dark:text-[#FB923C]"
                  >
                    {showDiff ? 'Hide diff preview' : 'Preview line changes before committing'}
                  </button>
                  <span className="font-mono text-[11px] text-[#71717A] dark:text-[#A1A1AA]">
                    Target: {resolvedTargetBranch || '—'}
                  </span>
                </div>

                {showDiff ? (
                  <DiffViewer
                    diff={diffSummary}
                    filePath={`content/docs/${folder}/${slug || 'untitled'}.mdx`}
                    status={mode === 'create' ? 'added' : 'modified'}
                    maxHeightClass="max-h-[260px]"
                  />
                ) : null}
              </div>

              {error ? (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>{error}</span>
                </div>
              ) : null}
            </>
          )}
        </div>

        {/* Footer */}
        {!publishedResult ? (
          <footer className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E4E4E7] bg-[#F9FAFB] px-6 py-3.5 dark:border-[#27272A] dark:bg-[#141418]">
            <span className="text-xs text-[#71717A] dark:text-[#A1A1AA]">
              {isTargetDefaultBranch
                ? `Writes directly to ${defaultBranch} and updates commit history.`
                : effectiveOpenPr
                  ? `Commits to "${resolvedTargetBranch || '...'}" and opens PR → ${baseBranch}.`
                  : `Commits revision onto branch "${resolvedTargetBranch || '...'}".`}
            </span>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={onClose}
                className="inline-flex h-9 cursor-pointer items-center justify-center rounded-lg border border-[#E4E4E7] bg-white px-3.5 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#F4F4F5] disabled:opacity-50 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5] dark:hover:bg-[#27272A]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmit()}
                className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-[#F38020] px-4 text-xs font-semibold text-[#18181B] transition-colors hover:bg-[#E07012] disabled:opacity-60"
              >
                {effectiveOpenPr ? (
                  <GitPullRequest className="h-3.5 w-3.5" />
                ) : (
                  <GitCommitHorizontal className="h-3.5 w-3.5" />
                )}
                <span>
                  {submitting
                    ? 'Committing...'
                    : effectiveOpenPr
                      ? 'Commit & Open PR'
                      : strategy === 'new_branch'
                        ? 'Create Branch & Commit'
                        : `Commit to ${resolvedTargetBranch || defaultBranch}`}
                </span>
              </button>
            </div>
          </footer>
        ) : null}
      </div>
    </div>,
    document.body
  );
}
