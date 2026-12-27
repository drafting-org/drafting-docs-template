'use client';

import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TimelinePoint } from '@/types/docs';
import { useTheme } from '@/components/theme/ThemeProvider';

interface DocsTimelineChartProps {
  data: TimelinePoint[];
  metric?: 'cumulativeDocs' | 'words';
}

interface TooltipPayloadEntry {
  value?: number;
  dataKey?: string;
  payload?: TimelinePoint;
}

function CustomTooltip({
  active,
  payload,
  metric,
}: {
  active?: boolean;
  payload?: TooltipPayloadEntry[];
  metric: 'cumulativeDocs' | 'words';
}) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0]?.payload;
  if (!point) return null;

  return (
    <div className="rounded-lg border border-[#E5E7EB] bg-white px-3 py-2 text-xs shadow-sm dark:border-[#27272A] dark:bg-[#18181B]">
      <p className="font-semibold text-[#1D1F20] dark:text-[#F4F4F5]">{point.date}</p>
      <p className="mt-1 text-[#404041] tabular-nums dark:text-[#D4D4D8]">
        {metric === 'cumulativeDocs'
          ? `Total docs: ${point.cumulativeDocs} (+${point.updatedDocs} updated)`
          : `Words updated: ${point.words.toLocaleString('en-US')}`}
      </p>
    </div>
  );
}

export function DocsTimelineChart({ data, metric = 'cumulativeDocs' }: DocsTimelineChartProps) {
  const { theme } = useTheme();
  const isDark = theme === 'dark';
  const gridColor = isDark ? '#27272A' : '#E5E7EB';
  const axisColor = isDark ? '#A1A1AA' : '#6B7280';

  if (data.length === 0) {
    return (
      <div className="flex h-64 items-center justify-center text-xs text-[#6B7280] dark:text-[#A1A1AA]">
        No timeline data in this date window.
      </div>
    );
  }

  return (
    <div className="h-64 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id="draftingOrangeFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor="#F38020" stopOpacity={isDark ? 0.35 : 0.24} />
              <stop offset="95%" stopColor="#F38020" stopOpacity={0.02} />
            </linearGradient>
          </defs>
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
          <Tooltip content={<CustomTooltip metric={metric} />} />
          <Area
            type="monotone"
            dataKey={metric}
            stroke="#F38020"
            strokeWidth={2}
            fill="url(#draftingOrangeFill)"
            activeDot={{ r: 4, fill: '#F38020', stroke: isDark ? '#111114' : '#FFFFFF', strokeWidth: 2 }}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
