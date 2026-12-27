'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { FileText, Search, X } from 'lucide-react';
import type { DocSummary } from '@/types/docs';
import { StatusLabel } from '@/components/ui/StatusLabel';
import { cachedFetchJson } from '@/lib/core/browser-cache';

interface SearchModalProps {
  open: boolean;
  onClose: () => void;
  targetBase?: '/docs' | '/editor';
  publishedOnly?: boolean;
}

export function SearchModal({
  open,
  onClose,
  targetBase = '/docs',
  publishedOnly = false,
}: SearchModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<DocSummary[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const controller = new AbortController();
    const statusParam = publishedOnly ? '&status=published' : '';
    const url = `/api/docs?q=${encodeURIComponent(query)}${statusParam}`;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const data = await cachedFetchJson<{ docs: DocSummary[] }>(url, {
          ttlMs: 45_000,
          staleGraceMs: 180_000,
          signal: controller.signal,
          onRevalidate: (fresh) => {
            if (!cancelled) {
              setResults((fresh as { docs: DocSummary[] }).docs.slice(0, 10));
            }
          },
        });
        if (!cancelled) {
          setResults(data.docs.slice(0, 10));
        }
      } catch {
        // Ignore aborted fetch
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }, 80);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [open, query, publishedOnly]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 px-4 pt-24 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Search documentation"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl border border-[#E5E7EB] bg-white shadow-xl dark:border-[#27272A] dark:bg-[#111114]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-[#E5E7EB] px-4 py-3 dark:border-[#27272A]">
          <Search className="h-4 w-4 shrink-0 text-[#6B7280] dark:text-[#A1A1AA]" aria-hidden="true" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search MDX pages by title, folder, tag, or author..."
            className="w-full bg-transparent text-sm text-[#1D1F20] placeholder-[#6B7280] focus:outline-none dark:text-[#F4F4F5] dark:placeholder-[#71717A]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#6B7280] hover:bg-[#F3F4F6] dark:text-[#A1A1AA] dark:hover:bg-[#18181B]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto p-2">
          {loading ? (
            <p className="px-3 py-6 text-center text-xs text-[#6B7280] dark:text-[#A1A1AA]">
              Searching repository...
            </p>
          ) : results.length === 0 ? (
            <p className="px-3 py-6 text-center text-xs text-[#6B7280] dark:text-[#A1A1AA]">
              No matching MDX documents found.
            </p>
          ) : (
            <ul className="space-y-1">
              {results.map((doc) => (
                <li key={doc.slug}>
                  <Link
                    href={`${targetBase}/${doc.slug}`}
                    onClick={onClose}
                    className="flex items-start justify-between gap-3 rounded-lg px-3 py-2.5 transition-colors hover:bg-[#F3F4F6] dark:hover:bg-[#18181B]"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <FileText
                        className="mt-0.5 h-4 w-4 shrink-0 text-[#6B7280] dark:text-[#A1A1AA]"
                        aria-hidden="true"
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-[#1D1F20] dark:text-[#F4F4F5]">
                          {doc.frontmatter.title}
                        </p>
                        <p className="truncate font-mono text-xs text-[#6B7280] dark:text-[#A1A1AA]">
                          {doc.slug}
                        </p>
                      </div>
                    </div>
                    <StatusLabel status={doc.frontmatter.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
