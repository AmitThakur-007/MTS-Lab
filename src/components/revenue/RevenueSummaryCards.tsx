import React from 'react';
import { 
  TrendingUp, 
  TrendingDown, 
  DollarSign, 
  Layers, 
  Clock, 
  Percent, 
  ArrowUpRight, 
  ArrowDownRight, 
  AlertTriangle,
  Receipt,
  Truck,
  CheckCircle2
} from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { formatNPR } from '@/lib/format';
import { Tooltip } from '@/components/ui/tooltip';

interface RevenueSummaryCardsProps {
  summary: {
    grossRevenue: number;
    estimatedBilled: number;
    outstandingReceivables: number;
    totalAdvanceCollected: number;
    totalSettlementCollected: number;
    totalPartsCost: number;
    totalDamageLoss: number;
    grossProfit: number;
    netProfit: number;
    profitMargin: number;
    averageTicket: number;
    totalRepairsCount: number;
    completedRepairsCount: number;
    paidRepairsCount: number;
    partialRepairsCount: number;
    unpaidRepairsCount: number;
    courierInTotal: number;
    courierOutTotal: number;
  };
  timeframeLabel: string;
}

export const RevenueSummaryCards: React.FC<RevenueSummaryCardsProps> = ({
  summary,
  timeframeLabel,
}) => {
  const grossRev = summary?.grossRevenue || 0;
  const billed = summary?.estimatedBilled || 0;
  const netProf = summary?.netProfit || 0;
  const margin = summary?.profitMargin || 0;
  const partsCost = summary?.totalPartsCost || 0;
  const damageLoss = summary?.totalDamageLoss || 0;
  const receivables = summary?.outstandingReceivables || 0;
  const avgTicket = summary?.averageTicket || 0;

  const collectionRate = billed > 0 ? Math.round((grossRev / billed) * 100) : (grossRev > 0 ? 100 : 0);
  const partsCostRatio = grossRev > 0 ? Math.round((partsCost / grossRev) * 100) : 0;

  return (
    <div className="grid gap-3.5 sm:gap-4 grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6 min-w-0">
      {/* 1. Gross Revenue Card */}
      <Card className="min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-gradient-to-br from-slate-950 to-slate-900 text-white relative overflow-hidden flex flex-col justify-between">
        <div className="absolute top-0 right-0 p-4 opacity-10 pointer-events-none">
          <DollarSign className="w-20 h-20 text-white" />
        </div>
        <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-4 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-400 truncate">
                Gross Revenue
              </span>
              <Badge className="h-auto min-h-5 bg-emerald-500/20 text-emerald-300 border-none text-[10px] font-black px-2 py-0.5 shrink-0 whitespace-nowrap">
                {collectionRate}% of Quote
              </Badge>
            </div>
            <div className="mt-3 min-w-0">
              <div className="text-xl sm:text-2xl font-black font-mono tracking-tight text-white tabular-nums break-words">
                {formatNPR(grossRev)}
              </div>
              <p className="text-[11px] text-slate-400 font-medium mt-1 break-words">
                Actual money collected in {timeframeLabel}
              </p>
            </div>
          </div>
          <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between gap-2 text-xs text-slate-300 min-w-0">
            <Tooltip content={`Advances: ${formatNPR(summary?.totalAdvanceCollected || 0)}`} side="top">
              <span className="truncate">
                Advances: {formatNPR(summary?.totalAdvanceCollected || 0)}
              </span>
            </Tooltip>
            <span className="font-bold text-emerald-400 shrink-0 whitespace-nowrap">+{summary?.paidRepairsCount || 0} Paid</span>
          </div>
        </CardContent>
      </Card>

      {/* 2. Net Operating Profit Card */}
      <Card className="mts-surface-card min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between">
        <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-4 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                Net Operating Profit
              </span>
              <span className="p-1.5 bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 rounded-lg shrink-0">
                <TrendingUp className="w-4 h-4 shrink-0" />
              </span>
            </div>
            <div className="mt-3 min-w-0">
              <div className={`text-xl sm:text-2xl font-black font-mono tracking-tight tabular-nums break-words ${netProf >= 0 ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                {formatNPR(netProf)}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1 break-words">
                After parts cost &amp; damage losses
              </p>
            </div>
          </div>
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
            <span className="text-slate-500 dark:text-slate-400 font-semibold truncate">Margin Health:</span>
            <span className={`font-black shrink-0 tabular-nums ${margin >= 40 ? 'text-emerald-600 dark:text-emerald-400' : margin >= 20 ? 'text-amber-600 dark:text-amber-400' : 'text-rose-600 dark:text-rose-400'}`}>
              {margin}%
            </span>
          </div>
        </CardContent>
      </Card>

      {/* 3. Parts & COGS Cost Card */}
      <Card className="mts-surface-card min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between">
        <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-4 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                Parts &amp; Direct Cost
              </span>
              <span className="p-1.5 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 rounded-lg shrink-0">
                <Layers className="w-4 h-4 shrink-0" />
              </span>
            </div>
            <div className="mt-3 min-w-0">
              <div className="text-xl sm:text-2xl font-black font-mono tracking-tight text-slate-900 dark:text-white tabular-nums break-words">
                {formatNPR(partsCost)}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1 break-words">
                {partsCostRatio}% of gross collections
              </p>
            </div>
          </div>
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Direct Parts Used</span>
            <span className="font-bold text-slate-900 dark:text-slate-100 shrink-0 whitespace-nowrap">{summary?.totalRepairsCount || 0} Tickets</span>
          </div>
        </CardContent>
      </Card>

      {/* 4. Outstanding Receivables Card */}
      <Card className="mts-surface-card min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between">
        <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-4 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                Pending Receivables
              </span>
              <span className="p-1.5 bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 rounded-lg shrink-0">
                <Clock className="w-4 h-4 shrink-0" />
              </span>
            </div>
            <div className="mt-3 min-w-0">
              <div className="text-xl sm:text-2xl font-black font-mono tracking-tight text-amber-600 dark:text-amber-400 tabular-nums break-words">
                {formatNPR(receivables)}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1 break-words">
                Unpaid balances from customers
              </p>
            </div>
          </div>
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Pending Jobs:</span>
            <Badge variant="outline" className="h-auto min-h-5 bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800 font-black text-[10px] shrink-0 whitespace-nowrap">
              {(summary?.partialRepairsCount || 0) + (summary?.unpaidRepairsCount || 0)} Repairs
            </Badge>
          </div>
        </CardContent>
      </Card>

      {/* 5. Average Ticket Value Card */}
      <Card className="mts-surface-card min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between">
        <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-4 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                Average Ticket
              </span>
              <span className="p-1.5 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 rounded-lg shrink-0">
                <Receipt className="w-4 h-4 shrink-0" />
              </span>
            </div>
            <div className="mt-3 min-w-0">
              <div className="text-xl sm:text-2xl font-black font-mono tracking-tight text-slate-900 dark:text-white tabular-nums break-words">
                {formatNPR(avgTicket)}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1 break-words">
                Average revenue per repair ticket
              </p>
            </div>
          </div>
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Completed Jobs:</span>
            <span className="font-bold text-slate-900 dark:text-slate-100 shrink-0 whitespace-nowrap">{summary?.completedRepairsCount || 0} Finished</span>
          </div>
        </CardContent>
      </Card>

      {/* 6. Damage & Losses Card */}
      <Card className="mts-surface-card min-w-0 py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 flex flex-col justify-between">
        <CardContent className="p-4 sm:p-5 flex flex-col justify-between h-full space-y-4 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 truncate">
                Damage / Losses
              </span>
              <span className="p-1.5 bg-rose-50 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 rounded-lg shrink-0">
                <AlertTriangle className="w-4 h-4 shrink-0" />
              </span>
            </div>
            <div className="mt-3 min-w-0">
              <div className={`text-xl sm:text-2xl font-black font-mono tracking-tight tabular-nums break-words ${damageLoss > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-900 dark:text-white'}`}>
                {formatNPR(damageLoss)}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-medium mt-1 break-words">
                Workshop incident deductions
              </p>
            </div>
          </div>
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="truncate">Deduction Impact</span>
            <span className="font-bold text-rose-600 dark:text-rose-400 shrink-0 tabular-nums">
              {grossRev > 0 ? `${((damageLoss / grossRev) * 100).toFixed(1)}%` : '0%'}
            </span>
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default RevenueSummaryCards;
