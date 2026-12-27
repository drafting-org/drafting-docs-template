'use client';

import { useState, type FormEvent } from 'react';
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';

export interface AdminLoginGateProps {
  siteName?: string;
  authMode: 'env' | 'claimed' | 'unclaimed';
  homeHref?: string;
  docsHref?: string;
  onAuthenticated: () => void;
}

export function AdminLoginGate({
  siteName = 'Drafting Docs',
  authMode,
  homeHref = '/',
  docsHref = '/docs',
  onAuthenticated,
}: AdminLoginGateProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isFirstRunSetup = authMode === 'unclaimed';

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);

    if (!password.trim()) {
      setError('Enter your admin password.');
      return;
    }

    if (isFirstRunSetup) {
      if (password.trim().length < 8) {
        setError('Admin password must be at least 8 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: isFirstRunSetup ? 'claim' : 'login',
          password,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        authenticated?: boolean;
        error?: string;
      };
      if (!res.ok || !data.authenticated) {
        setError(data.error || 'Authentication failed.');
        return;
      }
      onAuthenticated();
    } catch {
      setError('Network error while verifying admin credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col justify-between bg-[#F9FAFB] px-4 py-8 text-[#1D1F20] dark:bg-[#09090B] dark:text-[#F4F4F5]">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-6">
        <a
          href={homeHref}
          className="font-display text-[17px] font-bold tracking-tight text-[#1D1F20] whitespace-nowrap shrink-0 dark:text-[#F4F4F5]"
        >
          {siteName}
        </a>
        <nav className="flex items-center gap-5 text-[13px] font-medium text-[#404041] dark:text-[#A1A1AA]">
          <a
            href={docsHref}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1D1F20] dark:hover:text-[#F4F4F5]"
          >
            Docs Reader
          </a>
          <a
            href={homeHref}
            className="whitespace-nowrap shrink-0 transition-colors hover:text-[#1D1F20] dark:hover:text-[#F4F4F5]"
          >
            Home
          </a>
        </nav>
      </header>

      <main className="mx-auto my-auto w-full max-w-md py-12">
        <section className="rounded-[14px] border border-[#E5E7EB] bg-white p-7 dark:border-[#27272A] dark:bg-[#111114]">
          <div className="mb-6 flex flex-col gap-2">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-[10px] bg-[#FAAE40]/25 text-[#D96B10] dark:bg-[#F38020]/20 dark:text-[#FDBA74]">
              {isFirstRunSetup ? (
                <ShieldCheck className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Lock className="h-5 w-5" aria-hidden="true" />
              )}
            </span>
            <h1 className="font-display text-[22px] font-bold leading-[28px] tracking-[-0.2px] text-[#1D1F20] dark:text-[#F4F4F5]">
              {isFirstRunSetup ? 'Claim Admin Workspace' : 'Admin Panel Sign In'}
            </h1>
            <p className="text-[14px] leading-[21px] text-[#404041] dark:text-[#A1A1AA]">
              {isFirstRunSetup
                ? 'Set an admin password to protect your workspace and unlock GitHub App manifest setup.'
                : authMode === 'env'
                  ? 'Enter your configured ADMIN_PASSWORD to access GitHub setup and repository controls.'
                  : 'Enter your admin password to manage your GitHub App and documentation repository.'}
            </p>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
            <label className="flex flex-col gap-1.5">
              <span className="text-[12px] font-semibold text-[#404041] dark:text-[#A1A1AA]">
                {isFirstRunSetup ? 'Create Admin Password' : 'Admin Password'}
              </span>
              <div className="relative flex items-center">
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete={isFirstRunSetup ? 'new-password' : 'current-password'}
                  placeholder={isFirstRunSetup ? 'Minimum 8 characters' : 'Enter password'}
                  className="h-11 w-full rounded-[10px] border border-[#E5E7EB] bg-[#F9FAFB] pl-3.5 pr-11 text-[14px] font-medium text-[#1D1F20] transition-colors focus:border-[#F38020] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F38020]/30 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5] dark:focus:bg-[#111114]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2 inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-md text-[#6B7280] transition-colors hover:text-[#1D1F20] dark:text-[#A1A1AA] dark:hover:text-[#F4F4F5]"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
            </label>

            {isFirstRunSetup ? (
              <label className="flex flex-col gap-1.5">
                <span className="text-[12px] font-semibold text-[#404041] dark:text-[#A1A1AA]">
                  Confirm Password
                </span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  autoComplete="new-password"
                  placeholder="Re-enter admin password"
                  className="h-11 w-full rounded-[10px] border border-[#E5E7EB] bg-[#F9FAFB] px-3.5 text-[14px] font-medium text-[#1D1F20] transition-colors focus:border-[#F38020] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#F38020]/30 dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#F4F4F5] dark:focus:bg-[#111114]"
                />
              </label>
            ) : null}

            {error ? (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-[10px] border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={submitting}
              className="mt-1 inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-[10px] bg-[#F38020] px-4 text-[14px] font-semibold text-[#1D1F20] transition-colors hover:bg-[#D96B10] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F38020]/60 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span>
                {submitting
                  ? 'Verifying...'
                  : isFirstRunSetup
                    ? 'Set Password & Continue'
                    : 'Sign In to Admin'}
              </span>
              <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
            </button>
          </form>
        </section>
      </main>

      <footer className="mx-auto w-full max-w-5xl text-center text-[12px] text-[#6B7280] dark:text-[#71717A]">
        Protected Admin Gate · {siteName}
      </footer>
    </div>
  );
}
