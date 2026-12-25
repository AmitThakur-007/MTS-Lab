import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import { useDashboardSidebar } from '@/context/SidebarContext';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { DestructiveConfirmDialog } from '@/components/common/DestructiveConfirmDialog';
import { ShopEnquiriesListSkeleton } from '@/components/shop/ShopSkeletons';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { format } from 'date-fns';
import {
  getShopCapabilitiesForRole,
  MTS_SHOP_WHATSAPP_NUMBER,
  SHOP_ENQUIRY_STATUS_LABELS,
  type ShopEnquiryRecord,
  type ShopEnquiryStatus,
} from '@/types/shop';
import {
  MessageCircleQuestion,
  Search,
  MessageCircle,
  ExternalLink,
  Edit,
  Trash2,
  Loader2,
  Info,
} from 'lucide-react';

interface EnquiriesResponse {
  enquiries: ShopEnquiryRecord[];
  total: number;
  counts: {
    total: number;
    NEW: number;
    CONTACTED: number;
    FOLLOW_UP: number;
    RESOLVED: number;
  };
}

function getStatusBadgeTone(status: ShopEnquiryStatus): string {
  switch (status) {
    case 'NEW':
      return 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-300 dark:border-cyan-800';
    case 'CONTACTED':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-300 dark:border-indigo-800';
    case 'FOLLOW_UP':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
    case 'RESOLVED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800';
  }
}

