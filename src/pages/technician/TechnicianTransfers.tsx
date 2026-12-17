import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowRightLeft,
  Search,
  Check,
  X,
  Clock,
  CircleCheck,
  AlertCircle,
  Plus,
  Loader2,
  Eye,
  Filter,
  User,
  History,
  Send,
  Inbox,
  ShieldCheck,
  RotateCcw
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter
} from '@/components/ui/dialog';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import { formatTimeAgo } from '@/lib/timeUtils';
import { toast } from 'sonner';
import { format } from 'date-fns';
import { cn } from '@/lib/utils';
import TechnicianHeader from './TechnicianHeader';
import { TechnicianTransfersSkeleton } from './TechnicianSkeletons';
import { Pagination } from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE, paginateArray, clampPage } from '@/lib/pagination';
import { formatDeviceName, matchesDeviceSearchQuery } from '@/lib/device';
import { Tooltip } from '@/components/ui/tooltip';

export type TransferTab = 'INCOMING' | 'OUTGOING' | 'HISTORY';

export default function TechnicianTransfers() {
  const { user } = useAuthStore();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<TransferTab>('INCOMING');
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [tabPages, setTabPages] = useState<Record<TransferTab, number>>({
    INCOMING: 1,
    OUTGOING: 1,
    HISTORY: 1,
  });
  const fetchSeqRef = useRef(0);

  // Transfer data
  const [incomingTransfers, setIncomingTransfers] = useState<any[]>([]);
  const [outgoingTransfers, setOutgoingTransfers] = useState<any[]>([]);
  const [historyTransfers, setHistoryTransfers] = useState<any[]>([]);
  const [pendingIncomingCount, setPendingIncomingCount] = useState(0);

  // Active repairs eligible for transfer
  const [myRepairs, setMyRepairs] = useState<any[]>([]);
  const [colleagueTechnicians, setColleagueTechnicians] = useState<any[]>([]);

  // Action states
  const [actionProcessingId, setActionProcessingId] = useState<string | null>(null);

  // New Transfer Modal
  const [isNewTransferOpen, setIsNewTransferOpen] = useState(false);
  const [transferForm, setTransferForm] = useState({
    repairId: '',
    targetTechnicianId: '',
    reason: '',
  });
  const [submittingTransfer, setSubmittingTransfer] = useState(false);

  // Fetch Transfers
  const fetchTransferData = useCallback(async (isBackground = false) => {
    if (!user?.id) return;
    const reqSeq = ++fetchSeqRef.current;
    try {
      if (!isBackground) {
        setLoading(true);
        setFetchError(null);
      }

      const [myRequestsRes, repairsRes, staffRes] = await Promise.allSettled([
        api.get('/repair-transfers/my-requests'),
        api.get('/repairs', { params: { assignedToMe: 'true' } }),
        api.get('/users/staff'),
      ]);

      if (reqSeq !== fetchSeqRef.current) return;

      if (myRequestsRes.status === 'fulfilled' && myRequestsRes.value) {
        const data = myRequestsRes.value;
        const inc = data.incoming || [];
        const out = data.outgoing || [];
        setIncomingTransfers(inc);
        setOutgoingTransfers(out);
        setPendingIncomingCount(typeof data.pendingIncomingCount === 'number' ? data.pendingIncomingCount : inc.filter((t: any) => t.status === 'PENDING').length);

        // Build unified history
        const combined = [...inc, ...out].sort(
          (a, b) => new Date(b.createdAt || b.requestDate).getTime() - new Date(a.createdAt || a.requestDate).getTime()
        );
        setHistoryTransfers(combined);
        setFetchError(null);
      } else {
        setFetchError('Unable to load repair transfer requests. Please retry.');
      }

      if (repairsRes.status === 'fulfilled') {
        const raw = repairsRes.value;
        const list = Array.isArray(raw) ? raw : (raw?.repairs || raw?.data || []);
        // Active repairs eligible to be handed off
        const active = list.filter((r: any) =>
          (r.technicianId === user.id || r.assignedTechnicianId === user.id) &&
          !['REPAIRED', 'READY_FOR_PICKUP', 'DELIVERED', 'CANNOT_REPAIR', 'CANCELLED'].includes(r.status)
        );
        setMyRepairs(active);
      }

      if (staffRes.status === 'fulfilled') {
        const staff = Array.isArray(staffRes.value) ? staffRes.value : [];
        setColleagueTechnicians(
          staff.filter((s: any) =>
            ['TECHNICIAN', 'LEAD_TECHNICIAN', 'HEAD_TECHNICIAN'].includes(s.role) &&
            s.id !== user.id &&
            s.isActive !== false
          )
        );
      }
    } catch (err: any) {
      if (reqSeq !== fetchSeqRef.current) return;
      console.error('[FETCH TRANSFERS ERROR]', err);
      setFetchError(err?.message || 'Unable to load repair transfer requests.');
    } finally {
      if (reqSeq === fetchSeqRef.current && !isBackground) setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchTransferData();
  }, [fetchTransferData]);

  // Real-time synchronization
  useRealtimeSync(['repair_transfer', 'repair'], () => {
    fetchTransferData(true);
  });

  // Respond to transfer (Accept / Reject)
  const handleRespond = async (transferId: string, action: 'ACCEPT' | 'REJECT') => {
    setActionProcessingId(transferId);
    try {
      await api.post(`/repair-transfers/${transferId}/respond`, { action });
      toast.success(action === 'ACCEPT' ? 'Transfer accepted into your active bench.' : 'Transfer request declined.');
      fetchTransferData(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Failed to respond to transfer.');
    } finally {
      setActionProcessingId(null);
    }
  };

  // Cancel outgoing pending transfer
  const handleCancelOutgoing = async (transferId: string) => {
    setActionProcessingId(transferId);
    try {
      await api.post(`/repair-transfers/${transferId}/cancel`, {});
      toast.success('Transfer request successfully cancelled.');
      fetchTransferData(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Failed to cancel transfer.');
    } finally {
      setActionProcessingId(null);
    }
  };

  // Submit new transfer request
  const handleCreateTransfer = async () => {
    if (!transferForm.repairId || !transferForm.targetTechnicianId || !transferForm.reason.trim() || submittingTransfer) {
      toast.error('Please select a repair, a recipient technician, and specify the reason.');
      return;
    }
    setSubmittingTransfer(true);
    try {
      await api.post(`/repairs/${transferForm.repairId}/transfer`, {
        targetTechnicianId: transferForm.targetTechnicianId,
        reason: transferForm.reason.trim(),
      });
      toast.success('Transfer request dispatched to technician.');
      setIsNewTransferOpen(false);
      setTransferForm({ repairId: '', targetTechnicianId: '', reason: '' });
      fetchTransferData(true);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Failed to initiate transfer.');
    } finally {
      setSubmittingTransfer(false);
    }
  };

  // Filter transfers based on search
  const filteredItems = useMemo(() => {
    let sourceList: any[] = [];
    if (activeTab === 'INCOMING') sourceList = incomingTransfers;
    else if (activeTab === 'OUTGOING') sourceList = outgoingTransfers;
    else sourceList = historyTransfers;

    if (!searchQuery.trim()) return sourceList;
    const q = searchQuery.toLowerCase().trim();
    return sourceList.filter(t => {
      const num = String(t.repairNumber || '').toLowerCase();
      const reason = String(t.reason || '').toLowerCase();
      const sender = String(t.senderTechnicianName || '').toLowerCase();
      const receiver = String(t.targetTechnicianName || '').toLowerCase();
      const status = String(t.status || '').toLowerCase();
      return num.includes(q) || reason.includes(q) || sender.includes(q) || receiver.includes(q) || status.includes(q) || matchesDeviceSearchQuery(t.deviceBrand, t.deviceModel, q);
    });
  }, [activeTab, incomingTransfers, outgoingTransfers, historyTransfers, searchQuery]);

  useEffect(() => {
    setTabPages({ INCOMING: 1, OUTGOING: 1, HISTORY: 1 });
  }, [searchQuery]);

  useEffect(() => {
    setTabPages((prev) => ({
      ...prev,
      [activeTab]: clampPage(prev[activeTab] || 1, filteredItems.length, DEFAULT_DASHBOARD_PAGE_SIZE),
    }));
  }, [activeTab, filteredItems.length]);

  const currentTabPage = clampPage(tabPages[activeTab] || 1, filteredItems.length, DEFAULT_DASHBOARD_PAGE_SIZE);
  const { data: paginatedItems } = useMemo(
    () => paginateArray(filteredItems, currentTabPage, DEFAULT_DASHBOARD_PAGE_SIZE),
    [filteredItems, currentTabPage]
  );

  if (loading && incomingTransfers.length === 0 && outgoingTransfers.length === 0 && historyTransfers.length === 0) {
    return <TechnicianTransfersSkeleton />;
  }

  return (
    <div className="space-y-6 pb-24 max-w-7xl mx-auto px-2 sm:px-4">
      {/* 1. Dedicated Header */}
      <TechnicianHeader
        title="Device Transfers Hub"
        subtitle="Technician-to-technician repair handoffs, bench transfers, and approval workflows."
        badgeText={pendingIncomingCount > 0 ? `${pendingIncomingCount} Action Required` : 'Bench Connected'}
        onRefresh={() => fetchTransferData(true)}
        isRefreshing={loading}
        actions={
          <Button
            variant="accent"
            onClick={() => setIsNewTransferOpen(true)}
            className="rounded-xl font-semibold text-xs h-9 px-3.5 shadow-xs cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            <span>Initiate Transfer</span>
          </Button>
        }
      />

      {/* 2. Transfer Statistics Overview */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
        {/* Pending Incoming */}
        <div
          onClick={() => setActiveTab('INCOMING')}
          className={cn(
            "mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-xs transition-all cursor-pointer group",
            pendingIncomingCount > 0
              ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)]/35"
              : "hover:border-[var(--accent-border)]"
          )}
        >
          <div className="flex items-center justify-between gap-2">
            <div className={cn(
              "w-9 h-9 rounded-xl flex items-center justify-center border",
              pendingIncomingCount > 0
                ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]"
                : "bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--border-default)]"
            )}>
              <Inbox className="h-4 w-4" />
            </div>
            <Badge variant="outline" className={cn(
              "text-[10px] font-semibold border",
              pendingIncomingCount > 0
                ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]"
                : "bg-[var(--surface-secondary)] text-[var(--text-muted)] border-[var(--border-default)]"
            )}>
              {pendingIncomingCount > 0 ? 'Action Required' : 'Incoming'}
            </Badge>
          </div>
          <div>
            <div className={cn(
              "text-2xl sm:text-3xl font-black tabular-nums",
              pendingIncomingCount > 0 ? "text-[var(--status-warning)]" : "text-[var(--text-primary)]"
            )}>
              {pendingIncomingCount}
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mt-0.5">Incoming Requests</div>
          </div>
        </div>

        {/* Outgoing Pending */}
        <div
          onClick={() => setActiveTab('OUTGOING')}
          className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-xs hover:border-[var(--accent-border)] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-9 h-9 rounded-xl bg-[var(--status-info-bg)] text-[var(--status-info)] border border-[var(--status-info-border)] flex items-center justify-center">
              <Send className="h-4 w-4" />
            </div>
            <Badge variant="outline" className="text-[10px] font-semibold bg-[var(--status-info-bg)] text-[var(--status-info)] border-[var(--status-info-border)]">
              Dispatched
            </Badge>
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-black text-[var(--text-primary)] tabular-nums">
              {outgoingTransfers.filter(t => t.status === 'PENDING').length}
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mt-0.5">Awaiting Colleague</div>
          </div>
        </div>

        {/* Accepted / Completed */}
        <div
          onClick={() => setActiveTab('HISTORY')}
          className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-xs hover:border-[var(--status-success-border)] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-9 h-9 rounded-xl bg-[var(--status-success-bg)] text-[var(--status-success)] border border-[var(--status-success-border)] flex items-center justify-center">
              <CircleCheck className="h-4 w-4" />
            </div>
            <Badge variant="outline" className="text-[10px] font-semibold bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]">
              Completed
            </Badge>
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-black text-[var(--text-primary)] tabular-nums">
              {historyTransfers.filter(t => t.status === 'ACCEPTED').length}
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mt-0.5">Accepted Handoffs</div>
          </div>
        </div>

        {/* Rejected / Cancelled */}
        <div
          onClick={() => setActiveTab('HISTORY')}
          className="mts-surface-card p-4 rounded-2xl border text-left flex flex-col justify-between gap-3 shadow-xs hover:border-[var(--accent-border)] transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="w-9 h-9 rounded-xl bg-[var(--surface-secondary)] text-[var(--text-secondary)] border border-[var(--border-default)] flex items-center justify-center">
              <History className="h-4 w-4" />
            </div>
            <Badge variant="outline" className="text-[10px] font-semibold bg-[var(--surface-secondary)] text-[var(--text-muted)] border-[var(--border-default)]">
              All Records
            </Badge>
          </div>
          <div>
            <div className="text-2xl sm:text-3xl font-black text-[var(--text-primary)] tabular-nums">
              {historyTransfers.length}
            </div>
            <div className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)] mt-0.5">Total Transfer Log</div>
          </div>
        </div>
      </div>

      {/* 3. Tab Bar & Search Toolbar */}
      <div className="mts-surface-card p-4 sm:p-5 rounded-2xl border shadow-xs space-y-3.5 transition-colors">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 min-w-0">
          {/* Responsive Horizontally Scrollable Tabs without Page Blowout */}
          <div className="w-full sm:w-auto overflow-x-auto no-scrollbar scroll-smooth -mx-1 sm:mx-0 px-1 sm:px-0">
            <div className="inline-flex items-center gap-1.5 p-1 bg-[var(--surface-secondary)] rounded-2xl border border-[var(--border-default)] min-w-max">
              <button
                type="button"
                onClick={() => setActiveTab('INCOMING')}
                className={cn(
                  "px-3.5 sm:px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer",
                  activeTab === 'INCOMING'
                    ? "bg-[var(--surface-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] shadow-2xs border border-[var(--accent-border)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                <Inbox className="h-3.5 w-3.5" />
                <span>Incoming Transfers</span>
                <span className={cn(
                  "text-[10px] px-1.5 py-0.5 rounded-md font-mono font-bold tabular-nums",
                  pendingIncomingCount > 0 ? "bg-[var(--status-warning)] text-white" : "bg-[var(--surface-secondary)] text-[var(--text-muted)] border border-[var(--border-subtle)]"
                )}>
                  {incomingTransfers.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('OUTGOING')}
                className={cn(
                  "px-3.5 sm:px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer",
                  activeTab === 'OUTGOING'
                    ? "bg-[var(--surface-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] shadow-2xs border border-[var(--accent-border)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                <Send className="h-3.5 w-3.5" />
                <span>Outgoing Requests</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-md font-mono font-bold bg-[var(--surface-secondary)] text-[var(--text-muted)] border border-[var(--border-subtle)] tabular-nums">
                  {outgoingTransfers.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('HISTORY')}
                className={cn(
                  "px-3.5 sm:px-4 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer",
                  activeTab === 'HISTORY'
                    ? "bg-[var(--surface-primary)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] shadow-2xs border border-[var(--accent-border)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                <History className="h-3.5 w-3.5" />
                <span>Transfer Audit Log</span>
                <span className="text-[10px] px-1.5 py-0.5 rounded-md font-mono font-bold bg-[var(--surface-secondary)] text-[var(--text-muted)] border border-[var(--border-subtle)] tabular-nums">
                  {historyTransfers.length}
                </span>
              </button>
            </div>
          </div>

          {/* Search Box */}
          <div className="relative flex-1 sm:max-w-xs">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)]" />
            <Input
              placeholder="Search transfers by Repair #, technician, reason..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="mts-input-surface pl-9 h-9 rounded-xl text-xs"
            />
          </div>
        </div>
      </div>

      {/* 4. Content Area */}
      {fetchError && historyTransfers.length === 0 ? (
        <div className="mts-surface-card p-10 rounded-2xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/30 text-center space-y-3">
          <AlertCircle className="h-9 w-9 mx-auto text-[var(--status-danger)]" />
          <h3 className="font-bold text-[var(--text-primary)] text-base">{fetchError}</h3>
          <Button
            size="sm"
            variant="accent"
            onClick={() => fetchTransferData(false)}
            className="rounded-xl font-semibold text-xs h-9 px-4 cursor-pointer"
          >
            Retry Loading Transfers
          </Button>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="mts-surface-card p-12 rounded-2xl border border-dashed text-center space-y-3">
          <ArrowRightLeft className="h-10 w-10 mx-auto text-[var(--text-disabled)]" />
          <h3 className="font-bold text-[var(--text-primary)] text-lg">
            {activeTab === 'INCOMING' && 'No incoming transfer requests'}
            {activeTab === 'OUTGOING' && 'No outgoing transfer requests'}
            {activeTab === 'HISTORY' && 'No transfer history records'}
          </h3>
          <p className="text-xs text-[var(--text-muted)] max-w-sm mx-auto">
            {activeTab === 'INCOMING' && 'When another technician transfers a workorder for micro-soldering or board assistance, it will appear here.'}
            {activeTab === 'OUTGOING' && 'You have not initiated any pending handoff requests to other specialists.'}
            {activeTab === 'HISTORY' && 'No historical transfer handoffs have been recorded on your bench yet.'}
          </p>
          {myRepairs.length > 0 && (
            <Button
              size="sm"
              variant="accent"
              onClick={() => setIsNewTransferOpen(true)}
              className="rounded-xl font-semibold text-xs h-9 px-4 mt-2"
            >
              Initiate New Transfer
            </Button>
          )}
        </div>
      ) : (
        <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {paginatedItems.map((transfer) => {
            const isPending = transfer.status === 'PENDING';
            const isIncoming = activeTab === 'INCOMING' || (activeTab === 'HISTORY' && transfer.targetTechnicianId === user?.id);

            return (
              <Card
                key={transfer.id}
                className={cn(
                  "mts-surface-card rounded-2xl border shadow-xs transition-all flex flex-col justify-between overflow-hidden",
                  isPending && isIncoming
                    ? "border-[var(--status-warning-border)]"
                    : ""
                )}
              >
                <CardHeader className="p-4 pb-3 border-b border-[var(--border-subtle)] space-y-0">
                  <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                    <span className="font-mono font-bold text-xs bg-[var(--surface-secondary)] text-[var(--text-primary)] border border-[var(--border-default)] px-2.5 py-1 rounded-lg shrink-0">
                      #{transfer.repairNumber}
                    </span>
                    <Badge className={cn(
                      "text-[10px] font-bold px-2.5 py-0.5 rounded-md border whitespace-nowrap inline-flex items-center shrink-0",
                      isPending ? "bg-[var(--status-warning-bg)] text-[var(--status-warning)] border-[var(--status-warning-border)]" :
                      transfer.status === 'ACCEPTED' ? "bg-[var(--status-success-bg)] text-[var(--status-success)] border-[var(--status-success-border)]" :
                      "bg-[var(--status-danger-bg)] text-[var(--status-danger)] border-[var(--status-danger-border)]"
                    )}>
                      {transfer.status}
                    </Badge>
                  </div>
                </CardHeader>

                <CardContent className="p-4 sm:p-5 space-y-3.5 flex-1 flex flex-col justify-between min-w-0">
                  <div className="space-y-2.5 min-w-0">
                    <Tooltip content={isIncoming ? (transfer.senderTechnicianName || 'Technician') : (transfer.targetTechnicianName || 'Specialist')} maxWidth="260px">
                      <div className="text-xs text-[var(--text-muted)] min-w-0 truncate">
                        {isIncoming ? (
                          <>
                            <span className="font-semibold text-[var(--text-muted)]">From Colleague:</span>{' '}
                            <strong className="text-[var(--text-primary)]">{transfer.senderTechnicianName || 'Technician'}</strong>
                          </>
                        ) : (
                          <>
                            <span className="font-semibold text-[var(--text-muted)]">Sent to:</span>{' '}
                            <strong className="text-[var(--text-primary)]">{transfer.targetTechnicianName || 'Specialist'}</strong>
                          </>
                        )}
                      </div>
                    </Tooltip>

                    <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border-subtle)] text-xs min-w-0">
                      <span className="font-bold text-[var(--text-muted)] uppercase text-[10px] block mb-0.5">Transfer Reason</span>
                      <p className="text-[var(--text-secondary)] break-words leading-relaxed">{transfer.reason}</p>
                    </div>

                    {transfer.responseNote && (
                      <div className="p-2.5 rounded-xl bg-[var(--accent-subtle)] border border-[var(--accent-border)] text-xs min-w-0">
                        <span className="font-bold text-[var(--accent-primary)] dark:text-[var(--accent-light)] uppercase text-[10px] block mb-0.5">Response Note</span>
                        <p className="text-[var(--text-secondary)] break-words leading-relaxed">{transfer.responseNote}</p>
                      </div>
                    )}

                    <div className="text-[11px] font-mono text-[var(--text-muted)]">
                      Requested: {transfer.createdAt ? format(new Date(transfer.createdAt), 'dd MMM yyyy, hh:mm a') : '—'}
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-2 pt-3 border-t border-[var(--border-subtle)]">
                    {isPending && isIncoming ? (
                      <>
                        <Button
                          size="sm"
                          disabled={actionProcessingId === transfer.id}
                          onClick={() => handleRespond(transfer.id, 'ACCEPT')}
                          className="flex-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs h-9 cursor-pointer"
                        >
                          {actionProcessingId === transfer.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5 mr-1" />}
                          Accept Job
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={actionProcessingId === transfer.id}
                          onClick={() => handleRespond(transfer.id, 'REJECT')}
                          className="flex-1 rounded-xl font-semibold text-xs h-9 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5 mr-1" />
                          Decline
                        </Button>
                      </>
                    ) : isPending && !isIncoming ? (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={actionProcessingId === transfer.id}
                        onClick={() => handleCancelOutgoing(transfer.id)}
                        className="w-full rounded-xl text-[var(--status-danger)] font-semibold text-xs h-9 cursor-pointer"
                      >
                        Cancel Request
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => navigate(`/dashboard/repairs/${transfer.repairId}`)}
                        className="w-full rounded-xl text-[var(--text-muted)] hover:text-[var(--text-primary)] text-xs font-semibold h-9 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5 mr-1.5" />
                        <span>View Workorder Details</span>
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>

        <Pagination
          currentPage={currentTabPage}
          totalItems={filteredItems.length}
          pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
          onPageChange={(nextPage) => setTabPages((prev) => ({ ...prev, [activeTab]: nextPage }))}
          itemLabel="transfer"
          itemsLabel="transfers"
          hideNavigationOnSinglePage
        />
        </div>
      )}

      {/* New Transfer Modal */}
      <Dialog open={isNewTransferOpen} onOpenChange={setIsNewTransferOpen}>
        <DialogContent className="mts-modal-surface max-w-md w-full rounded-2xl p-5 sm:p-6 shadow-2xl space-y-4">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-[var(--text-primary)] flex items-center gap-2">
              <ArrowRightLeft className="h-5 w-5 text-[var(--accent-primary)]" />
              <span>Initiate Repair Handoff</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--text-muted)]">
              Transfer one of your active repair tickets to a technician colleague.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {/* Repair Selection */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[var(--text-secondary)]">Select Active Repair</Label>
              <Select
                value={transferForm.repairId}
                onValueChange={(val) => setTransferForm(prev => ({ ...prev, repairId: val }))}
              >
                <SelectTrigger className="mts-input-surface h-11 rounded-xl text-xs font-semibold">
                  <SelectValue placeholder="Choose a repair from your bench" />
                </SelectTrigger>
                <SelectContent className="mts-modal-surface rounded-xl">
                  {myRepairs.map(r => (
                    <SelectItem key={r.id} value={r.id} className="text-xs font-semibold py-2">
                      #{r.repairNumber} — {formatDeviceName(r.deviceBrand, r.deviceModel).fullName} ({r.problemDescription?.substring(0, 30) || 'Active'})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Colleague Selection */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[var(--text-secondary)]">Target Specialist</Label>
              <Select
                value={transferForm.targetTechnicianId}
                onValueChange={(val) => setTransferForm(prev => ({ ...prev, targetTechnicianId: val }))}
              >
                <SelectTrigger className="mts-input-surface h-11 rounded-xl text-xs font-semibold">
                  <SelectValue placeholder="Select Recipient Colleague" />
                </SelectTrigger>
                <SelectContent className="mts-modal-surface rounded-xl">
                  {colleagueTechnicians.map(t => (
                    <SelectItem key={t.id} value={t.id} className="text-xs font-semibold py-2">
                      {t.name} ({t.role?.replace(/_/g, ' ')})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Reason */}
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-[var(--text-secondary)]">Transfer Reason</Label>
              <Textarea
                placeholder="Explain the handoff reason (e.g. requires BGA rework, micro-soldering, shift handover)..."
                value={transferForm.reason}
                onChange={e => setTransferForm(prev => ({ ...prev, reason: e.target.value }))}
                className="mts-input-surface rounded-xl text-xs min-h-[90px]"
              />
            </div>
          </div>

          <DialogFooter className="flex items-center gap-2 pt-3">
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsNewTransferOpen(false)}
              className="rounded-xl text-xs font-semibold h-10"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="accent"
              disabled={submittingTransfer || !transferForm.repairId || !transferForm.targetTechnicianId || !transferForm.reason.trim()}
              onClick={handleCreateTransfer}
              className="rounded-xl text-xs font-semibold h-10"
            >
              {submittingTransfer ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Dispatch Transfer'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
