import React from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { TrendingUp } from 'lucide-react';
import { ChartIntakePoint } from './types';

interface RepairTrendsChartProps {
  data: ChartIntakePoint[];
  totalWeekCount: number;
}

export const RepairTrendsChart: React.FC<RepairTrendsChartProps> = ({ data, totalWeekCount }) => {
  const safeData = Array.isArray(data) ? data : [];

  return (
    <div
      id="repair-trends-chart-card"
      className="bg-[var(--surface)] border border-[var(--line)] rounded-2xl p-4 sm:p-5 mts-shell-card flex flex-col justify-between min-w-0 transition-colors"
    >
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--line)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)] shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-[var(--ink)] truncate">
              7-Day Repair Intake Volume
            </h2>
            <p className="text-xs text-[var(--ink-2)] truncate">
              Live registration trend in Nepal Standard Time
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span className="text-xs text-[var(--ink-2)] block">7-Day Total</span>
          <span className="text-sm sm:text-base font-bold text-[var(--brand)] tabular-nums">
            {totalWeekCount.toLocaleString()} Devices
          </span>
        </div>
      </div>

      {safeData.length === 0 ? (
        <div className="h-56 sm:h-64 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-[var(--line)] bg-[var(--raised)] px-4">
          <TrendingUp className="w-7 h-7 text-[var(--ink-2)] mb-2" />
          <p className="text-sm font-medium text-[var(--ink)]">
            No intake records in the last 7 days
          </p>
          <p className="text-xs text-[var(--ink-2)] mt-1">
            Daily intake counts will plot here as repairs are registered.
          </p>
        </div>
      ) : (
        <>
          <div className="h-56 sm:h-64 min-h-[224px] w-full min-w-0 overflow-hidden pt-2" role="img" aria-label={`7-Day Repair Intake Volume: ${totalWeekCount.toLocaleString()} total devices`}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={safeData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="var(--line)"
                />
                <XAxis
                  dataKey="day"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--ink-2)', fontSize: 12 }}
                />
                <YAxis
                  allowDecimals={false}
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: 'var(--ink-2)', fontSize: 12 }}
                />
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const p = payload[0].payload;
                      return (
                        <div className="bg-[var(--raised)] text-[var(--ink)] text-xs rounded-xl p-2.5 shadow-[var(--shadow)] border border-[var(--line-strong)]">
                          <p className="font-semibold text-[var(--brand)]">{p.day}, {p.date}</p>
                          <p className="mt-1 flex items-center justify-between gap-3 text-[var(--ink-2)]">
                            <span>Intake Volume:</span>
                            <span className="font-bold text-[var(--ink)] text-sm tabular-nums">{p.count} devices</span>
                          </p>
                        </div>
                      );
                    }
                    return null;
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="count"
                  stroke="var(--brand)"
                  strokeWidth={2}
                  fillOpacity={0.7}
                  fill="var(--brand-soft)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <table className="sr-only">
            <caption>7-Day Repair Intake Volume</caption>
            <thead>
              <tr>
                <th>Day</th>
                <th>Intake Count</th>
              </tr>
            </thead>
            <tbody>
              {safeData.map((p) => (
                <tr key={p.date || p.day}>
                  <td>{p.day} ({p.date})</td>
                  <td>{p.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
};
