'use client';

import { useState, type FormEvent } from 'react';
import Link from 'next/link';
import { Folder, FolderPlus } from 'lucide-react';
import type { FolderSummary } from '@/types/docs';
import { formatNumber, formatShortDate } from '@/lib/format';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Button, LinkButton } from '@/components/ui/Button';
import { EmptyState } from '@/components/ui/EmptyState';
import { notifyStudioCountsUpdated } from '@/components/layout/StudioShell';
import { invalidateCachePrefix } from '@/lib/core/browser-cache';

interface FoldersClientProps {
  initialFolders: FolderSummary[];
}

export function FoldersClient({ initialFolders }: FoldersClientProps) {
  const [folders, setFolders] = useState<FolderSummary[]>(initialFolders);
  const [newName, setNewName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const handleCreate = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    if (trimmed.toLowerCase() === 'status') {
      setMessage({
        kind: 'err',
        text: '"status" is reserved for internal document status metadata.',
      });
      return;
    }
    setSubmitting(true);
    setMessage(null);
    try {
      const res = await fetch('/api/folders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = (await res.json()) as { folder?: FolderSummary; error?: string };
      if (!res.ok || !data.folder) {
        setMessage({ kind: 'err', text: data.error ?? 'Could not create folder.' });
        return;
      }
      setFolders((prev) => [...prev, data.folder!].sort((a, b) => a.name.localeCompare(b.name)));
      setNewName('');
      invalidateCachePrefix('fetch:');
      notifyStudioCountsUpdated();
      setMessage({ kind: 'ok', text: `Created folder content/docs/${data.folder.name}/.` });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="motion-page-enter space-y-6 pb-10">
      <div>
        <h1 className="font-display text-[24px] font-bold leading-[30px] tracking-[-0.25px] text-[#1D1F20] dark:text-[#F4F4F5]">
          Folders
        </h1>
        <p className="mt-1 text-[14px] font-medium leading-[20px] text-[#404041] dark:text-[#A1A1AA]">
          Real directories under <code className="font-mono text-[12px]">content/docs/</code> with
          aggregated word and status totals.
        </p>
      </div>

      <Card>
        <CardHeader
          title="Create Folder"
          description="Adds a new subdirectory inside content/docs/ for grouping MDX pages."
        />
        <CardBody>
          <form onSubmit={handleCreate} className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="e.g. integrations or deployment"
              className="h-9 w-full max-w-sm rounded-[10px] border border-[#E5E7EB] bg-white px-3 text-[13px] font-medium text-[#1D1F20] placeholder-[#6B7280] focus:border-[#F38020] focus:outline-none dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5]"
            />
            <Button type="submit" variant="primary" disabled={submitting || !newName.trim()}>
              <FolderPlus className="h-4 w-4" />
              <span>{submitting ? 'Creating...' : 'Add Folder'}</span>
            </Button>
          </form>
          {message ? (
            <p
              className={`mt-3 text-xs font-medium ${
                message.kind === 'ok'
                  ? 'text-[#15803D] dark:text-emerald-400'
                  : 'text-red-700 dark:text-red-400'
              }`}
            >
              {message.text}
            </p>
          ) : null}
        </CardBody>
      </Card>

      {folders.length === 0 ? (
        <Card>
          <CardBody>
            <EmptyState
              title="No folders in repository yet"
              description="Connect your GitHub repository on /sync to load live folders, or create your first folder above."
              action={
                <LinkButton href="/sync" variant="secondary" size="sm">
                  Open GitHub Sync
                </LinkButton>
              }
            />
          </CardBody>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {folders.map((folder) => (
          <Card key={folder.name} className="flex flex-col justify-between">
            <CardBody className="space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#FAAE40]/35 text-[#D96B10] dark:bg-[#F38020]/20 dark:text-[#FDBA74]">
                    <Folder className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate text-[15px] font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
                      {folder.label}
                    </h2>
                    <p className="font-mono text-[12px] text-[#404041] dark:text-[#A1A1AA]">
                      {folder.name}/
                    </p>
                  </div>
                </div>
                <span className="font-display text-[22px] font-bold text-[#1D1F20] tabular-nums dark:text-[#F4F4F5]">
                  {folder.docCount}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 border-t border-[#E5E7EB] pt-3 dark:border-[#27272A]">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
                    Published
                  </p>
                  <p className="mt-1 font-display text-[15px] font-bold text-[#15803D] tabular-nums dark:text-emerald-400">
                    {folder.publishedCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
                    Draft
                  </p>
                  <p className="mt-1 font-display text-[15px] font-bold text-[#B45309] tabular-nums dark:text-amber-400">
                    {folder.draftCount}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
                    Words
                  </p>
                  <p className="mt-1 font-display text-[15px] font-bold text-[#1D1F20] tabular-nums dark:text-[#F4F4F5]">
                    {formatNumber(folder.totalWords)}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1 text-[12px] text-[#404041] dark:text-[#A1A1AA]">
                <span>
                  {folder.lastUpdated ? `Updated ${formatShortDate(folder.lastUpdated)}` : 'Empty folder'}
                </span>
                <div className="flex items-center gap-3 shrink-0">
                  <Link
                    href={`/editor?folder=${encodeURIComponent(folder.name)}`}
                    className="font-semibold text-[#404041] hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                  >
                    New doc
                  </Link>
                  <Link
                    href={`/documents?folder=${encodeURIComponent(folder.name)}`}
                    className="font-bold text-[#D96B10] hover:text-[#F38020] dark:text-[#FDBA74]"
                  >
                    Browse files
                  </Link>
                </div>
              </div>
            </CardBody>
          </Card>
        ))}
        </div>
      )}
    </div>
  );
}