export default function ShopEnquiriesPage() {
  const { user } = useAuthStore();
  const capabilities = getShopCapabilitiesForRole(user?.role);
  const { isCollapsed } = useDashboardSidebar();

  const [enquiries, setEnquiries] = useState<ShopEnquiryRecord[]>([]);
  const [counts, setCounts] = useState({
    total: 0,
    NEW: 0,
    CONTACTED: 0,
    FOLLOW_UP: 0,
    RESOLVED: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ShopEnquiryStatus>('ALL');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');

  const [editingEnquiry, setEditingEnquiry] = useState<ShopEnquiryRecord | null>(null);
  const [editStatus, setEditStatus] = useState<ShopEnquiryStatus>('NEW');
  const [editNotes, setEditNotes] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ShopEnquiryRecord | null>(null);

  const fetchEnquiries = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'ALL') params.set('status', statusFilter);
      if (searchTerm.trim()) params.set('search', searchTerm.trim());
      if (fromDate) params.set('fromDate', fromDate);
      if (toDate) params.set('toDate', toDate);

      const queryStr = params.toString();
      const res = await api.get<EnquiriesResponse>(`/shop/enquiries${queryStr ? `?${queryStr}` : ''}`);
      setEnquiries(res.enquiries || []);
      if (res.counts) setCounts(res.counts);
      setLastUpdated(new Date());
    } catch (err: any) {
      setError(err?.message || 'Failed to load Product Enquiries.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchTerm, fromDate, toDate]);

  useEffect(() => {
    fetchEnquiries();
  }, [fetchEnquiries]);

  useRealtimeSync(['shopenquiry'], () => {
    fetchEnquiries(true);
  });

  const openEditModal = (item: ShopEnquiryRecord) => {
    setEditingEnquiry(item);
    setEditStatus(item.status);
    setEditNotes(item.internalNotes || '');
  };

  const handleSaveUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEnquiry) return;
    setSavingEdit(true);
    try {
      await api.patch(`/shop/enquiries/${editingEnquiry.id}`, {
        status: editStatus,
        internalNotes: editNotes.trim(),
      });
      toast.success('Enquiry status & notes updated');
      setEditingEnquiry(null);
      await fetchEnquiries(true);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update enquiry');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await api.delete(`/shop/enquiries/${deleteTarget.id}`);
    toast.success('Enquiry record removed');
    await fetchEnquiries(true);
  };

  const buildFollowUpWhatsAppLink = (item: ShopEnquiryRecord) => {
    const msg = `Namaste from MTS Lab! Following up regarding your enquiry on ${item.productTitle}${item.productSku ? ` (SKU: ${item.productSku})` : ''}. ${item.productUrl}`;
    return `https://wa.me/${MTS_SHOP_WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;
  };

  const kpiCards = useMemo(
    () => [
      { label: 'Total Initiations', value: counts.total, key: 'ALL' as const },
      { label: 'New', value: counts.NEW, key: 'NEW' as const },
      { label: 'Contacted', value: counts.CONTACTED, key: 'CONTACTED' as const },
      { label: 'Follow-Up', value: counts.FOLLOW_UP, key: 'FOLLOW_UP' as const },
      { label: 'Resolved', value: counts.RESOLVED, key: 'RESOLVED' as const },
    ],
    [counts]
  );

  const desktopTableClass = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');
  const tabletTableClass = cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden');

  return (
    <div className="space-y-5 min-w-0">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            Product Enquiries
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Track WhatsApp product enquiry initiations and manage staff follow-up notes.
          </p>
        </div>
        <DashboardRefreshButton
          onRefresh={() => fetchEnquiries(true)}
          lastUpdated={lastUpdated}
          size="sm"
        />
      </div>

      {/* Honest Tracking Scope Notice */}
      <div className="rounded-2xl border border-cyan-200 dark:border-cyan-900/70 bg-cyan-50/70 dark:bg-cyan-950/30 px-4 py-3 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-cyan-600 dark:text-cyan-400 shrink-0 mt-0.5" />
        <p className="text-xs text-cyan-950 dark:text-cyan-200 leading-relaxed">
          Records below capture customer <span className="font-bold">WhatsApp enquiry initiations</span> (button clicks with generated product context). Final messaging happens inside WhatsApp on{' '}
          <span className="font-mono font-bold">+977 9869276668</span>.
        </p>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 min-w-0">
        {kpiCards.map((card) => {
          const active = statusFilter === card.key;
          return (
            <button
              key={card.label}
              type="button"
              onClick={() => setStatusFilter(card.key)}
              className="text-left cursor-pointer"
            >
              <Card
                className={cn(
                  'mts-surface-card rounded-2xl border transition-colors shadow-xs',
                  active
                    ? 'border-[var(--accent-primary)] bg-[var(--nav-active-bg)]'
                    : 'border-[var(--border-default)] bg-[var(--surface-primary)] hover:bg-[var(--surface-hover)]'
                )}
              >
                <CardContent className="p-3.5 space-y-1">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    {card.label}
                  </p>
                  <p className="text-xl sm:text-2xl font-black text-[var(--text-primary)] tabular-nums">
                    {card.value}
                  </p>
                </CardContent>
              </Card>
            </button>
          );
        })}
      </div>

      {/* Filter Bar */}
      <div className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search product title, SKU, notes, or handler..."
            className="pl-9 h-9 rounded-xl text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter enquiry status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'ALL' | ShopEnquiryStatus)}
            className="h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="ALL">All Statuses</option>
            {(Object.keys(SHOP_ENQUIRY_STATUS_LABELS) as ShopEnquiryStatus[]).map((key) => (
              <option key={key} value={key}>
                {SHOP_ENQUIRY_STATUS_LABELS[key]}
              </option>
            ))}
          </select>
          <Input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="h-9 w-auto rounded-xl text-xs"
          />
          <Input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="h-9 w-auto rounded-xl text-xs"
          />
        </div>
      </div>

      {/* Content */}
      {loading && enquiries.length === 0 ? (
        <ShopEnquiriesListSkeleton isCollapsed={isCollapsed} />
      ) : error && enquiries.length === 0 ? (
        <ErrorState
          title="Unable to load Product Enquiries"
          message={error}
          onRetry={() => fetchEnquiries()}
        />
      ) : enquiries.length === 0 ? (
        <EmptyState
          icon={MessageCircleQuestion}
          title="No product enquiries logged yet"
          description="When storefront visitors click Enquire on WhatsApp for any product, an initiation record appears here for team follow-up."
          actionLabel={statusFilter !== 'ALL' || searchTerm || fromDate || toDate ? 'Clear Filters' : undefined}
          onAction={() => {
            setSearchTerm('');
            setStatusFilter('ALL');
            setFromDate('');
            setToDate('');
          }}
        />
      ) : (
        <>
          {/* Mobile Stacked Cards (< md) */}
          <div className="md:hidden space-y-3" data-testid="shop-enquiries-mobile-cards">
            {enquiries.map((item) => (
              <div
                key={item.id}
                className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 space-y-3 shadow-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-extrabold text-[var(--text-primary)] line-clamp-1">
                      {item.productTitle}
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                      {item.categoryName || 'Shop Product'}
                      {item.productSku ? ` · SKU: ${item.productSku}` : ''}
                    </p>
                  </div>
                  <Badge variant="outline" className={cn('text-[10px] font-bold rounded-md px-2 py-0.5 shrink-0', getStatusBadgeTone(item.status))}>
                    {SHOP_ENQUIRY_STATUS_LABELS[item.status]}
                  </Badge>
                </div>

                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-2.5 text-[11px] text-[var(--text-secondary)] space-y-1">
                  <p className="line-clamp-2">{item.whatsappMessage}</p>
                  {item.internalNotes && (
                    <p className="text-[11px] font-semibold text-[var(--text-primary)] pt-1 border-t border-[var(--border-subtle)]">
                      Note: {item.internalNotes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-[var(--text-muted)]">
                    {format(new Date(item.createdAt), 'dd MMM yy, HH:mm')}
                  </span>
                  <div className="flex items-center gap-1.5">
                    {item.productSlug && (
                      <a
                        href={`/shop/${item.productSlug}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center justify-center h-8 px-2.5 rounded-xl border border-[var(--border-default)] text-xs font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      >
                        Product
                      </a>
                    )}
                    <a
                      href={buildFollowUpWhatsAppLink(item)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      WhatsApp
                    </a>
                    {capabilities.canUpdateEnquiries && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 px-2.5 rounded-xl text-xs font-bold cursor-pointer"
                        onClick={() => openEditModal(item)}
                      >
                        Update
                      </Button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Tablet Compact Table */}
          <div className={cn(tabletTableClass, 'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden shadow-xs')} data-testid="shop-enquiries-tablet-table">
            <table className="w-full table-fixed text-left border-collapse">
              <colgroup>
                <col className="w-[42%]" />
                <col className="w-[18%]" />
                <col className="w-[20%]" />
                <col className="w-[20%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3 px-3">PRODUCT &amp; MESSAGE</th>
                  <th className="py-3 px-2">STATUS</th>
                  <th className="py-3 px-2">LOGGED</th>
                  <th className="py-3 px-3 text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {enquiries.map((item) => (
                  <tr key={item.id} className="hover:bg-[var(--surface-hover)] transition-colors">
                    <td className="py-3 px-3 min-w-0">
                      <p className="font-bold text-[var(--text-primary)] truncate">{item.productTitle}</p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                        {item.internalNotes || item.whatsappMessage}
                      </p>
                    </td>
                    <td className="py-3 px-2">
                      <Badge variant="outline" className={cn('text-[10px] font-bold rounded-md px-2 py-0.5', getStatusBadgeTone(item.status))}>
                        {SHOP_ENQUIRY_STATUS_LABELS[item.status]}
                      </Badge>
                    </td>
                    <td className="py-3 px-2 text-[11px] text-[var(--text-muted)]">
                      <span className="block">{format(new Date(item.createdAt), 'dd MMM yy')}</span>
                      <span className="block text-[10px]">{format(new Date(item.createdAt), 'HH:mm')}</span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Tooltip content="WhatsApp Follow-Up" side="top">
                          <a
                            href={buildFollowUpWhatsAppLink(item)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Open WhatsApp follow-up"
                            className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                        </Tooltip>
                        {capabilities.canUpdateEnquiries && (
                          <Tooltip content="Update Status & Notes" side="top">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label="Update status and notes"
                              className="h-8 w-8 rounded-lg cursor-pointer"
                              onClick={() => openEditModal(item)}
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </Button>
                          </Tooltip>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Desktop Table */}
          <div className={cn(desktopTableClass, 'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden shadow-xs')} data-testid="shop-enquiries-desktop-table">
            <table className="w-full table-fixed text-left border-collapse">
              <colgroup>
                <col className="w-[24%]" />
                <col className="w-[12%]" />
                <col className="w-[28%]" />
                <col className="w-[12%]" />
                <col className="w-[12%]" />
                <col className="w-[12%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3 px-3">PRODUCT</th>
                  <th className="py-3 px-3">SOURCE</th>
                  <th className="py-3 px-3">MESSAGE &amp; STAFF NOTES</th>
                  <th className="py-3 px-3">STATUS</th>
                  <th className="py-3 px-3">LOGGED AT</th>
                  <th className="py-3 px-3 text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {enquiries.map((item) => (
                  <tr key={item.id} className="hover:bg-[var(--surface-hover)] transition-colors">
                    <td className="py-3 px-3 min-w-0">
                      <p className="font-bold text-[var(--text-primary)] truncate">{item.productTitle}</p>
                      <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                        {item.categoryName || 'Catalog'}
                        {item.productSku ? ` · SKU: ${item.productSku}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-3">
                      <span className="inline-flex px-2 py-0.5 rounded-md bg-[var(--surface-secondary)] text-[10px] font-bold text-[var(--text-secondary)]">
                        {item.source.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="py-3 px-3 min-w-0">
                      <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">{item.whatsappMessage}</p>
                      {item.internalNotes && (
                        <p className="text-[11px] font-semibold text-[var(--text-primary)] mt-1 truncate">
                          Note: {item.internalNotes}
                        </p>
                      )}
                    </td>
                    <td className="py-3 px-3">
                      <Badge variant="outline" className={cn('text-[10px] font-bold rounded-md px-2 py-0.5', getStatusBadgeTone(item.status))}>
                        {SHOP_ENQUIRY_STATUS_LABELS[item.status]}
                      </Badge>
                    </td>
                    <td className="py-3 px-3 text-[11px] text-[var(--text-muted)]">
                      <span className="block font-medium text-[var(--text-secondary)]">
                        {format(new Date(item.createdAt), 'dd MMM yy')}
                      </span>
                      <span className="block text-[10px]">
                        {format(new Date(item.createdAt), 'HH:mm')}
                        {item.handledByName ? ` · ${item.handledByName}` : ''}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        {item.productSlug && (
                          <Tooltip content="View Product Page" side="top">
                            <a
                              href={`/shop/${item.productSlug}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label="Open public product profile"
                              className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </Tooltip>
                        )}
                        <Tooltip content="WhatsApp Reply" side="top">
                          <a
                            href={buildFollowUpWhatsAppLink(item)}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Open WhatsApp reply"
                            className="inline-flex items-center justify-center h-8 w-8 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/50"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                        </Tooltip>
                        {capabilities.canUpdateEnquiries && (
                          <Tooltip content="Update Status & Notes" side="top">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label="Update status and notes"
                              className="h-8 w-8 rounded-lg cursor-pointer"
                              onClick={() => openEditModal(item)}
                            >
                              <Edit className="w-3.5 h-3.5" />
                            </Button>
                          </Tooltip>
                        )}
                        {capabilities.canDeleteProducts && (
                          <Tooltip content="Delete Enquiry" side="top">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label="Delete enquiry log"
                              className="h-8 w-8 rounded-lg text-rose-500 hover:text-rose-600 cursor-pointer"
                              onClick={() => setDeleteTarget(item)}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </Tooltip>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Update Enquiry Status & Notes Dialog */}
      <Dialog open={Boolean(editingEnquiry)} onOpenChange={(o) => !o && setEditingEnquiry(null)}>
        <DialogContent className="w-[calc(100vw-24px)] max-w-lg rounded-3xl border border-[var(--border-default)] bg-[var(--modal-surface)] p-0 overflow-hidden">
          {editingEnquiry && (
            <form onSubmit={handleSaveUpdate}>
              <DialogHeader className="px-5 py-4 border-b border-[var(--border-default)] bg-[var(--surface-secondary)]">
                <DialogTitle className="text-base font-extrabold text-[var(--text-primary)]">
                  Update Enquiry Follow-Up
                </DialogTitle>
                <DialogDescription className="text-xs text-[var(--text-muted)]">
                  {editingEnquiry.productTitle}
                  {editingEnquiry.productSku ? ` · SKU: ${editingEnquiry.productSku}` : ''}
                </DialogDescription>
              </DialogHeader>
              <div className="p-5 space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="enquiry-status" className="text-xs font-bold">
                    Follow-Up Status
                  </Label>
                  <select
                    id="enquiry-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as ShopEnquiryStatus)}
                    className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium text-[var(--text-primary)]"
                  >
                    {(Object.keys(SHOP_ENQUIRY_STATUS_LABELS) as ShopEnquiryStatus[]).map((key) => (
                      <option key={key} value={key}>
                        {SHOP_ENQUIRY_STATUS_LABELS[key]}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="enquiry-notes" className="text-xs font-bold">
                    Internal Staff Notes
                  </Label>
                  <Textarea
                    id="enquiry-notes"
                    rows={3}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Record customer compatibility confirmation, branch visit time, or quote shared via WhatsApp..."
                    className="rounded-xl text-xs"
                  />
                </div>
              </div>
              <DialogFooter className="px-5 py-3.5 border-t border-[var(--border-default)] bg-[var(--surface-secondary)] gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditingEnquiry(null)}
                  className="rounded-xl h-9 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="accent"
                  disabled={savingEdit}
                  className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
                >
                  {savingEdit && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Follow-Up
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <DestructiveConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete Enquiry Record?"
        description={`Remove enquiry initiation record for "${deleteTarget?.productTitle || 'product'}"?`}
        confirmButtonText="Remove Record"
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
