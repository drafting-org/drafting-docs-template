'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, GitBranch, History, Plus, Search, SquarePen, Trash2 } from 'lucide-react';
import type { DocStatus, DocSummary, FolderSummary } from '@/types/docs';
import { DOC_STATUSES, formatNumber, formatShortDate } from '@/lib/format';
import { Card } from '@/components/ui/Card';
import { StatusLabel } from '@/components/ui/StatusLabel';
import { LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { DocHistoryDrawer } from '@/components/admin/DocHistoryDrawer';
import { notifyStudioCountsUpdated } from '@/components/layout/StudioShell';
import { invalidateCachePrefix } from '@/lib/core/browser-cache';

interface DocumentsClientProps {
  initialDocs: DocSummary[];
  folders: FolderSummary[];
  versionMap?: Record<
    string,
    { shortSha: string; branch: string; revisionCount: number; lastMessage: string }
  >;
  initialFolder?: string;
  initialStatus?: 'all' | DocStatus;
  initialQuery?: string;
}

export function DocumentsClient({
  initialDocs,
  folders,
  versionMap = {},
  initialFolder = 'all',
  initialStatus = 'all',
  initialQuery = '',
}: DocumentsClientProps) {
  const [docs, setDocs] = useState<DocSummary[]>(initialDocs);
  const [query, setQuery] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<'all' | DocStatus>(initialStatus);
  const [folderFilter, setFolderFilter] = useState<string>(initialFolder);
  const [sortBy, setSortBy] = useState<'updated' | 'title' | 'words'>('updated');
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [historySlug, setHistorySlug] = useState<string | null>(null);
  const [historyTitle, setHistoryTitle] = useState<string | undefined>(undefined);
  const hasActiveFilters = query.trim() !== '' || statusFilter !== 'all' || folderFilter !== 'all';

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return docs
      .filter((doc) => (statusFilter === 'all' ? true : doc.frontmatter.status === statusFilter))
      .filter((doc) => (folderFilter === 'all' ? true : doc.folder === folderFilter))
      .filter((doc) => {
        if (!q) return true;
        return [
          doc.slug,
          doc.frontmatter.title,
          doc.frontmatter.description,
          doc.frontmatter.author,
          ...doc.frontmatter.tags,
        ]
          .join(' ')
          .toLowerCase()
          .includes(q);
      })
      .sort((a, b) => {
        if (sortBy === 'title') return a.frontmatter.title.localeCompare(b.frontmatter.title);
        if (sortBy === 'words') return b.metrics.wordCount - a.metrics.wordCount;
        return b.frontmatter.updatedAt.localeCompare(a.frontmatter.updatedAt);
      });
  }, [docs, query, statusFilter, folderFilter, sortBy]);

  const handleDelete = async (slug: string, title: string) => {
    if (!window.confirm(`Delete "${title}" (${slug}.mdx)?`)) return;
    setBusySlug(slug);
    setFeedback(null);
    try {
      const res = await fetch(`/api/docs/${slug}`, { method: 'DELETE' });
      if (!res.ok) {
        setFeedback(`Could not delete "${title}".`);
        return;
      }
      setDocs((prev) => prev.filter((item) => item.slug !== slug));
      invalidateCachePrefix('fetch:');
      notifyStudioCountsUpdated();
      setFeedback(`Deleted "${title}" from content/docs/.`);
    } finally {
      setBusySlug(null);
    }
  };

  return (
    <div className="motion-page-enter space-y-6 pb-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[24px] font-bold leading-[30px] tracking-[-0.25px] text-[#1D1F20] dark:text-[#F4F4F5]">
            Documents
          </h1>
          <p className="mt-1 text-[14px] font-medium leading-[20px] text-[#404041] dark:text-[#A1A1AA]">
            Manage {docs.length} real MDX files stored under{' '}
            <code className="rounded bg-[#E5E7EB]/60 px-1 py-0.5 font-mono text-[12px] text-[#1D1F20] dark:bg-[#27272A] dark:text-[#E4E4E7]">
              content/docs/
            </code>{' '}
            with version control and revision histories.
          </p>
        </div>
        <LinkButton href="/editor" variant="primary" size="md">
          <Plus className="h-4 w-4" />
          <span>New Document</span>
        </LinkButton>
      </div>

      {feedback ? (
        <div className="rounded-[10px] border border-[#E5E7EB] bg-white px-4 py-2.5 text-[13px] font-medium text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]">
          {feedback}
        </div>
      ) : null}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3 dark:border-[#27272A] dark:bg-[#16161A]">
          <div className="relative w-full max-w-xs">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#404041] dark:text-[#A1A1AA]"
              aria-hidden="true"
            />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter by title, slug, tag, author..."
              className="h-9 w-full rounded-[10px] border border-[#E5E7EB] bg-white pl-9 pr-3 text-[13px] text-[#1D1F20] placeholder-[#6B7280] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | DocStatus)}
              className="h-9 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
            >
              <option value="all">All statuses</option>
              {DOC_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by folder"
              value={folderFilter}
              onChange={(e) => setFolderFilter(e.target.value)}
              className="h-9 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
            >
              <option value="all">All folders</option>
              {folders.map((folder) => (
                <option key={folder.name} value={folder.name}>
                  {folder.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort documents"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'updated' | 'title' | 'words')}
              className="h-9 rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-medium text-[#1D1F20] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
            >
              <option value="updated">Sort: Updated</option>
              <option value="title">Sort: Title</option>
              <option value="words">Sort: Word count</option>
            </select>

            {hasActiveFilters ? (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setStatusFilter('all');
                  setFolderFilter('all');
                }}
                className="h-9 cursor-pointer rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[12px] font-bold text-[#404041] transition-colors hover:border-[#F38020] hover:text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
              >
                Clear
              </button>
            ) : null}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title={docs.length === 0 ? 'No repository documents yet' : 'No matching documents'}
              description={
                docs.length === 0
                  ? 'Connect your GitHub repository on /sync to load live docs, or create a new MDX document.'
                  : 'Try clearing your search or status filter, or create a new MDX document.'
              }
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <LinkButton href="/editor" variant="primary" size="sm">
                    Create Document
                  </LinkButton>
                  {docs.length === 0 ? (
                    <LinkButton href="/sync" variant="secondary" size="sm">
                      Open GitHub Sync
                    </LinkButton>
                  ) : null}
                </div>
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-left text-[13px]">
              <thead className="border-b border-[#E5E7EB] bg-[#F9FAFB] text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:border-[#27272A] dark:bg-[#16161A] dark:text-[#A1A1AA]">
                <tr>
                  <th className="px-5 py-2.5">Document</th>
                  <th className="px-3 py-2.5">Folder</th>
                  <th className="px-3 py-2.5">Status</th>
                  <th className="px-3 py-2.5">Version &amp; Rev</th>
                  <th className="px-3 py-2.5">Author</th>
                  <th className="px-3 py-2.5 text-right">Words</th>
                  <th className="px-3 py-2.5 text-right">Updated</th>
                  <th className="px-5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] dark:divide-[#27272A]">
                {filtered.map((doc) => {
                  const vInfo = versionMap[doc.slug];
                  return (
                    <tr
                      key={doc.slug}
                      className="transition-colors hover:bg-[#F9FAFB] dark:hover:bg-[#16161A]/60"
                    >
                      <td className="px-5 py-3">
                        <Link
                          href={`/editor/${doc.slug}`}
                          className="text-[14px] font-bold text-[#1D1F20] hover:text-[#D96B10] dark:text-[#F4F4F5] dark:hover:text-[#FAAE40]"
                        >
                          {doc.frontmatter.title}
                        </Link>
                        <p className="mt-0.5 font-mono text-[11px] font-medium text-[#404041] dark:text-[#71717A]">
                          {doc.filePath}
                        </p>
                      </td>
                      <td className="px-3 py-3 font-mono text-[12px] font-medium text-[#404041] dark:text-[#D4D4D8]">
                        {doc.folder}
                      </td>
                      <td className="px-3 py-3">
                        <StatusLabel status={doc.frontmatter.status} />
                      </td>
                      <td className="px-3 py-3 font-mono text-[12px] text-[#404041] dark:text-[#D4D4D8]">
                        {vInfo ? (
                          <div className="flex items-center gap-1.5">
                            <code className="font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                              {vInfo.shortSha}
                            </code>
                            <span className="text-[#A1A1AA]">·</span>
                            <span className="tabular-nums text-[#404041] dark:text-[#A1A1AA]">
                              {vInfo.revisionCount} rev{vInfo.revisionCount === 1 ? '' : 's'}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[#404041] dark:text-[#71717A]">HEAD</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-[13px] font-medium text-[#404041] dark:text-[#D4D4D8]">
                        {doc.frontmatter.author || (
                          <span className="text-[#6B7280] dark:text-[#71717A]">—</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-[12px] font-medium text-[#404041] tabular-nums dark:text-[#D4D4D8]">
                        {formatNumber(doc.metrics.wordCount)}
                      </td>
                      <td className="px-3 py-3 text-right text-[12px] font-medium text-[#404041] tabular-nums whitespace-nowrap dark:text-[#A1A1AA]">
                        {formatShortDate(doc.frontmatter.updatedAt)}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setHistorySlug(doc.slug);
                              setHistoryTitle(doc.frontmatter.title);
                            }}
                            title="View Revision History & Commits"
                            aria-label={`View history for ${doc.frontmatter.title}`}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-[#404041] hover:bg-[#F3F4F6] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#27272A] dark:hover:text-[#F4F4F5]"
                          >
                            <History className="h-3.5 w-3.5 text-[#F38020]" />
                          </button>
                          <Link
                            href={`/editor/${doc.slug}`}
                            title="Edit MDX"
                            aria-label={`Edit ${doc.frontmatter.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#404041] hover:bg-[#F3F4F6] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#27272A] dark:hover:text-[#F4F4F5]"
                          >
                            <SquarePen className="h-3.5 w-3.5" />
                          </Link>
                          <Link
                            href={`/docs/${doc.slug}`}
                            title="Open in Reader"
                            aria-label={`View ${doc.frontmatter.title}`}
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#404041] hover:bg-[#F3F4F6] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:bg-[#27272A] dark:hover:text-[#F4F4F5]"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                          <button
                            type="button"
                            disabled={busySlug === doc.slug}
                            onClick={() => void handleDelete(doc.slug, doc.frontmatter.title)}
                            title="Delete file"
                            aria-label={`Delete ${doc.frontmatter.title}`}
                            className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-[#6B7280] hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:text-[#A1A1AA] dark:hover:bg-red-950/50 dark:hover:text-red-400"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {/* Per-Document History & Revert Drawer */}
      {historySlug ? (
        <DocHistoryDrawer
          open={Boolean(historySlug)}
          onClose={() => setHistorySlug(null)}
          slug={historySlug}
          title={historyTitle}
          editorHrefBase="/editor"
          commitsHref="/commits"
        />
      ) : null}
    </div>
  );
}
