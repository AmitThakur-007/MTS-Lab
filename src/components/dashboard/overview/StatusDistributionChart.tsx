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
import { REPAIR_STATUS_LABELS } from '@/lib/repairStatus';

interface StatusDistributionChartProps {
  statusBreakdown: Record<string, number>;
  title?: string;
  subtitle?: string;
  clickable?: boolean;
}

const STATUS_META: Record<string, { label: string; color: string }> = {
  PENDING: { label: REPAIR_STATUS_LABELS.PENDING, color: 'var(--warn)' },
  RECEIVED: { label: 'Received', color: 'var(--brand)' },
  DIAGNOSING: { label: REPAIR_STATUS_LABELS.DIAGNOSING, color: 'var(--info)' },
  IN_PROCESS: { label: REPAIR_STATUS_LABELS.IN_PROCESS, color: 'var(--info)' },
  WAITING_FOR_PARTS: { label: REPAIR_STATUS_LABELS.WAITING_FOR_PARTS, color: 'var(--warn)' },
  TESTING: { label: REPAIR_STATUS_LABELS.TESTING, color: 'var(--brand)' },
  REPAIRED: { label: REPAIR_STATUS_LABELS.REPAIRED, color: 'var(--ok)' },
  REPROBLEM_FIXED: { label: REPAIR_STATUS_LABELS.REPROBLEM_FIXED, color: 'var(--ok)' },
  READY_FOR_PICKUP: { label: 'Ready Pickup', color: 'var(--ok)' },
  DELIVERED: { label: 'Delivered', color: 'var(--ok)' },
  COMPLETED: { label: 'Completed', color: 'var(--ok)' },
  RE_PROBLEM: { label: 'Re-Problem', color: 'var(--bad)' },
  CANNOT_REPAIR: { label: REPAIR_STATUS_LABELS.CANNOT_REPAIR, color: 'var(--ink-3)' },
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
          color: 'var(--brand)',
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
      className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 mts-shell-card flex flex-col justify-between min-w-0 transition-colors"
    >
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--line)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)] shrink-0">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-[var(--ink)] truncate">
              {title}
            </h2>
            <p className="text-xs text-[var(--ink-2)] truncate">
              {subtitle}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span className="text-xs text-[var(--ink-2)] block">Tracked Jobs</span>
          <span className="text-sm sm:text-base font-bold text-[var(--brand)] tabular-nums">
            {totalCount.toLocaleString()}
          </span>
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="h-56 sm:h-64 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-[var(--line)] bg-[var(--raised)] px-4">
          <BarChart3 className="w-7 h-7 text-[var(--ink-2)] mb-2" />
          <p className="text-sm font-medium text-[var(--ink)]">
            No status distribution data available
          </p>
          <p className="text-xs text-[var(--ink-2)] mt-1">
            Status stages will appear automatically once repair tickets enter the workflow.
          </p>
        </div>
      ) : (
        <>
          <div className="h-56 sm:h-64 min-h-[224px] w-full min-w-0 overflow-hidden pt-1" role="img" aria-label={`${title}: ${totalCount.toLocaleString()} tracked repair jobs across ${chartData.length} stages`}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  horizontal={false}
                  stroke="var(--line)"
                />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--ink-2)', fontSize: 11 }}
                />
                <YAxis
                  type="category"
                  dataKey="label"
                  width={96}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--ink-2)', fontSize: 11, fontWeight: 500 }}
                />
                <Tooltip
                  cursor={{ fill: 'var(--brand-soft)' }}
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const item = payload[0].payload;
                      const share = totalCount > 0 ? Math.round((item.count / totalCount) * 100) : 0;
                      return (
                        <div className="bg-[var(--raised)] text-[var(--ink)] text-xs rounded-xl p-2.5 shadow-[var(--shadow)] border border-[var(--line-strong)]">
                          <p className="font-semibold text-[var(--brand)]">{item.label}</p>
                          <p className="mt-1 flex items-center justify-between gap-4 text-[var(--ink-2)]">
                            <span>Repair Jobs:</span>
                            <span className="font-bold text-[var(--ink)] tabular-nums">
                              {item.count.toLocaleString()} ({share}%)
                            </span>
                          </p>
                          {clickable && (
                            <p className="mt-1 text-[11px] text-[var(--ink-2)]">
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
          <table className="sr-only">
            <caption>{title}</caption>
            <thead>
              <tr>
                <th>Status</th>
                <th>Count</th>
              </tr>
            </thead>
            <tbody>
              {chartData.map((entry) => (
                <tr key={entry.status}>
                  <td>{entry.label}</td>
                  <td>{entry.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
};
