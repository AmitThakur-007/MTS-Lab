import React, { useState, useMemo, useEffect } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatNPR } from '@/lib/format';
import { Award, Smartphone, BarChart3, Layers } from 'lucide-react';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { Tooltip as UiTooltip } from '@/components/ui/tooltip';

interface RevenueChartsProps {
  trend: Array<{
    date: string;
    label: string;
    revenue: number;
    partsCost: number;
    damageCost: number;
    profit: number;
    count: number;
  }>;
  categoryBreakdown: Array<{
    category: string;
    revenue: number;
    cost: number;
    profit: number;
    count: number;
    percentage: number;
    margin: number;
  }>;
  brandBreakdown: Array<{
    brand: string;
    revenue: number;
    cost: number;
    profit: number;
    count: number;
    percentage: number;
  }>;
  technicianPerformance: Array<{
    id: string;
    name: string;
    role: string;
    revenue: number;
    cost: number;
    profit: number;
    completedCount: number;
    activeCount: number;
  }>;
  grossRevenue: number;
}

export const RevenueCharts: React.FC<RevenueChartsProps> = ({
  trend,
  categoryBreakdown,
  brandBreakdown,
  technicianPerformance,
}) => {
  const [activeChartTab, setActiveChartTab] = useState<'area' | 'bar'>('area');
  const [techPage, setTechPage] = useState(1);

  useEffect(() => {
    setTechPage((prev) => clampPage(prev, technicianPerformance?.length || 0, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [technicianPerformance?.length]);

  const paginatedTechnicians = useMemo(
    () => paginateArray(technicianPerformance || [], techPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [technicianPerformance, techPage]
  );

  const grossRevColor = 'var(--brand)';
  const profitColor = 'var(--ok)';
  const costColor = 'var(--warn)';
  const gridColor = 'var(--line)';
  const tickColor = 'var(--ink-2)';

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-[var(--raised)] text-[var(--ink)] p-3.5 rounded-xl shadow-[var(--shadow)] border border-[var(--line-strong)] text-xs space-y-1.5 min-w-[170px]">
          <p className="font-bold text-[var(--ink-2)] border-b border-[var(--line)] pb-1">{label}</p>
          {payload.map((entry: any, index: number) => (
            <div key={`item-${index}`} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-[var(--ink-2)]">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
                {entry.name}:
              </span>
              <span className="font-mono font-bold text-[var(--ink)] tabular-nums">
                {formatNPR(entry.value)}
              </span>
            </div>
          ))}
        </div>
      );
    }
    return null;
  };

  return (
    <div className="space-y-6 min-w-0">
      {/* 1. Main Financial Performance Chart & Category Mix */}
      <div className="grid gap-6 lg:grid-cols-12 min-w-0">
        {/* Left Column: Interactive Trend Graph */}
        <Card className="mts-surface-card lg:col-span-8 min-w-0 py-0 gap-0 rounded-2xl border border-[var(--line)] shadow-[var(--shadow)] bg-[var(--surface)] flex flex-col justify-between overflow-hidden">
          <CardHeader className="p-5 pb-3 border-b border-[var(--line)] bg-[var(--raised)]">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <CardTitle className="text-base font-bold text-[var(--ink)] tracking-tight flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[var(--brand)] shrink-0" />
                  Financial Inflow &amp; Profitability Trend
                </CardTitle>
                <CardDescription className="text-xs text-[var(--ink-2)] font-medium">
                  Authoritative daily/monthly timeline of collections, parts costs, and net workshop profit.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 bg-[var(--bg)] border border-[var(--line)] p-1 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setActiveChartTab('area')}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      activeChartTab === 'area'
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow)] border border-[var(--line)]'
                        : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Smooth Flow
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveChartTab('bar')}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                      activeChartTab === 'bar'
                        ? 'bg-[var(--surface)] text-[var(--ink)] shadow-[var(--shadow)] border border-[var(--line)]'
                        : 'text-[var(--ink-2)] hover:text-[var(--ink)]'
                    }`}
                  >
                    Bar Comparison
                  </button>
                </div>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-5 flex-1 min-h-[340px] min-w-0">
            {trend && trend.length > 0 ? (
              <>
                <div
                  role="img"
                  aria-label="Financial inflow, net profit, and parts cost chart"
                  className="h-[320px] min-h-[280px] w-full min-w-0 overflow-hidden"
                >
                  <ResponsiveContainer width="100%" height="100%">
                    {activeChartTab === 'area' ? (
                      <AreaChart data={trend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
                        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: tickColor }} />
                        <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: tickColor }} tickFormatter={(val) => `${val < 0 ? '-' : ''}NPR ${Math.abs(val) >= 1000 ? `${(Math.abs(val) / 1000).toFixed(0)}k` : Math.abs(val)}`} />
                        <Tooltip content={<CustomTooltip />} />
                        <Legend
                          wrapperStyle={{ fontSize: 12, paddingTop: 10 }}
                          formatter={(value) => <span className="text-[var(--ink)] font-semibold">{value}</span>}
                        />
                        <Area type="monotone" dataKey="revenue" name="Gross Revenue" stroke={grossRevColor} strokeWidth={2.5} fill="var(--brand-soft)" fillOpacity={0.35} />
                        <Area type="monotone" dataKey="profit" name="Net Profit" stroke={profitColor} strokeWidth={2.5} fill="var(--ok-soft)" fillOpacity={0.35} />
                        <Area type="monotone" dataKey="partsCost" name="Parts Cost" stroke={costColor} strokeWidth={2} fill="var(--warn-soft)" fillOpacity={0.3} strokeDasharray="4 4" />
                      </AreaChart>
                    ) : (
                      <BarChart data={trend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
                        <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: tickColor }} />
                        <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: tickColor }} tickFormatter={(val) => `${val < 0 ? '-' : ''}NPR ${Math.abs(val) >= 1000 ? `${(Math.abs(val) / 1000).toFixed(0)}k` : Math.abs(val)}`} />
                        <Tooltip content={<CustomTooltip />} />
                        <Legend
                          wrapperStyle={{ fontSize: 12, paddingTop: 10 }}
                          formatter={(value) => <span className="text-[var(--ink)] font-semibold">{value}</span>}
                        />
                        <Bar dataKey="revenue" name="Gross Revenue" fill={grossRevColor} radius={[6, 6, 0, 0]} maxBarSize={30} />
                        <Bar dataKey="profit" name="Net Profit" fill={profitColor} radius={[6, 6, 0, 0]} maxBarSize={30} />
                        <Bar dataKey="partsCost" name="Parts Cost" fill={costColor} radius={[6, 6, 0, 0]} maxBarSize={30} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
                <table className="sr-only">
                  <caption>Financial inflow, net profit, and parts cost by period</caption>
                  <thead>
                    <tr>
                      <th>Period</th>
                      <th>Gross Revenue</th>
                      <th>Net Profit</th>
                      <th>Parts Cost</th>
                    </tr>
                  </thead>
                  <tbody>
                    {trend.map((pt) => (
                      <tr key={pt.date || pt.label}>
                        <td>{pt.label}</td>
                        <td>{formatNPR(pt.revenue)}</td>
                        <td>{formatNPR(pt.profit)}</td>
                        <td>{formatNPR(pt.partsCost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : (
              <div className="h-[320px] flex items-center justify-center text-[var(--ink-2)] text-sm font-medium">
                No financial transactions recorded for this timeframe.
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right Column: Service & Repair Categories */}
        <Card className="mts-surface-card lg:col-span-4 min-w-0 py-0 gap-0 rounded-2xl border border-[var(--line)] shadow-[var(--shadow)] bg-[var(--surface)] flex flex-col justify-between overflow-hidden">
          <CardHeader className="p-5 pb-3 border-b border-[var(--line)] bg-[var(--raised)]">
            <CardTitle className="text-base font-bold text-[var(--ink)] tracking-tight flex items-center gap-2">
              <Layers className="w-4 h-4 text-[var(--brand)] shrink-0" />
              Service Category Breakdown
            </CardTitle>
            <CardDescription className="text-xs text-[var(--ink-2)] font-medium">
              Revenue distribution and profit margins by problem domain.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5 flex-1 overflow-y-auto max-h-[380px] space-y-4">
            {categoryBreakdown && categoryBreakdown.length > 0 ? (
              categoryBreakdown.map((item, idx) => (
                <div key={idx} className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs min-w-0">
                    <span className="font-bold text-[var(--ink)] leading-snug break-words min-w-0">
                      {item.category}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-bold text-[var(--ink)] tabular-nums whitespace-nowrap">
                        {formatNPR(item.revenue)}
                      </span>
                      <Badge variant="outline" className="bg-[var(--raised)] text-[11px] font-bold text-[var(--ink-2)] border-[var(--line)] px-1.5 py-0">
                        {item.percentage}%
                      </Badge>
                    </div>
                  </div>
                  <div className="w-full bg-[var(--raised)] h-2 rounded-full overflow-hidden flex border border-[var(--line)]">
                    <div
                      className="h-full bg-[var(--brand)] rounded-full transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(5, item.percentage))}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-[var(--ink-2)] min-w-0">
                    <span className="shrink-0">{item.count} tickets</span>
                    <span className="font-bold text-[var(--ok)] break-words">
                      Margin: {item.margin}% (Profit: {formatNPR(item.profit)})
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-12 text-center text-[var(--ink-2)] text-xs font-medium">
                No categorized repairs in this timeframe.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 2. Device Brand Mix & Technician Performance Leaderboard */}
      <div className="grid gap-6 xl:grid-cols-12 min-w-0">
        {/* Brand Distribution */}
        <Card className="mts-surface-card xl:col-span-5 min-w-0 py-0 gap-0 rounded-2xl border border-[var(--line)] shadow-[var(--shadow)] bg-[var(--surface)] overflow-hidden flex flex-col justify-between">
          <CardHeader className="p-5 pb-3 border-b border-[var(--line)] bg-[var(--raised)]">
            <CardTitle className="text-base font-bold text-[var(--ink)] tracking-tight flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-[var(--ink-2)] shrink-0" />
              Device Brand Share
            </CardTitle>
            <CardDescription className="text-xs text-[var(--ink-2)] font-medium">
              Market revenue distribution across smartphone manufacturers.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5 flex-1 min-w-0">
            {brandBreakdown && brandBreakdown.length > 0 ? (
              <div className="space-y-4 min-w-0">
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 min-w-0">
                  {brandBreakdown.slice(0, 6).map((b, i) => (
                    <div key={i} className="p-3 bg-[var(--raised)] rounded-xl border border-[var(--line)] flex flex-col justify-between min-w-0">
                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        <UiTooltip content={b.brand} side="top">
                          <span className="font-bold text-xs text-[var(--ink)] truncate">{b.brand}</span>
                        </UiTooltip>
                        <span className="text-[11px] font-bold px-1.5 py-0.5 rounded-md bg-[var(--surface)] text-[var(--ink-2)] border border-[var(--line)] shrink-0 tabular-nums">
                          {b.percentage}%
                        </span>
                      </div>
                      <div className="mt-2 flex items-baseline justify-between gap-1.5 min-w-0">
                        <UiTooltip content={formatNPR(b.revenue)} side="top">
                          <span className="text-sm font-bold font-mono text-[var(--ink)] truncate tabular-nums">{formatNPR(b.revenue)}</span>
                        </UiTooltip>
                        <span className="text-[11px] text-[var(--ink-2)] font-medium shrink-0 whitespace-nowrap">{b.count} jobs</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-[var(--ink-2)] text-xs font-medium">
                No brand data available.
              </div>
            )}
          </CardContent>
        </Card>

        {/* Technician Financial Performance */}
        <Card className="mts-surface-card xl:col-span-7 min-w-0 py-0 gap-0 rounded-2xl border border-[var(--line)] shadow-[var(--shadow)] bg-[var(--surface)] overflow-hidden flex flex-col justify-between">
          <CardHeader className="p-5 pb-3 border-b border-[var(--line)] bg-[var(--raised)]">
            <CardTitle className="text-base font-bold text-[var(--ink)] tracking-tight flex items-center gap-2">
              <Award className="w-4 h-4 text-[var(--ink-2)] shrink-0" />
              Technician Financial Contribution
            </CardTitle>
            <CardDescription className="text-xs text-[var(--ink-2)] font-medium">
              Direct revenue, parts cost management, and profit generated per staff technician.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 flex-1 flex flex-col justify-between min-w-0">
            {/* Tablet & Mobile Stacked Cards (< xl / 1280px) */}
            <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-3 md:p-4 divide-[var(--line)]">
              {paginatedTechnicians.data.length > 0 ? (
                paginatedTechnicians.data.map((tech, idx) => (
                  <div key={tech.id || idx} className="p-4 md:rounded-xl md:border md:border-[var(--line)] space-y-2.5 text-xs min-w-0">
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-[var(--brand-soft)] text-[var(--brand)] font-bold text-[11px] flex items-center justify-center shrink-0 border border-[var(--line)]">
                          {tech.name ? tech.name.charAt(0).toUpperCase() : 'T'}
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-[var(--ink)] break-words">{tech.name}</p>
                          <p className="text-[11px] text-[var(--ink-2)] uppercase font-semibold break-words">{tech.role?.replace(/_/g, ' ')}</p>
                        </div>
                      </div>
                      <Badge variant="outline" className="bg-[var(--raised)] text-[var(--ink-2)] font-bold border-[var(--line)] text-[11px] shrink-0">
                        {tech.completedCount} finished
                      </Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-[var(--raised)] border border-[var(--line)]">
                      <div className="min-w-0">
                        <span className="text-[11px] text-[var(--ink-2)] uppercase font-bold block">Revenue</span>
                        <span className="font-mono font-bold text-[var(--ink)] tabular-nums break-words">{formatNPR(tech.revenue)}</span>
                      </div>
                      <div className="min-w-0">
                        <span className="text-[11px] text-[var(--ink-2)] uppercase font-bold block">Parts</span>
                        <span className="font-mono text-[var(--ink-2)] tabular-nums break-words">{formatNPR(tech.cost)}</span>
                      </div>
                      <div className="text-right min-w-0">
                        <span className="text-[11px] text-[var(--ink-2)] uppercase font-bold block">Net</span>
                        <span className="font-mono font-bold text-[var(--ok)] tabular-nums break-words">{formatNPR(tech.profit)}</span>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="col-span-full py-10 text-center text-[var(--ink-2)] text-xs">
                  No technician contributions in this period.
                </div>
              )}
            </div>

            {/* Desktop Table (>= xl / 1280px) */}
            <div className="hidden xl:block mts-table-scroll min-w-0 w-full">
              <table className="w-full min-w-0 xl:table-fixed text-left border-collapse">
                <colgroup>
                  <col className="w-[32%]" />
                  <col className="w-[14%]" />
                  <col className="w-[18%]" />
                  <col className="w-[18%]" />
                  <col className="w-[18%]" />
                </colgroup>
                <thead>
                  <tr className="mts-table-header-row border-b border-[var(--line)] bg-[var(--raised)] text-[11px] font-bold uppercase tracking-wider text-[var(--ink-2)]">
                    <th className="px-4 py-3">Technician</th>
                    <th className="px-3 py-3 text-center">Jobs Done</th>
                    <th className="px-3 py-3 text-right">Revenue</th>
                    <th className="px-3 py-3 text-right">Parts Cost</th>
                    <th className="px-4 py-3 text-right">Net Contribution</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)] text-xs font-medium text-[var(--ink-2)]">
                  {paginatedTechnicians.data.length > 0 ? (
                    paginatedTechnicians.data.map((tech, idx) => (
                      <tr key={tech.id || idx} className="mts-table-body-row hover:bg-[var(--raised)] transition-colors">
                        <td className="px-4 py-3.5 min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-[var(--brand-soft)] text-[var(--brand)] font-bold text-[11px] flex items-center justify-center shrink-0 border border-[var(--line)]">
                              {tech.name ? tech.name.charAt(0).toUpperCase() : 'T'}
                            </div>
                            <div className="min-w-0">
                              <UiTooltip content={tech.name} side="top">
                                <p className="font-bold text-[var(--ink)] truncate">{tech.name}</p>
                              </UiTooltip>
                              <p className="text-[11px] text-[var(--ink-2)] uppercase font-semibold truncate">{tech.role?.replace(/_/g, ' ')}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-center whitespace-nowrap">
                          <Badge variant="outline" className="bg-[var(--raised)] text-[var(--ink-2)] font-bold border-[var(--line)] text-[11px]">
                            {tech.completedCount} finished
                          </Badge>
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono font-bold text-[var(--ink)] whitespace-nowrap tabular-nums">
                          {formatNPR(tech.revenue)}
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono text-[var(--ink-2)] whitespace-nowrap tabular-nums">
                          {formatNPR(tech.cost)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-bold text-[var(--ok)] whitespace-nowrap tabular-nums">
                          {formatNPR(tech.profit)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-[var(--ink-2)] text-xs">
                        No technician contributions in this period.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
            {(technicianPerformance?.length || 0) > 0 && (
              <Pagination
                currentPage={paginatedTechnicians.meta.page}
                totalItems={paginatedTechnicians.meta.total}
                pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
                onPageChange={(p) =>
                  setTechPage(clampPage(p, technicianPerformance?.length || 0, DEFAULT_DASHBOARD_PAGE_SIZE))
                }
                itemLabel="technician"
                itemsLabel="technicians"
                compact
                hideNavigationOnSinglePage
                className="rounded-none border-x-0 border-b-0 border-t border-[var(--line)] shadow-none"
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default RevenueCharts;
