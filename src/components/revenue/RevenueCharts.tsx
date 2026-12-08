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
  Cell,
  PieChart,
  Pie
} from 'recharts';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { formatNPR } from '@/lib/format';
import { TrendingUp, Award, Smartphone, Wrench, BarChart3, Layers } from 'lucide-react';
import { useTheme } from '@/context/ThemeContext';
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

const BRAND_COLORS = ['#0f172a', '#3b82f6', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6', '#06b6d4', '#64748b'];

export const RevenueCharts: React.FC<RevenueChartsProps> = ({
  trend,
  categoryBreakdown,
  brandBreakdown,
  technicianPerformance,
  grossRevenue,
}) => {
  const [activeChartTab, setActiveChartTab] = useState<'area' | 'bar'>('area');
  const [techPage, setTechPage] = useState(1);
  const { effectiveTheme } = useTheme();
  const isDark = effectiveTheme === 'dark' || effectiveTheme === 'night' || effectiveTheme === 'tihar';

  useEffect(() => {
    setTechPage((prev) => clampPage(prev, technicianPerformance?.length || 0, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [technicianPerformance?.length]);

  const paginatedTechnicians = useMemo(
    () => paginateArray(technicianPerformance || [], techPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [technicianPerformance, techPage]
  );

  // Theme-aware chart colors
  const grossRevColor = isDark ? '#60a5fa' : '#0f172a';
  const gridColor = isDark ? 'rgba(255, 255, 255, 0.08)' : '#f1f5f9';
  const tickColor = isDark ? '#94a3b8' : '#64748b';

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      return (
        <div className="bg-slate-950 text-white p-3.5 rounded-xl shadow-2xl border border-slate-800 text-xs space-y-1.5 min-w-[170px]">
          <p className="font-extrabold text-slate-400 border-b border-slate-800 pb-1">{label}</p>
          {payload.map((entry: any, index: number) => (
            <div key={`item-${index}`} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-slate-300">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: entry.color }} />
                {entry.name}:
              </span>
              <span className="font-mono font-black text-white">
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
        <Card className="mts-surface-card lg:col-span-8 min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between overflow-hidden">
          <CardHeader className="p-5 pb-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-slate-900 dark:text-sky-400 shrink-0" />
                  Financial Inflow & Profitability Trend
                </CardTitle>
                <CardDescription className="text-xs text-slate-500 dark:text-slate-400 font-medium">
                  Authoritative daily/monthly timeline of collections, parts costs, and net workshop profit.
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-1 rounded-xl">
                  <button
                    onClick={() => setActiveChartTab('area')}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      activeChartTab === 'area'
                        ? 'bg-white dark:bg-slate-700 text-slate-950 dark:text-white shadow-xs font-black'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Smooth Flow
                  </button>
                  <button
                    onClick={() => setActiveChartTab('bar')}
                    className={`px-3 py-1 text-xs font-bold rounded-lg transition-all cursor-pointer ${
                      activeChartTab === 'bar'
                        ? 'bg-white dark:bg-slate-700 text-slate-950 dark:text-white shadow-xs font-black'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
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
              <div className="h-[320px] min-h-[280px] w-full min-w-0 overflow-hidden">
                <ResponsiveContainer width="100%" height="100%">
                  {activeChartTab === 'area' ? (
                    <AreaChart data={trend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <defs>
                        <linearGradient id="gradRev" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={grossRevColor} stopOpacity={0.25} />
                          <stop offset="95%" stopColor={grossRevColor} stopOpacity={0.0} />
                        </linearGradient>
                        <linearGradient id="gradProf" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#10b981" stopOpacity={0.3} />
                          <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                        </linearGradient>
                        <linearGradient id="gradCost" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.2} />
                          <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
                      <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: tickColor }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: tickColor }} tickFormatter={(val) => `${val < 0 ? '-' : ''}NPR ${Math.abs(val) >= 1000 ? `${(Math.abs(val) / 1000).toFixed(0)}k` : Math.abs(val)}`} />
                      <Tooltip content={<CustomTooltip />} />
                      <Legend
                        wrapperStyle={{ fontSize: 12, paddingTop: 10 }}
                        formatter={(value) => <span className="text-slate-700 dark:text-slate-200 font-semibold">{value}</span>}
                      />
                      <Area type="monotone" dataKey="revenue" name="Gross Revenue" stroke={grossRevColor} strokeWidth={2.5} fill="url(#gradRev)" />
                      <Area type="monotone" dataKey="profit" name="Net Profit" stroke="#10b981" strokeWidth={2.5} fill="url(#gradProf)" />
                      <Area type="monotone" dataKey="partsCost" name="Parts Cost" stroke="#f59e0b" strokeWidth={2} fill="url(#gradCost)" strokeDasharray="4 4" />
                    </AreaChart>
                  ) : (
                    <BarChart data={trend} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
                      <XAxis dataKey="label" axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: tickColor }} />
                      <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 11, fill: tickColor }} tickFormatter={(val) => `${val < 0 ? '-' : ''}NPR ${Math.abs(val) >= 1000 ? `${(Math.abs(val) / 1000).toFixed(0)}k` : Math.abs(val)}`} />
                      <Tooltip content={<CustomTooltip />} />
                      <Legend
                        wrapperStyle={{ fontSize: 12, paddingTop: 10 }}
                        formatter={(value) => <span className="text-slate-700 dark:text-slate-200 font-semibold">{value}</span>}
                      />
                      <Bar dataKey="revenue" name="Gross Revenue" fill={grossRevColor} radius={[6, 6, 0, 0]} maxBarSize={30} />
                      <Bar dataKey="profit" name="Net Profit" fill="#10b981" radius={[6, 6, 0, 0]} maxBarSize={30} />
                      <Bar dataKey="partsCost" name="Parts Cost" fill="#f59e0b" radius={[6, 6, 0, 0]} maxBarSize={30} />
                    </BarChart>
                  )}
                </ResponsiveContainer>
              </div>
            ) : (
              <div className="h-[320px] flex items-center justify-center text-slate-400 text-sm font-medium">
                No financial transactions recorded for this timeframe.
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right Column: Service & Repair Categories */}
        <Card className="mts-surface-card lg:col-span-4 min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between overflow-hidden">
          <CardHeader className="p-5 pb-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
            <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
              Service Category Breakdown
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              Revenue distribution and profit margins by problem domain.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5 flex-1 overflow-y-auto max-h-[380px] space-y-4">
            {categoryBreakdown && categoryBreakdown.length > 0 ? (
              categoryBreakdown.map((item, idx) => (
                <div key={idx} className="space-y-1.5 min-w-0">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1 text-xs min-w-0">
                    <span className="font-extrabold text-slate-800 dark:text-slate-200 leading-snug break-words min-w-0">
                      {item.category}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-black text-slate-900 dark:text-white tabular-nums whitespace-nowrap">
                        {formatNPR(item.revenue)}
                      </span>
                      <Badge variant="outline" className="bg-slate-50 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 px-1.5 py-0">
                        {item.percentage}%
                      </Badge>
                    </div>
                  </div>
                  <div className="w-full bg-slate-100 dark:bg-slate-800 h-2 rounded-full overflow-hidden flex">
                    <div
                      className="h-full bg-slate-900 dark:bg-indigo-500 rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.max(5, item.percentage))}%` }}
                    />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10px] text-slate-500 dark:text-slate-400 min-w-0">
                    <span className="shrink-0">{item.count} tickets</span>
                    <span className="font-bold text-emerald-600 dark:text-emerald-400 break-words">
                      Margin: {item.margin}% (Profit: {formatNPR(item.profit)})
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="py-12 text-center text-slate-400 text-xs font-medium">
                No categorized repairs in this timeframe.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* 2. Device Brand Mix & Technician Performance Leaderboard */}
      <div className="grid gap-6 xl:grid-cols-12 min-w-0">
        {/* Brand Distribution */}
        <Card className="mts-surface-card xl:col-span-5 min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden flex flex-col justify-between">
          <CardHeader className="p-5 pb-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
            <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              Device Brand Share
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              Market revenue distribution across smartphone manufacturers.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-5 flex-1 min-w-0">
            {brandBreakdown && brandBreakdown.length > 0 ? (
              <div className="space-y-4 min-w-0">
                <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 min-w-0">
                  {brandBreakdown.slice(0, 6).map((b, i) => (
                    <div key={i} className="p-3 bg-slate-50 dark:bg-slate-800/60 rounded-xl border border-slate-100 dark:border-slate-700/60 flex flex-col justify-between min-w-0">
                      <div className="flex items-center justify-between gap-1.5 min-w-0">
                        <UiTooltip content={b.brand} side="top">
                          <span className="font-extrabold text-xs text-slate-900 dark:text-slate-100 truncate">{b.brand}</span>
                        </UiTooltip>
                        <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-white dark:bg-slate-700 text-slate-700 dark:text-slate-200 shadow-xs shrink-0 tabular-nums">
                          {b.percentage}%
                        </span>
                      </div>
                      <div className="mt-2 flex items-baseline justify-between gap-1.5 min-w-0">
                        <UiTooltip content={formatNPR(b.revenue)} side="top">
                          <span className="text-sm font-black font-mono text-slate-900 dark:text-white truncate tabular-nums">{formatNPR(b.revenue)}</span>
                        </UiTooltip>
                        <span className="text-[10px] text-slate-400 font-medium shrink-0 whitespace-nowrap">{b.count} jobs</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="py-12 text-center text-slate-400 text-xs font-medium">
                No brand data available.
              </div>
            )}
          </CardContent>
        </Card>

        {/* Technician Financial Performance */}
        <Card className="mts-surface-card xl:col-span-7 min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden flex flex-col justify-between">
          <CardHeader className="p-5 pb-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
            <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Award className="w-4 h-4 text-amber-500 shrink-0" />
              Technician Financial Contribution
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              Direct revenue, parts cost management, and profit generated per staff technician.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 flex-1 flex flex-col justify-between min-w-0">
            {/* Tablet & Mobile Stacked Cards (< xl / 1280px) */}
            <div className="xl:hidden grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-3 md:p-4 divide-slate-100 dark:divide-slate-800">
              {paginatedTechnicians.data.length > 0 ? (
                paginatedTechnicians.data.map((tech, idx) => (
                  <div key={tech.id || idx} className="p-4 md:rounded-xl md:border md:border-slate-200/80 dark:md:border-slate-800 space-y-2.5 text-xs min-w-0">
                    <div className="flex items-center justify-between gap-2 min-w-0">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-7 h-7 rounded-lg bg-slate-950 dark:bg-slate-800 text-white font-black text-[10px] flex items-center justify-center shrink-0 border border-slate-800 dark:border-slate-700">
                          {tech.name ? tech.name.charAt(0).toUpperCase() : 'T'}
                        </div>
                        <div className="min-w-0">
                          <p className="font-extrabold text-slate-900 dark:text-white break-words">{tech.name}</p>
                          <p className="text-[10px] text-slate-400 uppercase font-semibold break-words">{tech.role?.replace(/_/g, ' ')}</p>
                        </div>
                      </div>
                      <Badge variant="outline" className="bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-black border-slate-200 dark:border-slate-700 text-[10px] shrink-0">
                        {tech.completedCount} finished
                      </Badge>
                    </div>
                    <div className="grid grid-cols-3 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/50">
                      <div className="min-w-0">
                        <span className="text-[10px] text-slate-400 uppercase font-bold block">Revenue</span>
                        <span className="font-mono font-bold text-slate-900 dark:text-white tabular-nums break-words">{formatNPR(tech.revenue)}</span>
                      </div>
                      <div className="min-w-0">
                        <span className="text-[10px] text-slate-400 uppercase font-bold block">Parts</span>
                        <span className="font-mono text-slate-600 dark:text-slate-300 tabular-nums break-words">{formatNPR(tech.cost)}</span>
                      </div>
                      <div className="text-right min-w-0">
                        <span className="text-[10px] text-slate-400 uppercase font-bold block">Net</span>
                        <span className="font-mono font-black text-emerald-700 dark:text-emerald-400 tabular-nums break-words">{formatNPR(tech.profit)}</span>
                      </div>
                    </div>
                  </div>
                ))
              ) : (
                <div className="col-span-full py-10 text-center text-slate-400 text-xs">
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
                  <tr className="mts-table-header-row border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-400 dark:text-slate-400">
                    <th className="px-4 py-3">Technician</th>
                    <th className="px-3 py-3 text-center">Jobs Done</th>
                    <th className="px-3 py-3 text-right">Revenue</th>
                    <th className="px-3 py-3 text-right">Parts Cost</th>
                    <th className="px-4 py-3 text-right">Net Contribution</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300">
                  {paginatedTechnicians.data.length > 0 ? (
                    paginatedTechnicians.data.map((tech, idx) => (
                      <tr key={tech.id || idx} className="mts-table-body-row hover:bg-slate-50/80 dark:hover:bg-slate-800/50 transition-colors">
                        <td className="px-4 py-3.5 min-w-0">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-slate-950 dark:bg-slate-800 text-white font-black text-[10px] flex items-center justify-center shrink-0 border border-slate-800 dark:border-slate-700">
                              {tech.name ? tech.name.charAt(0).toUpperCase() : 'T'}
                            </div>
                            <div className="min-w-0">
                              <UiTooltip content={tech.name} side="top">
                                <p className="font-extrabold text-slate-900 dark:text-white truncate">{tech.name}</p>
                              </UiTooltip>
                              <p className="text-[10px] text-slate-400 uppercase font-semibold truncate">{tech.role?.replace(/_/g, ' ')}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3.5 text-center whitespace-nowrap">
                          <Badge variant="outline" className="bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-black border-slate-200 dark:border-slate-700 text-[10px]">
                            {tech.completedCount} finished
                          </Badge>
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono font-bold text-slate-900 dark:text-white whitespace-nowrap tabular-nums">
                          {formatNPR(tech.revenue)}
                        </td>
                        <td className="px-3 py-3.5 text-right font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap tabular-nums">
                          {formatNPR(tech.cost)}
                        </td>
                        <td className="px-4 py-3.5 text-right font-mono font-black text-emerald-700 dark:text-emerald-400 whitespace-nowrap tabular-nums">
                          {formatNPR(tech.profit)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={5} className="py-12 text-center text-slate-400 text-xs">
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
                className="rounded-none border-x-0 border-b-0 border-t border-slate-100 dark:border-slate-800 shadow-none"
              />
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
};

export default RevenueCharts;
