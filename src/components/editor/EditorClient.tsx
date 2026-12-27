'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Check,
  ExternalLink,
  FolderPlus,
  GitBranch,
  GitCommitHorizontal,
  History,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type { DocRecord, DocStatus, FolderSummary } from '@/types/docs';
import { DOC_STATUSES, slugifySegment } from '@/lib/format';
import { computeDocMetrics } from '@/lib/markdown';
import { MdxRenderer } from '@/components/mdx/MdxRenderer';
import { Button } from '@/components/ui/Button';
import { invalidateCachePrefix } from '@/lib/core/browser-cache';
import { isReservedDocFolder, RESERVED_STATUS_FOLDER } from '@/lib/core/docStatusStore';
import { notifyStudioCountsUpdated } from '@/components/layout/StudioShell';
import type {
  DocPublishResult,
  DocPublishVcsOptions,
  VcsBranch,
} from '@/lib/core/versionControl';
import { sanitizeBranchName } from '@/lib/core/versionControl';
import { PublishCommitModal } from '@/components/admin/PublishCommitModal';
import { DocHistoryDrawer } from '@/components/admin/DocHistoryDrawer';

const RichMdxEditor = dynamic(
  () => import('./RichMdxEditor').then((mod) => mod.RichMdxEditor),
  {
    ssr: false,
    loading: () => (
      <div className="flex min-h-[540px] items-center justify-center text-xs text-[#71717A] dark:text-[#A1A1AA]">
        Loading MDX Editor...
      </div>
    ),
  }
);

export interface EditorClientProps {
  initialDoc: DocRecord | null;
  folders: FolderSummary[];
  initialFolder?: string;
  initialBranches?: VcsBranch[];
  defaultBranch?: string;
  repository?: string;
  storageMode?: 'github' | 'local';
  initialTab?: string;
  adminAuthor?: string;
}

const DEFAULT_TEMPLATE = `# New Documentation Page

Write a short introduction describing what readers will learn on this page.

## Prerequisites

- Item one
- Item two

## Example

\`\`\`typescript
export function greet(name: string): string {
  return \`Hello, \${name}!\`;
}
\`\`\`
`;

