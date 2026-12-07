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
      className="bg-[var(--surface-primary)] border border-[var(--border-default)] rounded-2xl p-4 sm:p-5 mts-shell-card flex flex-col justify-between min-w-0 transition-colors"
    >
      <div className="flex items-center justify-between gap-3 mb-4 pb-3 border-b border-[var(--border-subtle)]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-[var(--accent-subtle)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] border border-[var(--accent-border)] shrink-0">
            <TrendingUp className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-semibold text-[var(--text-primary)] truncate">
              7-Day Repair Intake Volume
            </h2>
            <p className="text-xs text-[var(--text-secondary)] truncate">
              Live registration trend in Nepal Standard Time
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span className="text-xs text-[var(--text-muted)] block">7-Day Total</span>
          <span className="text-sm sm:text-base font-bold text-[var(--accent-primary)] dark:text-[var(--accent-light)] tabular-nums">
            {totalWeekCount.toLocaleString()} Devices
          </span>
        </div>
      </div>

      {safeData.length === 0 ? (
        <div className="h-56 sm:h-64 flex flex-col items-center justify-center text-center rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--surface-secondary)] px-4">
          <TrendingUp className="w-7 h-7 text-[var(--text-muted)] mb-2" />
          <p className="text-sm font-medium text-[var(--text-primary)]">
            No intake records in the last 7 days
          </p>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            Daily intake counts will plot here as repairs are registered.
          </p>
        </div>
      ) : (
        <div className="h-56 sm:h-64 min-h-[224px] w-full min-w-0 overflow-hidden pt-2">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={safeData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id="intakeColorGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="var(--accent-primary)" stopOpacity={0.34} />
                  <stop offset="95%" stopColor="var(--accent-primary)" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid
                strokeDasharray="3 3"
                vertical={false}
                stroke="var(--border-subtle)"
              />
              <XAxis
                dataKey="day"
                tickLine={false}
                axisLine={false}
                tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                tick={{ fill: 'var(--text-muted)', fontSize: 12 }}
              />
              <Tooltip
                content={({ active, payload }) => {
                  if (active && payload && payload.length) {
                    const p = payload[0].payload;
                    return (
                      <div className="bg-[var(--modal-surface)] text-[var(--text-primary)] text-xs rounded-xl p-2.5 mts-popover-shadow border border-[var(--border-default)]">
                        <p className="font-semibold text-[var(--accent-primary)] dark:text-[var(--accent-light)]">{p.day}, {p.date}</p>
                        <p className="mt-1 flex items-center justify-between gap-3 text-[var(--text-secondary)]">
                          <span>Intake Volume:</span>
                          <span className="font-bold text-[var(--text-primary)] text-sm tabular-nums">{p.count} devices</span>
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
                stroke="var(--accent-primary)"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#intakeColorGradient)"
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
};
