import React, { useEffect, useState } from 'react';
import { Printer, Download, Loader2, FileText, AlertCircle } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { api } from '@/services/api';
import { formatDeviceName } from '@/lib/device';
import { formatNepalDateTime } from '@/lib/nepalDate';
import { formatNPR } from '@/lib/format';
import { generateRepairReport } from '@/services/reportService';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

export interface RepairPrintReportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentPageRepairs: any[];
  allFilteredRepairsLocal: any[];
  totalFilteredCount: number;
  activeStatusTab: string;
  datePreset: string;
  customStartDate?: string;
  customEndDate?: string;
  selectedTechId: string;
  selectedTechLabel?: string;
  selectedBrandFilter?: string;
  searchQuery: string;
  hideFinancials: boolean;
}

export function RepairPrintReportModal({
  open,
  onOpenChange,
  currentPageRepairs,
  allFilteredRepairsLocal,
  totalFilteredCount,
  activeStatusTab,
  datePreset,
  customStartDate,
  customEndDate,
  selectedTechId,
  selectedTechLabel,
  selectedBrandFilter = 'ALL',
  searchQuery,
  hideFinancials,
}: RepairPrintReportModalProps) {
  const [scope, setScope] = useState<'CURRENT_PAGE' | 'ALL_FILTERED'>('ALL_FILTERED');
  const [allRecords, setAllRecords] = useState<any[]>(allFilteredRepairsLocal);
  const [loadingAll, setLoadingAll] = useState(false);

  useEffect(() => {
    setAllRecords(allFilteredRepairsLocal);
  }, [allFilteredRepairsLocal]);

  useEffect(() => {
    if (!open || scope !== 'ALL_FILTERED') return;
    // If local filtered list already equals totalFilteredCount, avoid redundant network call
    if (allFilteredRepairsLocal.length >= totalFilteredCount && totalFilteredCount > 0) {
      setAllRecords(allFilteredRepairsLocal);
      return;
    }

    let active = true;
    const fetchAllMatching = async () => {
      setLoadingAll(true);
      try {
        const params = new URLSearchParams();
        params.set('limit', '10000');
        params.set('page', '1');
        if (activeStatusTab !== 'ALL') params.set('status', activeStatusTab);
        if (datePreset !== 'ALL') params.set('preset', datePreset);
        if (datePreset === 'CUSTOM' && customStartDate) params.set('startDate', customStartDate);
        if (datePreset === 'CUSTOM' && customEndDate) params.set('endDate', customEndDate);
        if (selectedTechId !== 'ALL') params.set('technicianId', selectedTechId);
        if (selectedBrandFilter && selectedBrandFilter !== 'ALL') params.set('brand', selectedBrandFilter);
        if (searchQuery.trim()) params.set('search', searchQuery.trim());

        const res = await api.get(`/repairs?${params.toString()}`);
        if (active && Array.isArray(res?.repairs)) {
          setAllRecords(res.repairs);
        }
      } catch (err: any) {
        toast.error(err?.message || 'Could not load complete report rows; showing loaded records.');
      } finally {
        if (active) setLoadingAll(false);
      }
    };
    fetchAllMatching();
    return () => {
      active = false;
    };
  }, [
    open,
    scope,
    activeStatusTab,
    datePreset,
    customStartDate,
    customEndDate,
    selectedTechId,
    selectedBrandFilter,
    searchQuery,
    allFilteredRepairsLocal,
    totalFilteredCount,
  ]);

  const rows = scope === 'CURRENT_PAGE' ? currentPageRepairs : allRecords;
  const generatedNpt = formatNepalDateTime(new Date());

  const filterSummaryParts: string[] = [
    `Status: ${activeStatusTab === 'ALL' ? 'All Jobs' : activeStatusTab.replace(/_/g, ' ')}`,
    `Date (NPT): ${
      datePreset === 'CUSTOM'
        ? `${customStartDate || '...'} to ${customEndDate || '...'}`
        : datePreset.replace(/_/g, ' ')
    }`,
  ];
  if (selectedTechId !== 'ALL') {
    filterSummaryParts.push(`Technician: ${selectedTechLabel || selectedTechId}`);
  }
  if (selectedBrandFilter && selectedBrandFilter !== 'ALL') {
    filterSummaryParts.push(`Brand: ${selectedBrandFilter}`);
  }
  if (searchQuery.trim()) {
    filterSummaryParts.push(`Search: "${searchQuery.trim()}"`);
  }
  const filterSummary = filterSummaryParts.join(' · ');

  const totalEstimated = rows.reduce((sum, r) => sum + (Number(r.estimatedCost ?? 0) || 0), 0);
  const totalPaid = rows.reduce((sum, r) => sum + (Number(r.totalPaid ?? r.advancePaid ?? 0) || 0), 0);
  const totalDue = Math.max(0, totalEstimated - totalPaid);

  const handleDirectPrint = () => {
    if (rows.length === 0) {
      toast.error('No repair records available to print.');
      return;
    }
    if (typeof document !== 'undefined') {
      document.body.classList.add('mts-a4-report-print-mode');
      const cleanup = () => {
        document.body.classList.remove('mts-a4-report-print-mode');
        window.removeEventListener('afterprint', cleanup);
      };
      window.addEventListener('afterprint', cleanup);
      window.print();
      setTimeout(cleanup, 1200);
    }
  };

  const handleDownloadPdf = async () => {
    if (rows.length === 0) {
      toast.error('No repair records available to export.');
      return;
    }
    try {
      await generateRepairReport(
        rows,
        `Repair Workorder Report (${scope === 'CURRENT_PAGE' ? 'Current Page' : 'All Filtered'})`,
        {
          filterSummary,
          hideFinancials,
        }
      );
      toast.success('PDF Report downloaded successfully');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to generate PDF report');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="mts-modal-surface w-[calc(100vw-16px)] max-w-6xl max-h-[92dvh] p-0 gap-0 flex flex-col overflow-hidden bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
        {/* Modal Controls Header (Hidden during print) */}
        <DialogHeader className="mts-surface-secondary px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 shrink-0 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 pr-7">
            <div>
              <DialogTitle className="text-base sm:text-lg font-bold flex items-center gap-2">
                <FileText className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
                Print & Export Repair Workorder Report
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {filterSummary}
              </DialogDescription>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="mts-surface-card inline-flex rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-0.5">
                <button
                  type="button"
                  onClick={() => setScope('CURRENT_PAGE')}
                  className={cn(
                    'px-2.5 py-1 rounded-md text-xs font-semibold transition-colors',
                    scope === 'CURRENT_PAGE'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  Current Page ({currentPageRepairs.length})
                </button>
                <button
                  type="button"
                  onClick={() => setScope('ALL_FILTERED')}
                  className={cn(
                    'px-2.5 py-1 rounded-md text-xs font-semibold transition-colors',
                    scope === 'ALL_FILTERED'
                      ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  )}
                >
                  All Filtered ({allRecords.length})
                </button>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDownloadPdf}
                disabled={loadingAll || rows.length === 0}
                className="mts-btn-secondary h-9 px-3 rounded-lg text-xs font-semibold border-slate-200 dark:border-slate-700"
              >
                <Download className="w-3.5 h-3.5 mr-1.5" />
                Download PDF
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleDirectPrint}
                disabled={loadingAll || rows.length === 0}
                className="mts-btn-primary h-9 px-3.5 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-100 dark:hover:bg-slate-200 dark:text-slate-900"
              >
                <Printer className="w-3.5 h-3.5 mr-1.5" />
                Print A4 Report
              </Button>
            </div>
          </div>
        </DialogHeader>

        {/* Scrollable A4 White Paper Preview */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-6 bg-slate-100 dark:bg-slate-950">
          {loadingAll ? (
            <div className="flex flex-col items-center justify-center py-16 text-slate-500 dark:text-slate-400">
              <Loader2 className="w-6 h-6 animate-spin mb-2 text-indigo-500" />
              <span className="text-xs font-medium">Loading all matching records for report...</span>
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-center bg-white rounded-xl border border-slate-200 text-slate-600">
              <AlertCircle className="w-8 h-8 text-slate-400 mb-2" />
              <p className="text-sm font-semibold">No repair records match the active filters</p>
              <p className="text-xs text-slate-500 mt-1">Adjust your status, date range, or search filters to print a report.</p>
            </div>
          ) : (
            <div
              id="mts-a4-print-target"
              className="mts-a4-print-target bg-white text-slate-900 rounded-xl border border-slate-200 shadow-sm p-5 sm:p-7 mx-auto max-w-[1060px]"
            >
              {/* Report Sheet Header */}
              <div className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-slate-900 pb-4 mb-4">
                <div>
                  <h2 className="text-xl font-black tracking-tight text-slate-900">MTS LAB</h2>
                  <p className="text-xs font-medium text-slate-600">
                    Smartphone Hardware &amp; Repair Management System · Kathmandu, Nepal
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">{filterSummary}</p>
                </div>
                <div className="text-left sm:text-right text-xs">
                  <div className="font-bold text-slate-900 uppercase tracking-wide">
                    Repair Workorder Report ({scope === 'CURRENT_PAGE' ? 'Current Page' : 'All Filtered'})
                  </div>
                  <div className="text-slate-600 mt-0.5">Generated (NPT): {generatedNpt}</div>
                  <div className="font-semibold text-slate-800 mt-0.5">Total Records: {rows.length}</div>
                </div>
              </div>

              {/* Totals Summary Strip */}
              {!hideFinancials && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Records</span>
                    <span className="font-bold text-slate-900 text-sm tabular-nums">{rows.length}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-slate-500 block">Estimated Total</span>
                    <span className="font-bold text-slate-900 text-sm tabular-nums">{formatNPR(totalEstimated)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-emerald-700 block">Collected Paid</span>
                    <span className="font-bold text-emerald-700 text-sm tabular-nums">{formatNPR(totalPaid)}</span>
                  </div>
                  <div>
                    <span className="text-[10px] uppercase font-bold text-amber-700 block">Balance Due</span>
                    <span className="font-bold text-amber-700 text-sm tabular-nums">{formatNPR(totalDue)}</span>
                  </div>
                </div>
              )}

              {/* Full Printable Table (light ink, non-truncated problem text) */}
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[11px] leading-snug text-slate-800">
                  <thead>
                    <tr className="bg-slate-900 text-white text-left">
                      <th className="py-2 px-2.5 font-bold">REPAIR # / DATE (NPT)</th>
                      <th className="py-2 px-2.5 font-bold">CUSTOMER</th>
                      <th className="py-2 px-2.5 font-bold">DEVICE / MODEL</th>
                      <th className="py-2 px-2.5 font-bold">PROBLEM DESCRIPTION</th>
                      <th className="py-2 px-2.5 font-bold">TECHNICIAN</th>
                      <th className="py-2 px-2.5 font-bold">STATUS</th>
                      {!hideFinancials && <th className="py-2 px-2.5 font-bold text-right">PAYMENT (NPR)</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {rows.map((r, idx) => {
                      const dev = formatDeviceName(r.deviceBrand, r.deviceModel);
                      const num = r.repairNumber
                        ? String(r.repairNumber).startsWith('#')
                          ? r.repairNumber
                          : `#${r.repairNumber}`
                        : 'N/A';
                      const est = Number(r.estimatedCost ?? 0) || 0;
                      const paid = Number(r.totalPaid ?? r.advancePaid ?? 0) || 0;
                      return (
                        <tr key={r.id || idx} className={idx % 2 === 1 ? 'bg-slate-50/70' : 'bg-white'}>
                          <td className="py-2 px-2.5 align-top whitespace-nowrap">
                            <div className="font-bold font-mono text-slate-900">{num}</div>
                            <div className="text-[10px] text-slate-500">{formatNepalDateTime(r.createdAt)}</div>
                          </td>
                          <td className="py-2 px-2.5 align-top">
                            <div className="font-semibold text-slate-900">{r.customerName || 'Walk-in'}</div>
                            <div className="text-[10px] text-slate-600 font-mono">{r.customerPhone || 'No Phone'}</div>
                          </td>
                          <td className="py-2 px-2.5 align-top font-semibold text-slate-900">{dev.fullName}</td>
                          <td className="py-2 px-2.5 align-top whitespace-normal break-words max-w-[260px]">
                            {r.problemDescription || '—'}
                          </td>
                          <td className="py-2 px-2.5 align-top">{r.technician?.name || 'Unassigned'}</td>
                          <td className="py-2 px-2.5 align-top font-semibold whitespace-nowrap">
                            {String(r.status || '').replace(/_/g, ' ')}
                          </td>
                          {!hideFinancials && (
                            <td className="py-2 px-2.5 align-top text-right font-mono whitespace-nowrap">
                              <div className="font-semibold">Est: {formatNPR(est)}</div>
                              <div className="text-[10px] text-slate-500">
                                Paid: {formatNPR(paid)} ({r.paymentStatus || 'UNPAID'})
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default RepairPrintReportModal;
