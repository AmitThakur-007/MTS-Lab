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
import { ErrorState } from '@/components/common/ErrorState';
import { LoadErrorState, isSessionExpiredError, toLoadErrorState } from '@/lib/loadError';
import { useAuthStore } from '@/store/authStore';

export const FinancialTransactionsJournal: React.FC = () => {
  const { isCollapsed } = useDashboardSidebar();
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [loadError, setLoadError] = useState<LoadErrorState | null>(null);
  const [search, setSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [txPage, setTxPage] = useState(1);
  const fetchSeqRef = useRef(0);

  const fetchTransactions = async () => {
    if (!useAuthStore.getState().token) {
      setLoading(false);
      return;
    }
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
      if (isSessionExpiredError(err) || !useAuthStore.getState().token) return;
      console.error('[FETCH TRANSACTIONS ERROR]', err);
      setLoadError(toLoadErrorState(err));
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
    <Card className="min-w-0 w-full py-0 gap-0 rounded-2xl border-[var(--line)] shadow-xs bg-[var(--surface)] overflow-hidden">
      <CardHeader className="p-4 sm:p-5 pb-4 border-b border-[var(--line)] bg-[var(--raised)]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 min-w-0">
          <div className="min-w-0">
            <CardTitle className="text-base font-extrabold text-[var(--ink)] tracking-tight flex items-center gap-2">
              <Receipt className="w-4 h-4 text-[var(--ok)] shrink-0" />
              <span className="truncate">Financial Transaction Journal &amp; Cash Inflow</span>
            </CardTitle>
            <CardDescription className="text-xs text-[var(--ink-2)] font-medium mt-0.5">
              Real-time ledger of all intake advances, settlement balances, counter payments, and digital collections.
            </CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportCSV}
              className="rounded-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink-2)] text-xs font-bold h-9 px-3 gap-1.5 cursor-pointer hover:bg-[var(--raised)] shrink-0"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--ok)] shrink-0" />
              <span>Export Journal CSV</span>
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={fetchTransactions}
              className="rounded-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink-2)] text-xs font-bold h-9 px-3 gap-1.5 cursor-pointer hover:bg-[var(--raised)] shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[var(--ink-2)] shrink-0 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </Button>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 pt-3 min-w-0">
          <div className="relative md:col-span-2 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--ink-3)] shrink-0" />
            <Input
              placeholder="Search by job#, customer, phone, ref..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9 h-9 text-xs font-medium rounded-xl border-[var(--line)] bg-[var(--surface)]"
            />
          </div>

          <div className="min-w-0">
            <Select value={methodFilter} onValueChange={setMethodFilter}>
              <SelectTrigger className="w-full h-9 rounded-xl text-xs font-bold border-[var(--line)] bg-[var(--surface)]">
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
            <div className="bg-[var(--ok-soft)] px-3 py-1.5 rounded-xl border border-[var(--ok)]/30 text-xs font-extrabold text-[var(--ok)] truncate max-w-full">
              Filtered Inflow:{' '}
              <span className="font-mono text-[var(--ok)] tabular-nums">
                {(loading && !hasLoaded) || (!hasLoaded && Boolean(loadError)) ? '—' : formatNPR(totalInflow)}
              </span>
            </div>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-0 min-w-0" aria-busy={loading && hasLoaded}>
        {loadError && hasLoaded && (
          <ErrorState
            inline
            title="Couldn't refresh transaction journal"
            message={loadError.message}
            onRetry={loadError.forbidden ? undefined : fetchTransactions}
            isRetrying={loading}
            className="m-4 mb-0"
          />
        )}
        {loading && !hasLoaded ? (
          <FinancialTransactionsJournalSkeleton rows={6} isCollapsed={isCollapsed} />
        ) : loadError && !hasLoaded ? (
          <ErrorState
            compact
            title="Couldn't load transaction journal"
            message={loadError.message}
            onRetry={loadError.forbidden ? undefined : fetchTransactions}
            isRetrying={loading}
            className="m-4"
          />
        ) : paginatedTransactions.data.length === 0 ? (
          <div className="py-12 text-center text-[var(--ink-3)] text-xs">
            No transactions recorded in journal.
          </div>
        ) : (
          <>
            {/* Portrait Tablet & Mobile Stacked Cards (< lg / 1024px) */}
            <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:gap-3 md:p-4 divide-[var(--line)] min-w-0">
              {paginatedTransactions.data.map((tx, idx) => (
                <div key={tx.id || idx} className="p-4 md:rounded-xl md:border md:border-[var(--line)] space-y-2 text-xs min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-mono font-black text-[var(--ink)]">{tx.repairNumber}</div>
                      <div className="text-[11px] font-semibold text-[var(--ink-2)] break-words">{tx.customerName}</div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className={`font-mono font-black text-sm tabular-nums whitespace-nowrap ${tx.amount < 0 ? 'text-[var(--bad)]' : 'text-[var(--ok)]'}`}>
                        {tx.amount < 0 ? formatNPR(tx.amount) : `+${formatNPR(tx.amount)}`}
                      </div>
                      <div className="text-[10px] text-[var(--ink-3)] font-mono">
                        {tx.nepalDate || tx.date?.slice(0, 10)}
                      </div>
                    </div>
                  </div>
                  <p className="text-[var(--ink-2)] font-medium break-words">{tx.description}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <div className="flex items-center gap-1.5">
                      <Badge className="h-auto min-h-5 bg-[var(--brand-fill)] text-[var(--on-brand)] font-bold text-[10px] uppercase border-none px-2 py-0.5 shadow-none">
                        {tx.method}
                      </Badge>
                      <Badge
                        variant="outline"
                        className={`h-auto text-[9px] font-bold px-1.5 py-0 ${
                          tx.type === 'PAYMENT_ADJUSTMENT'
                            ? 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30'
                            : 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]'
                        }`}
                      >
                        {tx.type}
                      </Badge>
                    </div>
                    {tx.reference && (
                      <Tooltip content={tx.reference} side="top">
                        <span className="font-mono text-[10px] text-[var(--ink-2)] truncate max-w-[160px]">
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
                  <tr className="border-b border-[var(--line)] bg-[var(--raised)] text-[10px] font-black uppercase tracking-wider text-[var(--ink-2)]">
                    <th className={`${isCollapsed ? 'px-3.5 xl:px-5' : 'px-2.5 xl:px-4'} py-3.5 whitespace-nowrap`}>Date &amp; Time</th>
                    <th className={`${isCollapsed ? 'px-3 xl:px-4' : 'px-2 xl:px-3.5'} py-3.5`}>Job / Customer</th>
                    <th className={`${isCollapsed ? 'px-3 xl:px-4' : 'px-2 xl:px-3.5'} py-3.5`}>Description</th>
                    <th className={`${isCollapsed ? 'px-2.5 xl:px-4' : 'px-2 xl:px-3'} py-3.5 text-center whitespace-nowrap`}>Payment Method</th>
                    <th className={`${isCollapsed ? 'px-3 xl:px-4' : 'px-2 xl:px-3.5'} py-3.5`}>Reference</th>
                    <th className={`${isCollapsed ? 'px-3.5 xl:px-5' : 'px-2.5 xl:px-4'} py-3.5 text-right whitespace-nowrap`}>Inflow Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--line)] font-medium text-[var(--ink-2)]">
                  {paginatedTransactions.data.map((tx, idx) => (
                    <tr key={tx.id || idx} className="hover:bg-[var(--raised)] transition-colors">
                      <td className={`${isCollapsed ? 'px-3.5 xl:px-5' : 'px-2.5 xl:px-4'} py-3.5 whitespace-nowrap`}>
                        <div className="font-mono font-bold text-[var(--ink)]">{tx.nepalDate || tx.date?.slice(0, 10)}</div>
                        <div className="text-[10px] text-[var(--ink-3)]">{tx.date ? formatNepalTime(tx.date) : ''}</div>
                      </td>
                      <td className={`${isCollapsed ? 'px-3 xl:px-4' : 'px-2 xl:px-3.5'} py-3.5 min-w-0`}>
                        <Tooltip content={tx.repairNumber} side="top">
                          <div className="font-mono font-black text-[var(--ink)] truncate">{tx.repairNumber}</div>
                        </Tooltip>
                        <Tooltip content={tx.customerName} side="top">
                          <div className="text-[var(--ink-2)] font-semibold truncate">{tx.customerName}</div>
                        </Tooltip>
                      </td>
                      <td className={`${isCollapsed ? 'px-3 xl:px-4' : 'px-2 xl:px-3.5'} py-3.5 min-w-0`}>
                        <Tooltip content={tx.description} side="top" maxWidth="320px">
                          <p className="text-[var(--ink)] font-medium truncate">{tx.description}</p>
                        </Tooltip>
                        <Badge
                          variant="outline"
                          className={`h-auto text-[9px] font-bold px-1.5 py-0 mt-0.5 ${
                            tx.type === 'PAYMENT_ADJUSTMENT'
                              ? 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30'
                              : 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]'
                          }`}
                        >
                          {tx.type}
                        </Badge>
                      </td>
                      <td className={`${isCollapsed ? 'px-2.5 xl:px-4' : 'px-2 xl:px-3'} py-3.5 text-center whitespace-nowrap`}>
                        <Badge className="h-auto min-h-5 bg-[var(--brand-fill)] text-[var(--on-brand)] font-bold text-[10px] uppercase border-none px-2 py-0.5 shadow-none">
                          {tx.method}
                        </Badge>
                      </td>
                      <td className={`${isCollapsed ? 'px-3 xl:px-4' : 'px-2 xl:px-3.5'} py-3.5 font-mono text-[11px] text-[var(--ink-2)] min-w-0`}>
                        <Tooltip content={tx.reference || ''} disabled={!tx.reference} side="top">
                          <span className="block truncate">{tx.reference || '—'}</span>
                        </Tooltip>
                      </td>
                      <td className={`${isCollapsed ? 'px-3.5 xl:px-5' : 'px-2.5 xl:px-4'} py-3.5 text-right font-mono font-black text-sm whitespace-nowrap tabular-nums ${tx.amount < 0 ? 'text-[var(--bad)]' : 'text-[var(--ok)]'}`}>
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
            className="rounded-none border-x-0 border-b-0 border-t border-[var(--line)] shadow-none"
          />
        )}
      </CardContent>
    </Card>
  );
};

export default FinancialTransactionsJournal;
