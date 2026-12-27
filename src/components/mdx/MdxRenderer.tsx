'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Check, Copy } from 'lucide-react';
import { parseMdxBlocks, type MdxBlock } from '@/lib/markdown';
import { sanitizeHref } from '@/lib/format';

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\)|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];

    if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key++} className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key++}
          className="rounded border border-[#E5E7EB] bg-[#F3F4F6] px-1.5 py-0.5 font-mono text-[0.85em] text-[#1D1F20] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#E4E4E7]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch) {
        const label = linkMatch[1];
        const safeHref = sanitizeHref(linkMatch[2]);
        if (!safeHref) {
          nodes.push(label);
        } else if (safeHref.startsWith('/') || safeHref.startsWith('#')) {
          nodes.push(
            <Link
              key={key++}
              href={safeHref}
              className="font-medium text-[#D96B10] underline decoration-[#F38020]/40 underline-offset-2 hover:text-[#F38020]"
            >
              {label}
            </Link>
          );
        } else {
          nodes.push(
            <a
              key={key++}
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium text-[#D96B10] underline decoration-[#F38020]/40 underline-offset-2 hover:text-[#F38020]"
            >
              {label}
            </a>
          );
        }
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else {
      nodes.push(token);
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked in non-HTTPS contexts
    }
  };

  return (
    <div className="my-5 overflow-hidden rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] dark:border-[#27272A] dark:bg-[#0D0D10]">
      <div className="flex items-center justify-between border-b border-[#E5E7EB] bg-white px-4 py-2 dark:border-[#27272A] dark:bg-[#141417]">
        <span className="font-mono text-xs font-medium text-[#6B7280] dark:text-[#A1A1AA]">
          {language}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-[#404041] transition-colors hover:bg-[#F3F4F6] dark:text-[#A1A1AA] dark:hover:bg-[#222226]"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-6 text-[#1D1F20] dark:text-[#E4E4E7]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderBlock(block: MdxBlock, index: number): ReactNode {
  switch (block.type) {
    case 'heading':
      if (block.level === 1) {
        return (
          <h1
            key={index}
            id={block.id}
            className="mb-4 mt-1 scroll-mt-24 font-display text-3xl font-bold tracking-tight text-[#1D1F20] dark:text-[#F4F4F5]"
          >
            {renderInline(block.text)}
          </h1>
        );
      }
      if (block.level === 2) {
        return (
          <h2
            key={index}
            id={block.id}
            className="mb-3 mt-8 scroll-mt-24 border-b border-[#E5E7EB] pb-2 font-display text-xl font-bold tracking-tight text-[#1D1F20] dark:border-[#27272A] dark:text-[#F4F4F5]"
          >
            {renderInline(block.text)}
          </h2>
        );
      }
      if (block.level === 3) {
        return (
          <h3
            key={index}
            id={block.id}
            className="mb-2 mt-6 scroll-mt-24 font-display text-base font-bold text-[#1D1F20] dark:text-[#F4F4F5]"
          >
            {renderInline(block.text)}
          </h3>
        );
      }
      return (
        <h4
          key={index}
          id={block.id}
          className="mb-2 mt-5 text-sm font-semibold text-[#1D1F20] dark:text-[#F4F4F5]"
        >
          {renderInline(block.text)}
        </h4>
      );

    case 'paragraph':
      return (
        <p key={index} className="my-3.5 text-[15px] leading-7 text-[#404041] dark:text-[#D4D4D8]">
          {renderInline(block.text)}
        </p>
      );

    case 'code':
      return <CodeBlock key={index} language={block.language} code={block.code} />;

    case 'blockquote':
      return (
        <blockquote
          key={index}
          className="my-5 rounded-xl border border-[#E5E7EB] bg-[#F9FAFB] px-4 py-3 text-sm leading-6 text-[#404041] dark:border-[#27272A] dark:bg-[#16161A] dark:text-[#D4D4D8]"
        >
          {block.lines.map((line, i) => (
            <p key={i} className={i > 0 ? 'mt-1.5' : ''}>
              {renderInline(line)}
            </p>
          ))}
        </blockquote>
      );

    case 'ul':
      return (
        <ul
          key={index}
          className="my-3.5 list-disc space-y-1.5 pl-6 text-[15px] leading-6 text-[#404041] dark:text-[#D4D4D8]"
        >
          {block.items.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ul>
      );

    case 'ol':
      return (
        <ol
          key={index}
          className="my-3.5 list-decimal space-y-1.5 pl-6 text-[15px] leading-6 text-[#404041] dark:text-[#D4D4D8]"
        >
          {block.items.map((item, i) => (
            <li key={i}>{renderInline(item)}</li>
          ))}
        </ol>
      );

    case 'table':
      return (
        <div
          key={index}
          className="my-5 overflow-x-auto rounded-xl border border-[#E5E7EB] dark:border-[#27272A]"
        >
          <table className="w-full min-w-[460px] border-collapse text-left text-sm">
            <thead className="border-b border-[#E5E7EB] bg-[#F9FAFB] dark:border-[#27272A] dark:bg-[#16161A]">
              <tr>
                {block.headers.map((header, i) => (
                  <th
                    key={i}
                    className="px-4 py-2.5 text-xs font-semibold text-[#1D1F20] dark:text-[#F4F4F5]"
                  >
                    {renderInline(header)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E7EB] bg-white dark:divide-[#27272A] dark:bg-[#111114]">
              {block.rows.map((row, rowIndex) => (
                <tr key={rowIndex}>
                  {row.map((cell, cellIndex) => (
                    <td
                      key={cellIndex}
                      className="px-4 py-2.5 text-sm text-[#404041] dark:text-[#D4D4D8]"
                    >
                      {renderInline(cell)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );

    case 'hr':
      return <hr key={index} className="my-8 border-[#E5E7EB] dark:border-[#27272A]" />;
  }
}

export function MdxRenderer({ content }: { content: string }) {
  const blocks = parseMdxBlocks(content);
  return <article className="min-w-0">{blocks.map(renderBlock)}</article>;
}