export function EditorClient({
  initialDoc,
  folders,
  initialFolder,
  initialBranches = [],
  defaultBranch = 'main',
  repository = 'local/drafting-docs',
  storageMode = 'local',
  initialTab,
  adminAuthor = '',
}: EditorClientProps) {
  const router = useRouter();
  const isEditing = initialDoc !== null;

  const [folderList, setFolderList] = useState<FolderSummary[]>(
    folders.filter((item) => !isReservedDocFolder(item.name))
  );
  const [folder, setFolder] = useState(
    initialDoc?.folder ??
      initialFolder ??
      folders.find((item) => !isReservedDocFolder(item.name))?.name ??
      ''
  );
  const [slug, setSlug] = useState(initialDoc?.name ?? '');
  const [title, setTitle] = useState(initialDoc?.frontmatter.title ?? '');
  const [description, setDescription] = useState(initialDoc?.frontmatter.description ?? '');
  const [status, setStatus] = useState<DocStatus>(
    initialDoc?.frontmatter.status === 'published' ? 'published' : 'draft'
  );
  const [author, setAuthor] = useState(
    adminAuthor || initialDoc?.frontmatter.author || ''
  );
  const [tagsInput, setTagsInput] = useState(initialDoc?.frontmatter.tags.join(', ') ?? '');
  const [content, setContent] = useState(initialDoc?.content ?? DEFAULT_TEMPLATE);
  const [originalContent, setOriginalContent] = useState(initialDoc?.content ?? DEFAULT_TEMPLATE);
  const [pane, setPane] = useState<'split' | 'write' | 'preview'>('split');
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  // Inline new folder creator state
  const [showNewFolder, setShowNewFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);

  // Inline new branch creator state
  const [showNewBranch, setShowNewBranch] = useState(false);
  const [newBranchName, setNewBranchName] = useState('');
  const [creatingBranch, setCreatingBranch] = useState(false);

  // Version control state
  const [branches, setBranches] = useState<VcsBranch[]>(initialBranches);
  const [activeBranch, setActiveBranch] = useState<string>(defaultBranch);
  const [publishModalOpen, setPublishModalOpen] = useState(false);
  const [historyDrawerOpen, setHistoryDrawerOpen] = useState(initialTab === 'history');

  const metrics = useMemo(() => computeDocMetrics(content), [content]);

  // Load branches if not provided initially
  useEffect(() => {
    if (branches.length > 0) return;
    void (async () => {
      try {
        const res = await fetch('/api/vcs', { cache: 'no-store' });
        if (!res.ok) return;
        const data = (await res.json()) as {
          overview?: {
            branches?: VcsBranch[];
            defaultBranch?: string;
          };
        };
        if (data.overview?.branches) {
          setBranches(data.overview.branches);
          if (data.overview.defaultBranch) {
            setActiveBranch(data.overview.defaultBranch);
          }
        }
      } catch {
        // Keep initial fallback branches
      }
    })();
  }, [branches.length]);

  const handleCreateFolder = async () => {
    setFeedback(null);
    const cleaned = slugifySegment(newFolderName);
    if (!cleaned) {
      setFeedback({ kind: 'err', text: 'Enter a valid folder name (letters, numbers, hyphens).' });
      return;
    }
    if (isReservedDocFolder(cleaned)) {
      setFeedback({
        kind: 'err',
        text: `"${RESERVED_STATUS_FOLDER}" is reserved for document statuses. Choose another name.`,
      });
      return;
    }
    setCreatingFolder(true);
    try {
      const res = await fetch('/api/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: cleaned }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        folder?: FolderSummary;
        error?: string;
      };
      if (!res.ok || !data.folder) {
        setFeedback({ kind: 'err', text: data.error || 'Failed to create folder.' });
        return;
      }
      setFolderList((prev) =>
        prev.some((f) => f.name === data.folder!.name) ? prev : [...prev, data.folder!]
      );
      setFolder(data.folder.name);
      setNewFolderName('');
      setShowNewFolder(false);
      invalidateCachePrefix('fetch:');
      notifyStudioCountsUpdated();
      setFeedback({ kind: 'ok', text: `Created folder "${data.folder.name}" and selected it.` });
    } catch {
      setFeedback({ kind: 'err', text: 'Network error while creating folder.' });
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleCreateBranch = async () => {
    setFeedback(null);
    const cleaned = sanitizeBranchName(newBranchName);
    if (!cleaned) {
      setFeedback({
        kind: 'err',
        text: 'Enter a valid branch name (lowercase letters, numbers, hyphens, slashes).',
      });
      return;
    }
    setCreatingBranch(true);
    try {
      const res = await fetch('/api/vcs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_branch',
          name: cleaned,
          fromBranch: activeBranch || defaultBranch,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        branch?: VcsBranch;
        overview?: { branches?: VcsBranch[] };
        error?: string;
      };
      if (!res.ok || !data.branch) {
        setFeedback({ kind: 'err', text: data.error || 'Failed to create branch.' });
        return;
      }
      if (data.overview?.branches && data.overview.branches.length > 0) {
        setBranches(data.overview.branches);
      } else {
        setBranches((prev) =>
          prev.some((b) => b.name === data.branch!.name) ? prev : [...prev, data.branch!]
        );
      }
      setActiveBranch(data.branch.name);
      setNewBranchName('');
      setShowNewBranch(false);
      setFeedback({
        kind: 'ok',
        text: `Created branch "${data.branch.name}" from "${activeBranch || defaultBranch}".`,
      });
    } catch {
      setFeedback({ kind: 'err', text: 'Network error while creating branch.' });
    } finally {
      setCreatingBranch(false);
    }
  };

  // Quick direct save (e.g., keyboard shortcut or Quick Save button)
  const handleQuickSave = useCallback(
    async (overrideStatus?: DocStatus) => {
      setFeedback(null);
      const normalizedSlug = isEditing ? initialDoc.name : slugifySegment(slug || title);
      if (!title.trim() || !normalizedSlug) {
        setFeedback({ kind: 'err', text: 'Title and slug are required before saving.' });
        return;
      }
      if (!isEditing && !folder) {
        setFeedback({ kind: 'err', text: 'Create or select a folder before saving.' });
        return;
      }

      setSaving(true);
      try {
        const tags = tagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean);

        const currentStatus = overrideStatus ?? status;
        const endpoint = isEditing ? `/api/docs/${initialDoc.slug}` : '/api/docs';
        const method = isEditing ? 'PUT' : 'POST';
        const payload = isEditing
          ? {
              title,
              description,
              status: currentStatus,
              author,
              tags,
              content,
              vcs: {
                strategy: activeBranch === defaultBranch ? 'direct_main' : 'existing_branch',
                targetBranch: activeBranch,
                baseBranch: defaultBranch,
              },
            }
          : {
              folder,
              slug: normalizedSlug,
              title,
              description,
              status: currentStatus,
              author,
              tags,
              content,
              vcs: {
                strategy: activeBranch === defaultBranch ? 'direct_main' : 'existing_branch',
                targetBranch: activeBranch,
                baseBranch: defaultBranch,
              },
            };

        const res = await fetch(endpoint, {
          method,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const rawText = await res.text();
        let data: Partial<DocPublishResult> & { error?: string } = {};
        try {
          data = JSON.parse(rawText);
        } catch {
          data = { error: res.ok ? 'Unexpected server response.' : `Save failed (HTTP ${res.status}).` };
        }
        if (!res.ok || !data.doc) {
          setFeedback({ kind: 'err', text: data.error ?? 'Failed to save document.' });
          return;
        }

        invalidateCachePrefix('fetch:');
        notifyStudioCountsUpdated();
        setOriginalContent(content);
        const commitInfo = data.commit?.shortSha ? ` (${data.commit.shortSha} on ${data.branch})` : '';
        const modeNote = data.storageMode === 'github' ? ' · Committed to GitHub' : ' · Saved locally';
        setFeedback({
          kind: 'ok',
          text: `Saved ${data.doc.filePath}${commitInfo}${modeNote}.`,
        });

        if (!isEditing) {
          router.push(`/editor/${data.doc.slug}`);
        } else {
          router.refresh();
        }
      } catch (err) {
        setFeedback({
          kind: 'err',
          text: (err as Error).message || 'Network error while saving document.',
        });
      } finally {
        setSaving(false);
      }
    },
    [
      activeBranch,
      author,
      content,
      defaultBranch,
      description,
      folder,
      initialDoc,
      isEditing,
      router,
      slug,
      status,
      tagsInput,
      title,
    ]
  );

  // Full VCS publish callback from PublishCommitModal
  const handleSubmitPublishModal = async (
    options: DocPublishVcsOptions,
    updatedStatus: DocStatus
  ): Promise<DocPublishResult> => {
    const normalizedSlug = isEditing ? initialDoc.name : slugifySegment(slug || title);
    if (!title.trim() || !normalizedSlug) {
      throw new Error('Title and slug are required before publishing.');
    }

    const tags = tagsInput
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    const endpoint = isEditing ? `/api/docs/${initialDoc.slug}` : '/api/docs';
    const method = isEditing ? 'PUT' : 'POST';
    const payload = isEditing
      ? {
          title,
          description,
          status: updatedStatus,
          author,
          tags,
          content,
          vcs: options,
        }
      : {
          folder,
          slug: normalizedSlug,
          title,
          description,
          status: updatedStatus,
          author,
          tags,
          content,
          vcs: options,
        };

    const res = await fetch(endpoint, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const rawText = await res.text();
    let data: Partial<DocPublishResult> & { error?: string } = {};
    try {
      data = JSON.parse(rawText);
    } catch {
      throw new Error(res.ok ? 'Unexpected server response.' : `Commit failed (HTTP ${res.status}).`);
    }
    if (!res.ok || !data.doc || !data.commit) {
      throw new Error(data.error || 'Failed to commit and publish document.');
    }

    invalidateCachePrefix('fetch:');
    notifyStudioCountsUpdated();
    setStatus(updatedStatus);
    setOriginalContent(content);
    if (data.branch) {
      setActiveBranch(data.branch);
      setBranches((prev) =>
        prev.some((b) => b.name === data.branch)
          ? prev
          : [
              ...prev,
              {
                name: data.branch!,
                sha: data.commit?.sha || '',
                isDefault: data.branch === defaultBranch,
              },
            ]
      );
    }

    const prNote = data.pullRequest ? ` · Opened PR #${data.pullRequest.number}` : '';
    const modeNote = data.storageMode === 'github' ? ' (GitHub)' : ' (local workspace)';
    setFeedback({
      kind: 'ok',
      text: `Committed ${data.commit.shortSha} on ${data.branch}${prNote}${modeNote}.`,
    });

    return data as DocPublishResult;
  };

  const handlePublishedSuccess = (result: DocPublishResult) => {
    if (!isEditing) {
      router.push(`/editor/${result.doc.slug}`);
    } else {
      router.refresh();
    }
  };

  const handleRevisionRestored = (result: DocPublishResult) => {
    setTitle(result.doc.frontmatter.title);
    setDescription(result.doc.frontmatter.description);
    setStatus(result.doc.frontmatter.status);
    setAuthor(result.doc.frontmatter.author);
    setTagsInput(result.doc.frontmatter.tags.join(', '));
    setContent(result.doc.content);
    setOriginalContent(result.doc.content);
    if (result.branch) {
      setActiveBranch(result.branch);
    }
    setFeedback({
      kind: 'ok',
      text: `Restored revision ${result.commit.shortSha} to current editor.`,
    });
    router.refresh();
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        if (!saving && !publishModalOpen) {
          void handleQuickSave();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleQuickSave, publishModalOpen, saving]);

  const handleDelete = async () => {
    if (!isEditing) return;
    if (!window.confirm(`Delete "${initialDoc.frontmatter.title}" (${initialDoc.slug}.mdx)?`)) {
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`/api/docs/${initialDoc.slug}`, { method: 'DELETE' });
      if (res.ok) {
        invalidateCachePrefix('fetch:');
        notifyStudioCountsUpdated();
        router.push('/documents');
        router.refresh();
      } else {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setFeedback({ kind: 'err', text: body.error || 'Failed to delete document.' });
      }
    } catch {
      setFeedback({ kind: 'err', text: 'Network error while deleting document.' });
    } finally {
      setSaving(false);
    }
  };

  const normalizedCurrentSlug = isEditing ? initialDoc.name : slugifySegment(slug || title);

  return (
    <div className="motion-page-enter space-y-5 pb-10">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-display text-[24px] font-bold leading-[30px] tracking-[-0.25px] text-[#1D1F20] dark:text-[#F4F4F5]">
              {isEditing ? 'Edit MDX Page' : 'Create MDX Page'}
            </h1>
            <div className="inline-flex flex-wrap items-center gap-1.5 font-mono text-[12px] text-[#404041] dark:text-[#A1A1AA]">
              <GitBranch className="h-3.5 w-3.5 text-[#F38020]" aria-hidden="true" />
              <span>Branch:</span>
              <select
                aria-label="Working branch"
                value={activeBranch}
                onChange={(e) => setActiveBranch(e.target.value)}
                className="h-8 rounded-[10px] border border-[#E5E7EB] bg-white px-2.5 font-mono text-[12px] font-semibold text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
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
              {!showNewBranch ? (
                <button
                  type="button"
                  onClick={() => setShowNewBranch(true)}
                  className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-[10px] border border-dashed border-[#D1D5DB] bg-white px-2.5 font-sans text-[12px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] hover:text-[#D96B10] dark:border-[#3F3F46] dark:bg-[#18181B] dark:text-[#E4E4E7] dark:hover:border-[#F38020]"
                >
                  <Plus className="h-3 w-3" />
                  <span>New branch</span>
                </button>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <input
                    type="text"
                    value={newBranchName}
                    onChange={(e) => setNewBranchName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleCreateBranch();
                      } else if (e.key === 'Escape') {
                        setShowNewBranch(false);
                        setNewBranchName('');
                      }
                    }}
                    placeholder="docs/new-branch"
                    className="h-8 w-36 rounded-[10px] border border-[#F38020] bg-white px-2.5 font-mono text-[12px] text-[#1D1F20] focus:outline-none dark:bg-[#18181B] dark:text-[#F4F4F5]"
                    autoFocus
                  />
                  <button
                    type="button"
                    disabled={creatingBranch}
                    onClick={() => void handleCreateBranch()}
                    aria-label="Create branch"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] bg-[#F38020] text-[#1D1F20] hover:bg-[#D96B10] disabled:opacity-60"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowNewBranch(false);
                      setNewBranchName('');
                    }}
                    aria-label="Cancel new branch"
                    className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-[10px] border border-[#E5E7EB] bg-white text-[#404041] hover:bg-[#F9FAFB] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </span>
              )}
            </div>
          </div>
          <p className="mt-1 text-[13px] font-medium text-[#404041] tabular-nums dark:text-[#A1A1AA]">
            {metrics.wordCount} words · {metrics.readingMinutes} min read · {metrics.codeBlockCount}{' '}
            code blocks · {metrics.headingCount} headings
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Split / Write / Preview switch */}
          <div className="flex items-center gap-1 rounded-[10px] border border-[#E5E7EB] bg-white p-0.5 dark:border-[#27272A] dark:bg-[#111114]">
            {(['split', 'write', 'preview'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setPane(mode)}
                className={`cursor-pointer rounded-[8px] px-2.5 py-1 text-[12px] font-semibold capitalize transition-colors ${
                  pane === mode
                    ? 'bg-[#F38020] text-[#1D1F20]'
                    : 'text-[#404041] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          {/* Per-Document Version History Drawer button */}
          {isEditing ? (
            <button
              type="button"
              onClick={() => setHistoryDrawerOpen(true)}
              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
            >
              <History className="h-3.5 w-3.5 text-[#F38020]" />
              <span>History &amp; Diff</span>
            </button>
          ) : null}

          {isEditing ? (
            <Link
              href={`/docs/${initialDoc.slug}`}
              target="_blank"
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-semibold text-[#1D1F20] transition-colors hover:border-[#F38020] hover:bg-[#F9FAFB] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Preview</span>
            </Link>
          ) : null}

          {isEditing ? (
            <Button
              variant="danger"
              size="sm"
              onClick={() => void handleDelete()}
              disabled={saving}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Delete</span>
            </Button>
          ) : null}

          <Button
            variant="secondary"
            size="sm"
            onClick={() => void handleQuickSave()}
            disabled={saving}
            title="Quick save to current working branch (Cmd+S / Ctrl+S)"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : 'Save Draft'}</span>
          </Button>

          {/* Primary CTA: Commit & Publish Modal */}
          <button
            type="button"
            onClick={() => setPublishModalOpen(true)}
            disabled={saving}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-[10px] bg-[#F38020] px-3.5 text-[13px] font-semibold text-[#1D1F20] shadow-xs transition-all hover:bg-[#D96B10] active:scale-[0.98] disabled:opacity-60"
          >
            <GitCommitHorizontal className="h-4 w-4" />
            <span>Publish / Commit...</span>
          </button>
        </div>
      </div>

      {feedback ? (
        <div
          className={`rounded-[14px] border px-4 py-3 text-[13px] font-medium ${
            feedback.kind === 'ok'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
              : 'border-red-200 bg-red-50 text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {/* Frontmatter Metadata Bar */}
      <div className="grid grid-cols-1 gap-3.5 rounded-[14px] border border-[#E5E7EB] bg-white p-5 md:grid-cols-2 xl:grid-cols-4 dark:border-[#27272A] dark:bg-[#111114]">
        <label className="space-y-1.5">
          <span className="block text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
            Title
          </span>
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Webhook Retries"
            className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
          />
        </label>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
              Folder
            </span>
            {!isEditing && !showNewFolder ? (
              <button
                type="button"
                onClick={() => setShowNewFolder(true)}
                className="inline-flex cursor-pointer items-center gap-1 text-[11px] font-bold text-[#D96B10] hover:underline dark:text-[#FB923C]"
              >
                <FolderPlus className="h-3 w-3" />
                <span>New folder</span>
              </button>
            ) : null}
          </div>
          {showNewFolder && !isEditing ? (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    void handleCreateFolder();
                  } else if (e.key === 'Escape') {
                    setShowNewFolder(false);
                    setNewFolderName('');
                  }
                }}
                placeholder="e.g. tutorials"
                className="h-9 flex-1 rounded-[10px] border border-[#F38020] bg-white px-3 font-mono text-[12px] text-[#1D1F20] focus:outline-none dark:bg-[#18181B] dark:text-[#F4F4F5]"
                autoFocus
              />
              <button
                type="button"
                disabled={creatingFolder}
                onClick={() => void handleCreateFolder()}
                aria-label="Create folder"
                className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] bg-[#F38020] text-[#1D1F20] hover:bg-[#D96B10] disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowNewFolder(false);
                  setNewFolderName('');
                }}
                aria-label="Cancel new folder"
                className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border border-[#E5E7EB] bg-white text-[#404041] hover:bg-[#F9FAFB] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <select
              disabled={isEditing}
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-medium text-[#1D1F20] disabled:opacity-60 focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
            >
              {folderList.length === 0 ? (
                <option value="">Create a folder first...</option>
              ) : (
                folderList.map((item) => (
                  <option key={item.name} value={item.name}>
                    {item.name}
                  </option>
                ))
              )}
            </select>
          )}
        </div>

        <label className="space-y-1.5">
          <span className="block text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
            Slug
          </span>
          <input
            type="text"
            disabled={isEditing}
            value={isEditing ? initialDoc.name : slug}
            onChange={(e) => setSlug(e.target.value)}
            placeholder="auto-from-title"
            className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 font-mono text-[12px] text-[#1D1F20] disabled:opacity-60 focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
          />
        </label>

        <label className="space-y-1.5">
          <span className="block text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
            Status
          </span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as DocStatus)}
            className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
          >
            {DOC_STATUSES.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </label>

        <label className="space-y-1.5 md:col-span-2">
          <span className="block text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
            Description
          </span>
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Concise summary for search results and commit summaries"
            className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
          />
        </label>

        <label className="space-y-1.5">
          <span className="block text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
            Author (GitHub Auto-Sync)
          </span>
          <input
            type="text"
            readOnly
            value={author || 'Synced from GitHub commit'}
            title="Automatically set from the GitHub admin who commits"
            className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-[#F9FAFB] px-3 font-mono text-[12px] text-[#404041] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#D4D4D8]"
          />
        </label>

        <label className="space-y-1.5">
          <span className="block text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
            Tags (comma separated)
          </span>
          <input
            type="text"
            value={tagsInput}
            onChange={(e) => setTagsInput(e.target.value)}
            placeholder="api, guide, nextjs"
            className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
          />
        </label>
      </div>

      {/* Split-Pane Rich @mdxeditor/editor */}
      <div
        className={`grid gap-4 ${pane === 'split' ? 'grid-cols-1 xl:grid-cols-2' : 'grid-cols-1'}`}
      >
        {pane !== 'preview' ? (
          <div className="flex min-h-[540px] flex-col overflow-hidden rounded-[14px] border border-[#E5E7EB] bg-white dark:border-[#27272A] dark:bg-[#111114]">
            <RichMdxEditor
              markdown={content}
              diffMarkdown={originalContent}
              onChange={setContent}
            />
          </div>
        ) : null}

        {pane !== 'write' ? (
          <div className="min-h-[540px] overflow-y-auto rounded-[14px] border border-[#E5E7EB] bg-white p-6 dark:border-[#27272A] dark:bg-[#111114]">
            <MdxRenderer content={content} />
          </div>
        ) : null}
      </div>

      {/* Publish & Commit Modal */}
      <PublishCommitModal
        open={publishModalOpen}
        onClose={() => setPublishModalOpen(false)}
        mode={isEditing ? 'update' : 'create'}
        repository={repository}
        defaultBranch={defaultBranch}
        branches={branches}
        storageMode={storageMode}
        folder={folder || 'docs'}
        slug={normalizedCurrentSlug}
        title={title}
        status={status}
        onStatusChange={setStatus}
        previousContent={originalContent}
        nextContent={content}
        initialStrategy={activeBranch !== defaultBranch ? 'existing_branch' : 'direct_main'}
        initialBranch={activeBranch}
        onPublished={handlePublishedSuccess}
        onSubmitPublish={handleSubmitPublishModal}
      />

      {/* Per-Document History & Diff Drawer */}
      {isEditing ? (
        <DocHistoryDrawer
          open={historyDrawerOpen}
          onClose={() => setHistoryDrawerOpen(false)}
          slug={initialDoc.slug}
          title={initialDoc.frontmatter.title}
          defaultBranch={defaultBranch}
          editorHrefBase="/editor"
          commitsHref="/commits"
          onRestored={handleRevisionRestored}
        />
      ) : null}
    </div>
  );
}
