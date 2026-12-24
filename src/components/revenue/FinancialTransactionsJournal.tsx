import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Search,
  FileSpreadsheet,
  Receipt,
  RefreshCw
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { api } from '@/services/api';
import { formatNPR } from '@/lib/format';
import { exportToCSV } from '@/services/reportService';
import { toast } from 'sonner';
import { Pagination } from '@/components/common/Pagination';
import { FinancialTransactionsJournalSkeleton } from '@/components/common/SkeletonLoaders';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { Tooltip } from '@/components/ui/tooltip';
import { formatNepalTime, toNepalDateString } from '@/lib/nepalDate';

export const FinancialTransactionsJournal: React.FC = () => {
  const { isCollapsed } = useDashboardSidebar();
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [txPage, setTxPage] = useState(1);
  const fetchSeqRef = useRef(0);

  const fetchTransactions = async () => {
    const seq = ++fetchSeqRef.current;
    try {
      setLoading(true);
      setLoadError(null);
      const res: any = await api.get('/revenue/transactions');
      if (seq !== fetchSeqRef.current) return;
      if (res?.success) {
        setTransactions(res.transactions || []);
        setHasLoaded(true);
      } else {
        throw new Error(res?.error || 'Failed to load financial transaction journal');
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      console.error('[FETCH TRANSACTIONS ERROR]', err);
      const msg = err?.response?.data?.error || err?.message || 'Failed to load financial transaction journal';
      setLoadError(msg);
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    fetchTransactions();
  }, []);

  const filteredTransactions = useMemo(
    () =>
      transactions.filter((t) => {
        if (methodFilter !== 'ALL' && !t.method?.toLowerCase().includes(methodFilter.toLowerCase())) {
          return false;
        }
        if (search) {
          const q = search.toLowerCase();
          const match =
            (t.repairNumber || '').toLowerCase().includes(q) ||
            (t.customerName || '').toLowerCase().includes(q) ||
            (t.customerPhone || '').toLowerCase().includes(q) ||
            (t.reference || '').toLowerCase().includes(q) ||
            (t.description || '').toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      }),
    [transactions, methodFilter, search]
  );

  useEffect(() => {
    setTxPage(1);
  }, [search, methodFilter]);

  useEffect(() => {
    setTxPage((prev) => clampPage(prev, filteredTransactions.length, DEFAULT_DASHBOARD_PAGE_SIZE));
  }, [filteredTransactions.length]);

  const paginatedTransactions = useMemo(
    () => paginateArray(filteredTransactions, txPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [filteredTransactions, txPage]
  );

  const handleExportCSV = () => {
    if (filteredTransactions.length === 0) {
      return toast.error('No transactions to export');
    }

    const headers = [
      'Transaction ID',
      'Date (NPT)',
      'Type',
      'Job Number',
      'Customer Name',
      'Customer Phone',
      'Description',
      'Amount (NPR)',
      'Payment Method',
      'Reference / Notes',
      'Status',
    ];

    const rows = filteredTransactions.map((t) => [
      t.id,
      t.nepalDate || t.date,
      t.type,
      t.repairNumber,
      t.customerName,
      t.customerPhone,
      t.description,
      t.amount,
      t.method,
      t.reference,
      t.status,
    ]);

    exportToCSV(`MTS_LAB_TRANSACTION_JOURNAL_${toNepalDateString(new Date())}`, headers, rows);
    toast.success('Transaction journal exported as CSV');
  };

  const totalInflow = filteredTransactions.reduce((acc, t) => acc + (t.amount || 0), 0);

  return (
    <Card className="min-w-0 w-full py-0 gap-0 rounded-2xl border-slate-200/80 dark:border-slate-800 shadow-xs bg-white dark:bg-slate-900 overflow-hidden">
      <CardHeader className="p-4 sm:p-5 pb-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-800/40">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 min-w-0">
          <div className="min-w-0">
            <CardTitle className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight flex items-center gap-2">
              <Receipt className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="truncate">Financial Transaction Journal &amp; Cash Inflow</span>
            </CardTitle>
            <CardDescription className="text-xs text-slate-500 dark:text-slate-400 font-medium mt-0.5">
              Real-time ledger of all intake advances, settlement balances, counter payments, and digital collections.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCSV}
              className="rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold h-9 px-3 gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span>Export Journal CSV</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={fetchTransactions}
              className="rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 text-xs font-bold h-9 px-3 gap-1.5 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-slate-600 dark:text-slate-300 shrink-0 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-3 min-w-0">
          <div className="relative md:col-span-2 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 shrink-0" />
            <Input
              placeholder="Search by job#, customer, phone, ref..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs font-medium rounded-xl border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100"
            />
          </div>

          <div className="min-w-0">
            <Select value={methodFilter} onValueChange={setMethodFilter}>
              <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 dark:text-slate-100">
                <SelectValue placeholder="Payment Method" />
              </SelectTrigger>
              <SelectContent className="rounded-xl shadow-xl">
                <SelectItem value="ALL" className="text-xs font-bold">All Payment Methods</SelectItem>
                <SelectItem value="CASH" className="text-xs font-bold">Cash</SelectItem>
                <SelectItem value="ESEWA" className="text-xs font-bold">eSewa</SelectItem>
                <SelectItem value="KHALTI" className="text-xs font-bold">Khalti</SelectItem>
                <SelectItem value="BANK" className="text-xs font-bold">Bank Transfer / FonePay</SelectItem>
                <SelectItem value="CARD" className="text-xs font-bold">Card</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="flex items-center sm:justify-end min-w-0">
            <div className="bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1.5 rounded-xl border border-emerald-100 dark:border-emerald-800/80 text-xs font-extrabold text-emerald-800 dark:text-emerald-300 truncate max-w-full">
              Filtered Inflow: <span className="font-mono text-emerald-900 dark:text-emerald-200 tabular-nums">{formatNPR(totalInflow)}</span>
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-0 min-w-0" aria-busy={loading && hasLoaded}>
        {loading && !hasLoaded ? (
          <FinancialTransactionsJournalSkeleton rows={6} isCollapsed={isCollapsed} />
        ) : loadError && !hasLoaded ? (
          <div className="p-6 text-center space-y-3">
            <p className="text-xs font-bold text-rose-600 dark:text-rose-400">{loadError}</p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={fetchTransactions}
              className="rounded-xl text-xs font-bold h-8 px-3 cursor-pointer"
            >
              Retry
            </Button>
          </div>
        ) : paginatedTransactions.data.length === 0 ? (
          <div className="py-12 text-center text-slate-400 dark:text-slate-500 text-xs">
            No transactions recorded in journal.
          </div>
        ) : (
          <>
            {/* Portrait Tablet & Mobile Stacked Cards (< lg / 1024px) */}
            <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-3 md:p-4 divide-slate-100 dark:divide-slate-800 min-w-0">
              {paginatedTransactions.data.map((tx, idx) => (
                <div key={tx.id || idx} className="p-4 md:rounded-xl md:border md:border-slate-200/80 dark:md:border-slate-800 space-y-2 text-xs min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono font-black text-slate-900 dark:text-white">{tx.repairNumber}</div>
                      <div className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 break-words">{tx.customerName}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={`font-mono font-black text-sm tabular-nums whitespace-nowrap ${tx.amount < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                        {tx.amount < 0 ? formatNPR(tx.amount) : `+${formatNPR(tx.amount)}`}
                      </div>
                      <div className="text-[10px] text-slate-400 dark:text-slate-500 font-mono">
                        {tx.nepalDate || tx.date?.slice(0, 10)}
                      </div>
                    </div>
                  </div>
                  <p className="text-slate-700 dark:text-slate-300 font-medium break-words">{tx.description}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <Badge className="h-auto min-h-5 bg-slate-900 dark:bg-slate-800 text-white font-bold text-[10px] uppercase border-none px-2 py-0.5 shadow-none">
                        {tx.method}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={`h-auto text-[9px] font-bold px-1.5 py-0 ${
                          tx.type === 'PAYMENT_ADJUSTMENT'
                            ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                            : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        {tx.type}
                      </Badge>
                    </div>
                    {tx.reference && (
                      <Tooltip content={tx.reference} side="top">
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[160px]">
                          Ref: {tx.reference}
                        </span>
                      </Tooltip>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop & Landscape Tablet Table (>= lg / 1024px) */}
            <div className="hidden lg:block mts-table-scroll min-w-0 w-full">
              <table className={`w-full min-w-0 lg:min-w-0 xl:min-w-0 lg:table-fixed text-left border-collapse ${isCollapsed ? 'text-xs' : 'text-[11px] xl:text-xs'}`}>
                <colgroup>
                  <col className="w-[13%]" />
                  <col className="w-[18%]" />
                  <col className="w-[27%]" />
                  <col className="w-[15%]" />
                  <col className="w-[13%]" />
                  <col className="w-[14%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-slate-100 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50 text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <th className={`${isCollapsed ? 'px-3.5 xl:px-5' : 'px-2.5 xl:px-4'} py-3.5 whitespace-nowrap`}>Date &amp; Time</th>
                    <th className={`${isCollapsed ? 'px-3 xl:px-4' : 'px-2 xl:px-3.5'} py-3.5`}>Job / Customer</th>
                    <th className={`${isCollapsed ? 'px-3 xl:px-4' : 'px-2 xl:px-3.5'} py-3.5`}>Description</th>
                    <th className={`${isCollapsed ? 'px-2.5 xl:px-4' : 'px-2 xl:px-3'} py-3.5 text-center whitespace-nowrap`}>Payment Method</th>
                    <th className={`${isCollapsed ? 'px-3 xl:px-4' : 'px-2 xl:px-3.5'} py-3.5`}>Reference</th>
                    <th className={`${isCollapsed ? 'px-3.5 xl:px-5' : 'px-2.5 xl:px-4'} py-3.5 text-right whitespace-nowrap`}>Inflow Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-medium text-slate-700 dark:text-slate-300">
                  {paginatedTransactions.data.map((tx, idx) => (
                    <tr key={tx.id || idx} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                      <td className={`${isCollapsed ? 'px-3.5 xl:px-5' : 'px-2.5 xl:px-4'} py-3.5 whitespace-nowrap`}>
                        <div className="font-mono font-bold text-slate-900 dark:text-white">{tx.nepalDate || tx.date?.slice(0, 10)}</div>
                        <div className="text-[10px] text-slate-400 dark:text-slate-500">{tx.date ? formatNepalTime(tx.date) : ''}</div>
                      </td>
                      <td className={`${isCollapsed ? 'px-3 xl:px-4' : 'px-2 xl:px-3.5'} py-3.5 min-w-0`}>
                        <Tooltip content={tx.repairNumber} side="top">
                          <div className="font-mono font-black text-slate-900 dark:text-white truncate">{tx.repairNumber}</div>
                        </Tooltip>
                        <Tooltip content={tx.customerName} side="top">
                          <div className="text-slate-600 dark:text-slate-300 font-semibold truncate">{tx.customerName}</div>
                        </Tooltip>
                      </td>
                      <td className={`${isCollapsed ? 'px-3 xl:px-4' : 'px-2 xl:px-3.5'} py-3.5 min-w-0`}>
                        <Tooltip content={tx.description} side="top" maxWidth="320px">
                          <p className="text-slate-800 dark:text-slate-200 font-medium truncate">{tx.description}</p>
                        </Tooltip>
                        <Badge
                          variant="outline"
                          className={`h-auto text-[9px] font-bold px-1.5 py-0 mt-0.5 ${
                            tx.type === 'PAYMENT_ADJUSTMENT'
                              ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {tx.type}
                        </Badge>
                      </td>
                      <td className={`${isCollapsed ? 'px-2.5 xl:px-4' : 'px-2 xl:px-3'} py-3.5 text-center whitespace-nowrap`}>
                        <Badge className="h-auto min-h-5 bg-slate-900 dark:bg-slate-800 text-white font-bold text-[10px] uppercase border-none px-2 py-0.5 shadow-none">
                          {tx.method}
                        </Badge>
                      </td>
                      <td className={`${isCollapsed ? 'px-3 xl:px-4' : 'px-2 xl:px-3.5'} py-3.5 font-mono text-[11px] text-slate-500 dark:text-slate-400 min-w-0`}>
                        <Tooltip content={tx.reference || ''} disabled={!tx.reference} side="top">
                          <span className="block truncate">{tx.reference || '—'}</span>
                        </Tooltip>
                      </td>
                      <td className={`${isCollapsed ? 'px-3.5 xl:px-5' : 'px-2.5 xl:px-4'} py-3.5 text-right font-mono font-black text-sm whitespace-nowrap tabular-nums ${tx.amount < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                        {tx.amount < 0 ? formatNPR(tx.amount) : `+${formatNPR(tx.amount)}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {!loading && filteredTransactions.length > 0 && (
          <Pagination
            currentPage={paginatedTransactions.meta.page}
            totalItems={paginatedTransactions.meta.total}
            pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
            onPageChange={(p) =>
              setTxPage(clampPage(p, filteredTransactions.length, DEFAULT_DASHBOARD_PAGE_SIZE))
            }
            itemLabel="transaction"
            itemsLabel="transactions"
            hideNavigationOnSinglePage
            className="rounded-none border-x-0 border-b-0 border-t border-slate-100 dark:border-slate-800 shadow-none"
          />
        )}
      </CardContent>
    </Card>
  );
};

export default FinancialTransactionsJournal;
