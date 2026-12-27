'use client';

import Link from 'next/link';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/components/theme/ThemeProvider';

interface PublicHeaderProps {
  siteName: string;
}

export function PublicHeader({ siteName }: PublicHeaderProps) {
  const { theme, toggleTheme } = useTheme();

  return (
    <header className="sticky top-0 z-40 border-b border-[#E5E7EB] bg-white/90 backdrop-blur dark:border-[#27272A] dark:bg-[#09090B]/90">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
        <Link
          href="/"
          className="font-display text-lg font-bold tracking-tight text-[#1D1F20] whitespace-nowrap shrink-0 dark:text-[#F4F4F5]"
        >
          {siteName}
        </Link>

        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-6 text-sm font-medium text-[#404041] md:flex dark:text-[#A1A1AA]"
        >
          <Link
            href="/docs"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1D1F20] dark:hover:text-[#F4F4F5]"
          >
            Docs
          </Link>
          <Link
            href="/documents"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1D1F20] dark:hover:text-[#F4F4F5]"
          >
            Documents
          </Link>
          <Link
            href="/editor"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1D1F20] dark:hover:text-[#F4F4F5]"
          >
            Editor
          </Link>
          <Link
            href="/analytics"
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1D1F20] dark:hover:text-[#F4F4F5]"
          >
            Analytics
          </Link>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={toggleTheme}
            data-testid="theme-toggle"
            aria-label="Toggle color theme"
            aria-pressed={theme === 'dark'}
            title={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg border border-[#E5E7EB] text-[#404041] transition-colors hover:border-[#F38020] hover:bg-[#F3F4F6] active:scale-95 dark:border-[#27272A] dark:text-[#E4E4E7] dark:hover:border-[#F38020] dark:hover:bg-[#18181B]"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          <Link
            href="/dashboard"
            className="inline-flex h-9 items-center rounded-lg bg-[#F38020] px-4 text-xs font-semibold text-[#1D1F20] whitespace-nowrap shrink-0 transition-colors hover:bg-[#D96B10]"
          >
            Open Dashboard
          </Link>
        </div>
      </div>
    </header>
  );
}
