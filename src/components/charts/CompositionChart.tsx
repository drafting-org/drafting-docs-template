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
import type { StructurePoint } from '@/types/docs';
import { useTheme } from '@/components/theme/ThemeProvider';

function CustomTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: Array<{ payload?: StructurePoint }>;
}) {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs shadow-sm dark:border-[#27272A] dark:bg-[#18181B]">
      <p className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">{item.element}</p>
      <p className="mt-0.5 text-[#404041] tabular-nums dark:text-[#D4D4D8]">{item.count} total</p>
    </div>
  );
}

export function CompositionChart({ data }: { data: StructurePoint[] }) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#27272A' : '#E5E7EB';
  const axisColor = isDark ? '#A1A1AA' : '#6B7280';

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 6, right: 18, left: 12, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={gridColor} horizontal={false} />
          <XAxis
            type="number"
            allowDecimals={false}
            tick={{ fontSize: 11, fill: axisColor }}
            tickLine={false}
            axisLine={{ stroke: gridColor }}
          />
          <YAxis
            type="category"
            dataKey="element"
            width={92}
            tick={{ fontSize: 11, fill: axisColor }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: isDark ? '#1F1F23' : '#F3F4F6' }} />
          <Bar dataKey="count" fill="#FAAE40" radius={[0, 6, 6, 0]} maxBarSize={22} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
