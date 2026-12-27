import type { ReactNode } from 'react';

interface EmptyStateProps {
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#D1D5DB] bg-[#F9FAFB] px-6 py-12 text-center dark:border-[#36383A] dark:bg-[#141417]">
      <h3 className="text-sm font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">{title}</h3>
      <p className="mt-1 max-w-md text-xs text-[#6B7280] dark:text-[#A1A1AA]">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading data">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="h-10 w-full animate-pulse rounded-lg bg-[#F3F4F6] dark:bg-[#1F1F23]"
        />
      ))}
    </div>
  );
}
