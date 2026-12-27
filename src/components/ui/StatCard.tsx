import type { ReactNode } from 'react';

type StatTone = 'orange' | 'info' | 'warning' | 'success';

const TONE_CLASSES: Record<StatTone, string> = {
  orange: 'bg-[#FAAE40]/35 text-[#D96B10] dark:bg-[#F38020]/20 dark:text-[#FDBA74]',
  info: 'bg-[#E0F2FE] text-[#0C4A6E] dark:bg-sky-500/20 dark:text-sky-300',
  warning: 'bg-[#FEF3C7] text-[#78350F] dark:bg-amber-500/20 dark:text-amber-300',
  success: 'bg-[#DCFCE7] text-[#14532D] dark:bg-emerald-500/20 dark:text-emerald-300',
};

interface StatCardProps {
  label: string;
  value: string | number;
  helper: string;
  icon?: ReactNode;
  tone?: StatTone;
}

export function StatCard({ label, value, helper, icon, tone = 'orange' }: StatCardProps) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-[14px] border border-[#E5E7EB] bg-white p-4 transition-colors hover:border-[#F38020]/50 dark:border-[#27272A] dark:bg-[#111114]">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="text-[11px] font-bold uppercase tracking-[0.04em] text-[#404041] dark:text-[#A1A1AA]">
          {label}
        </span>
        <span className="font-display text-[22px] font-bold leading-[28px] tracking-[-0.2px] text-[#1D1F20] tabular-nums dark:text-[#F4F4F5]">
          {value}
        </span>
        <span className="truncate text-[12px] font-medium text-[#404041] dark:text-[#A1A1AA]">
          {helper}
        </span>
      </div>
      {icon ? (
        <span
          className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] ${TONE_CLASSES[tone]}`}
        >
          {icon}
        </span>
      ) : null}
    </div>
  );
}
