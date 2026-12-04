import React, { useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from 'recharts';
import { BarChart3 } from 'lucide-react';

interface StatusDistributionChartProps {
  statusBreakdown: Record<string, number>;
  title?: string;
  subtitle?: string;
  clickable?: boolean;
}

const STATUS_META: Record<string, { label: string; color: string }> = {
  PENDING: { label: 'Pending', color: '#f59e0b' },
  RECEIVED: { label: 'Received', color: '#6366f1' },
  DIAGNOSING: { label: 'Diagnosing', color: '#8b5cf6' },
  IN_PROCESS: { label: 'In Repair', color: '#3b82f6' },
  WAITING_FOR_PARTS: { label: 'Wait Parts', color: '#ec4899' },
  REPAIRED: { label: 'Repaired', color: '#14b8a6' },
  READY_FOR_PICKUP: { label: 'Ready Pickup', color: '#10b981' },
  DELIVERED: { label: 'Delivered', color: '#059669' },
  COMPLETED: { label: 'Completed', color: '#22c55e' },
  RE_PROBLEM: { label: 'Re-Problem', color: '#ef4444' },
  CANNOT_REPAIR: { label: 'Cannot Repair', color: '#64748b' },
};

export const StatusDistributionChart: React.FC<StatusDistributionChartProps> = ({
  statusBreakdown,
  title = 'Pipeline Status Distribution',
  subtitle = 'Click a bar to filter repair jobs by stage',
  clickable = true,
}) => {
  const navigate = useNavigate();

  const chartData = useMemo(() => {
    const entries = Object.entries(statusBreakdown || {})
      .filter(([, count]) => typeof count === 'number' && count > 0)
      .map(([status, count]) => {
        const normalized = status.toUpperCase();
        const meta = STATUS_META[normalized] || {
          label: normalized.replace(/_/g, ' '),
          color: '#6366f1',
        };
        return {
          status: normalized,
          label: meta.label,
          count,
          color: meta.color,
        };
      })
      .sort((a, b) => b.count - a.count);

    return entries;
  }, [statusBreakdown]);

  const totalCount = useMemo(
    () => chartData.reduce((sum, item) => sum + item.count, 0),
    [chartData]
  );

  return (
    <div
      id="status-distribution-chart-card"
      className="bg-white dark:bg-gray-900 border border-gray-200/80 dark:border-gray-800 rounded-xl p-4 sm:p-5 shadow-xs flex flex-col justify-between min-w-0"
    >
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-gray-100 dark:border-gray-800">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-lg bg-indigo-50 dark:bg-indigo-950/40 text-indigo-600 dark:text-indigo-400 shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-gray-900 dark:text-white truncate">
              {title}
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
              {subtitle}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span className="text-xs text-gray-400 dark:text-gray-500 block">Tracked Jobs</span>
          <span className="text-sm sm:text-base font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">
            {totalCount.toLocaleString()}
          </span>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="h-56 sm:h-64 flex flex-col items-center justify-center text-center rounded-lg border border-dashed border-gray-200 dark:border-gray-800 bg-gray-50/60 dark:bg-gray-800/30 px-4">
          <BarChart3 className="w-7 h-7 text-gray-400 dark:text-gray-500 mb-2" />
          <p className="text-sm font-medium text-gray-700 dark:text-gray-300">
            No status distribution data available
          </p>
          <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">
            Status stages will appear automatically once repair tickets enter the workflow.
          </p>
        </div>
      ) : (
        <div className="h-56 sm:h-64 min-h-[224px] w-full min-w-0 overflow-hidden pt-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={chartData}
              layout="vertical"
              margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
            >
              <CartesianGrid
                strokeDasharray="3 3"
                horizontal={false}
                stroke="currentColor"
                className="text-gray-200 dark:text-gray-800"
              />
              <XAxis
                type="number"
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                tick={{ fill: '#94a3b8', fontSize: 11 }}
              />
              <YAxis
                type="category"
                dataKey="label"
                width={96}
                tickLine={false}
                axisLine={false}
                tick={{ fill: '#64748b', fontSize: 11, fontWeight: 500 }}
              />
              <Tooltip
                cursor={{ fill: 'rgba(99, 102, 241, 0.08)' }}
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const item = payload[0].payload;
                    const share = totalCount > 0 ? Math.round((item.count / totalCount) * 100) : 0;
                    return (
                      <div className="bg-slate-900 dark:bg-slate-800 text-white text-xs rounded-lg p-2.5 shadow-lg border border-slate-700">
                        <p className="font-semibold text-indigo-300">{item.label}</p>
                        <p className="mt-1 flex items-center justify-between gap-4 text-slate-200">
                          <span>Repair Jobs:</span>
                          <span className="font-bold text-white tabular-nums">
                            {item.count.toLocaleString()} ({share}%)
                          </span>
                        </p>
                        {clickable && (
                          <p className="mt-1 text-[10px] text-slate-400">
                            Click bar to filter queue
                          </p>
                        )}
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Bar
                dataKey="count"
                radius={[0, 6, 6, 0]}
                barSize={18}
                className={clickable ? 'cursor-pointer' : undefined}
                onClick={(entry: any) => {
                  if (clickable && entry?.status) {
                    navigate(`/dashboard/repairs?status=${encodeURIComponent(entry.status)}`);
                  }
                }}
              >
                {chartData.map((entry) => (
                  <Cell key={entry.status} fill={entry.color} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};
