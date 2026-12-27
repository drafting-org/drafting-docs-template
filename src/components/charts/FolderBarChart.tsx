'use client';

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { FolderStatPoint } from '@/types/docs';
import { useTheme } from '@/components/theme/ThemeProvider';

interface FolderBarChartProps {
  data: FolderStatPoint[];
  metric?: 'docs' | 'words';
}

function CustomTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: FolderStatPoint }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs shadow-sm dark:border-[#27272A] dark:bg-[#18181B]">
      <p className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">{item.label}</p>
      <div className="mt-1 space-y-0.5 text-[#404041] tabular-nums dark:text-[#D4D4D8]">
        <p>Documents: {item.docs}</p>
        <p>Published: {item.published}</p>
        <p>Draft / Review: {item.draft}</p>
        <p>Words: {item.words.toLocaleString('en-US')}</p>
      </div>
    </div>
  );
}

export function FolderBarChart({ data, metric = 'docs' }: FolderBarChartProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#27272A' : '#E5E7EB';
  const axisColor = isDark ? '#A1A1AA' : '#6B7280';

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-[#6B7280] dark:text-[#A1A1AA]">
        No folders created yet.
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} vertical={false} />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: axisColor }}
            tickLine={false}
            axisLine={{ stroke: gridColor }}
          />
          <YAxis
            allowDecimals={false}
            tick={{ fontSize: 11, fill: axisColor }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: isDark ? '#1F1F23' : '#F3F4F6' }} />
          {metric === 'docs' ? (
            <>
              <Bar dataKey="published" stackId="a" fill="#15803D" radius={[0, 0, 0, 0]} maxBarSize={42} />
              <Bar dataKey="draft" stackId="a" fill="#F38020" radius={[6, 6, 0, 0]} maxBarSize={42} />
            </>
          ) : (
            <Bar dataKey="words" fill="#F38020" radius={[6, 6, 0, 0]} maxBarSize={44} />
          )}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
