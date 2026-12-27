import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F9FAFB] px-6 text-center dark:bg-[#09090B]">
      <p className="font-mono text-xs font-semibold text-[#F38020]">404</p>
      <h1 className="mt-2 font-display text-2xl font-bold text-[#1D1F20] dark:text-[#F4F4F5]">
        Page not found
      </h1>
      <p className="mt-1 max-w-md text-sm text-[#6B7280] dark:text-[#A1A1AA]">
        The requested MDX document or route does not exist in this repository.
      </p>
      <div className="mt-5 flex items-center gap-3">
        <Link
          href="/dashboard"
          className="inline-flex h-10 items-center rounded-lg bg-[#F38020] px-4 text-sm font-semibold text-[#1D1F20] hover:bg-[#D96B10]"
        >
          Go to Dashboard
        </Link>
        <Link
          href="/docs"
          className="inline-flex h-10 items-center rounded-lg border border-[#E5E7EB] bg-white px-4 text-sm font-medium text-[#1D1F20] hover:bg-[#F3F4F6] dark:border-[#27272A] dark:bg-[#111114] dark:text-[#F4F4F5]"
        >
          Browse Docs
        </Link>
      </div>
    </div>
  );
}
