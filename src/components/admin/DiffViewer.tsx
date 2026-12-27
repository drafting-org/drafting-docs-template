'use client';

import { useMemo, useState } from 'react';
import { FileCode2, FileMinus2, FilePlus2 } from 'lucide-react';
import { computeLineDiff, type LineDiffSummary } from '@/lib/core/versionControl';

export interface DiffViewerProps {
  diff?: LineDiffSummary;
  oldText?: string;
  newText?: string;
  filePath?: string;
  status?: 'added' | 'modified' | 'deleted';
  maxHeightClass?: string;
  defaultChangesOnly?: boolean;
}

export function DiffViewer({
  diff,
  oldText = '',
  newText = '',
  filePath,
  status = 'modified',
  maxHeightClass = 'max-h-[420px]',
  defaultChangesOnly = true,
}: DiffViewerProps) {
  const [changesOnly, setChangesOnly] = useState(defaultChangesOnly);

  const resolvedDiff = useMemo(() => {
    if (diff) return diff;
    return computeLineDiff(oldText, newText);
  }, [diff, oldText, newText]);

  const visibleLines = useMemo(() => {
    if (!changesOnly || resolvedDiff.lines.length <= 24) {
      return resolvedDiff.lines.map((line, index) => ({
        kind: 'line' as const,
        line,
        key: `${index}:${line.oldLine ?? 'x'}:${line.newLine ?? 'x'}`,
      }));
    }

    // Keep +/- lines plus 3 lines of surrounding context
    const keep = new Set<number>();
    resolvedDiff.lines.forEach((line, idx) => {
      if (line.type !== 'context') {
        for (let offset = -3; offset <= 3; offset += 1) {
          const target = idx + offset;
          if (target >= 0 && target < resolvedDiff.lines.length) {
            keep.add(target);
          }
        }
      }
    });

    if (keep.size === 0) {
      return resolvedDiff.lines.slice(0, 20).map((line, index) => ({
        kind: 'line' as const,
        line,
        key: `${index}:${line.oldLine ?? 'x'}:${line.newLine ?? 'x'}`,
      }));
    }

    const items: Array<
      | { kind: 'line'; line: (typeof resolvedDiff.lines)[number]; key: string }
      | { kind: 'gap'; skipped: number; key: string }
    > = [];

    let lastIncluded = -1;
    resolvedDiff.lines.forEach((line, idx) => {
      if (!keep.has(idx)) return;
      if (idx - lastIncluded > 1) {
        items.push({
          kind: 'gap',
          skipped: idx - lastIncluded - 1,
          key: `gap:${lastIncluded}:${idx}`,
        });
      }
      items.push({
        kind: 'line',
        line,
        key: `${idx}:${line.oldLine ?? 'x'}:${line.newLine ?? 'x'}`,
      });
      lastIncluded = idx;
    });

    if (resolvedDiff.lines.length - 1 > lastIncluded) {
      items.push({
        kind: 'gap',
        skipped: resolvedDiff.lines.length - 1 - lastIncluded,
        key: `gap:end:${lastIncluded}`,
      });
    }

    return items;
  }, [changesOnly, resolvedDiff]);

  const StatusIcon =
    status === 'added' ? FilePlus2 : status === 'deleted' ? FileMinus2 : FileCode2;

  const statusColor =
    status === 'added'
      ? 'text-emerald-700 dark:text-emerald-400'
      : status === 'deleted'
        ? 'text-red-700 dark:text-red-400'
        : 'text-amber-700 dark:text-amber-400';

  return (
    <div className="overflow-hidden rounded-xl border border-[#E4E4E7] bg-white dark:border-[#27272A] dark:bg-[#0C0C0F]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4E4E7] bg-[#F9FAFB] px-4 py-2.5 dark:border-[#27272A] dark:bg-[#141418]">
        <div className="flex min-w-0 items-center gap-2 text-xs">
          <StatusIcon className={`h-3.5 w-3.5 shrink-0 ${statusColor}`} aria-hidden="true" />
          <span className="truncate font-mono font-medium text-[#18181B] dark:text-[#F4F4F5]">
            {filePath || 'Document diff'}
          </span>
          <span aria-hidden="true" className="text-[#A1A1AA]">
            ·
          </span>
          <span className={`font-medium capitalize ${statusColor}`}>{status}</span>
        </div>

        <div className="flex items-center gap-3 text-xs">
          <span className="font-mono font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
            +{resolvedDiff.additions}
          </span>
          <span className="font-mono font-semibold tabular-nums text-red-700 dark:text-red-400">
            -{resolvedDiff.deletions}
          </span>

          {resolvedDiff.lines.length > 24 ? (
            <button
              type="button"
              onClick={() => setChangesOnly((prev) => !prev)}
              className="cursor-pointer rounded-md border border-[#E4E4E7] bg-white px-2.5 py-1 text-[11px] font-medium text-[#52525B] transition-colors hover:border-[#D4D4D8] hover:text-[#18181B] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
            >
              {changesOnly ? 'Show full file' : 'Changes only'}
            </button>
          ) : null}
        </div>
      </div>

      {resolvedDiff.lines.length === 0 ? (
        <div className="px-4 py-6 text-center text-xs text-[#71717A] dark:text-[#A1A1AA]">
          No line-level changes detected.
        </div>
      ) : (
        <div className={`overflow-auto font-mono text-[12px] leading-[20px] ${maxHeightClass}`}>
          <table className="w-full min-w-[540px] border-collapse">
            <tbody>
              {visibleLines.map((item) => {
                if (item.kind === 'gap') {
                  return (
                    <tr
                      key={item.key}
                      className="border-y border-[#E4E4E7]/70 bg-[#F4F4F5]/70 text-[#71717A] dark:border-[#27272A]/70 dark:bg-[#18181B]/70 dark:text-[#71717A]"
                    >
                      <td colSpan={4} className="px-4 py-1 text-[11px]">
                        ⋯ {item.skipped} unchanged {item.skipped === 1 ? 'line' : 'lines'}
                      </td>
                    </tr>
                  );
                }

                const { line } = item;
                const rowBg =
                  line.type === 'add'
                    ? 'bg-emerald-50/85 dark:bg-emerald-950/30'
                    : line.type === 'remove'
                      ? 'bg-red-50/85 dark:bg-red-950/30'
                      : 'bg-transparent';

                const gutterColor =
                  line.type === 'add'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : line.type === 'remove'
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-[#A1A1AA] dark:text-[#52525B]';

                const codeColor =
                  line.type === 'add'
                    ? 'text-emerald-950 dark:text-emerald-100'
                    : line.type === 'remove'
                      ? 'text-red-950 dark:text-red-100'
                      : 'text-[#27272A] dark:text-[#D4D4D8]';

                const sign = line.type === 'add' ? '+' : line.type === 'remove' ? '-' : ' ';

                return (
                  <tr key={item.key} className={rowBg}>
                    <td
                      className={`w-11 select-none px-2 py-0.5 text-right text-[11px] tabular-nums ${gutterColor}`}
                    >
                      {line.oldLine ?? ''}
                    </td>
                    <td
                      className={`w-11 select-none border-r border-[#E4E4E7]/70 px-2 py-0.5 text-right text-[11px] tabular-nums dark:border-[#27272A]/70 ${gutterColor}`}
                    >
                      {line.newLine ?? ''}
                    </td>
                    <td className={`w-6 select-none px-2 py-0.5 text-center font-semibold ${gutterColor}`}>
                      {sign}
                    </td>
                    <td className={`whitespace-pre px-2 py-0.5 ${codeColor}`}>
                      {line.content || ' '}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
