'use client';

import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { StatusPoint } from '@/types/docs';

interface StatusDonutChartProps {
  data: StatusPoint[];
}

function CustomTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: StatusPoint }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs shadow-sm dark:border-[#27272A] dark:bg-[#18181B]">
      <p className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">{item.label}</p>
      <p className="mt-0.5 text-[#404041] tabular-nums dark:text-[#D4D4D8]">
        {item.count} {item.count === 1 ? 'document' : 'documents'}
      </p>
    </div>
  );
}

export function StatusDonutChart({ data }: StatusDonutChartProps) {
  const activeSlices = data.filter((item) => item.count > 0);
  const total = data.reduce((sum, item) => sum + item.count, 0);

  if (total === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-[#6B7280] dark:text-[#A1A1AA]">
        Add MDX files to see status distribution.
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
      <div className="relative h-52 w-52 shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={activeSlices}
              dataKey="count"
              nameKey="label"
              cx="50%"
              cy="50%"
              innerRadius={56}
              outerRadius={82}
              paddingAngle={2}
              strokeWidth={0}
            >
              {activeSlices.map((entry) => (
                <Cell key={entry.status} fill={entry.color} />
              ))}
            </Pie>
            <Tooltip content={<CustomTooltip />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-2xl font-bold text-[#1D1F20] tabular-nums dark:text-[#F4F4F5]">
            {total}
          </span>
          <span className="text-[11px] text-[#6B7280] dark:text-[#A1A1AA]">Total docs</span>
        </div>
      </div>

      <div className="w-full flex-1 space-y-2.5">
        {data.map((item) => {
          const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
          return (
            <div key={item.status} className="flex items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2">
                <span
                  className="h-2.5 w-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: item.color }}
                  aria-hidden="true"
                />
                <span className="font-medium text-[#1D1F20] dark:text-[#F4F4F5]">{item.label}</span>
              </div>
              <span className="font-mono text-[#6B7280] tabular-nums dark:text-[#A1A1AA]">
                {item.count} ({pct}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
