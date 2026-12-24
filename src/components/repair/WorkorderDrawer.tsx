import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Phone,
  MessageCircle,
  ExternalLink,
  Printer,
  Receipt,
  Edit3,
  Send,
  UserCheck,
  Smartphone,
  Tablet,
  Laptop,
  Clock,
  CreditCard,
  Copy,
  Check,
  Loader2,
  FileText,
  Wrench,
  Package,
  X,
  Plus,
  Ban,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { api } from '@/services/api';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { formatNPR } from '@/lib/format';
import { formatDeviceName, getDeviceCategory } from '@/lib/device';
import { buildCustomerContactLinks } from '@/lib/nepalPhone';
import { formatNepalDateTime } from '@/lib/nepalDate';
import { isCancelledStatus, isRepairedOrReadyStatus } from '@/lib/repairStatus';
import { syncRepairToSupabase as syncRepairToRtdb } from '@/lib/supabase';
import { useRepairCache } from '@/store/repairCache';

const STATUS_BADGE_MAP: Record<string, { label: string; badge: string }> = {
  PENDING: {
    label: 'Pending',
    badge: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60',
  },
  RECEIVED: {
    label: 'Received',
    badge: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60',
  },
  IN_PROCESS: {
    label: 'In Progress',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60',
  },
  IN_PROGRESS: {
    label: 'In Progress',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60',
  },
  DIAGNOSING: {
    label: 'Diagnosing',
    badge: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60',
  },
  WAITING_FOR_PARTS: {
    label: 'Waiting Parts',
    badge: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800/60',
  },
  TESTING: {
    label: 'Testing',
    badge: 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/50 dark:text-cyan-300 dark:border-cyan-800/60',
  },
  REPAIRED: {
    label: 'Repaired',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60',
  },
  REPROBLEM_FIXED: {
    label: 'Re-Problem Fixed',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60',
  },
  WARRANTY_FIXED: {
    label: 'Warranty Fixed',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60',
  },
  READY_FOR_PICKUP: {
    label: 'Ready Pickup',
    badge: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800/60',
  },
  DELIVERED: {
    label: 'Delivered',
    badge: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  COMPLETED: {
    label: 'Delivered',
    badge: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  RE_PROBLEM: {
    label: 'Re-Problem',
    badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60',
  },
  REPROBLEM: {
    label: 'Re-Problem',
    badge: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60',
  },
  CANCELLED: {
    label: 'Cancelled',
    badge: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/60',
  },
  CANNOT_REPAIR: {
    label: 'Cannot Repair',
    badge: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-800/60',
  },
};

const QUICK_STATUS_OPTIONS = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'RECEIVED', label: 'Received' },
  { value: 'IN_PROCESS', label: 'In Progress' },
  { value: 'WAITING_FOR_PARTS', label: 'Waiting for Parts' },
  { value: 'TESTING', label: 'Testing' },
  { value: 'REPAIRED', label: 'Repaired / Ready' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'RE_PROBLEM', label: 'Re-Problem' },
  { value: 'CANNOT_REPAIR', label: 'Cannot Repair' },
  { value: 'CANCELLED', label: 'Cancelled' },
];

export interface WorkorderDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  repair: any | null;
  technicians: any[];
  userRole: string;
  onRepairUpdated: (updated: any) => void;
  onOpenEditModal: (repair: any) => void;
  onOpenServiceSlip: (repair: any) => void;
  onOpenSmsModal: (repair: any) => void;
  onOpenCancelModal: (repair: any) => void;
}

function generatePaymentIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `pay-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function inferPaymentMethodFromNote(note: string): string {
  if (/esewa/i.test(note)) return 'ESEWA';
  if (/khalti/i.test(note)) return 'KHALTI';
  if (/fonepay|bank/i.test(note)) return 'BANK_TRANSFER';
  if (/card/i.test(note)) return 'CARD';
  return 'CASH';
}

export function WorkorderDrawer({
  open,
  onOpenChange,
  repair: initialRepair,
  technicians,
  userRole,
  onRepairUpdated,
  onOpenEditModal,
  onOpenServiceSlip,
  onOpenSmsModal,
  onOpenCancelModal,
}: WorkorderDrawerProps) {
  const [repair, setRepair] = useState<any>(initialRepair);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [assigningTech, setAssigningTech] = useState(false);
  const [noteText, setNoteText] = useState('');
  const [submittingNote, setSubmittingNote] = useState(false);
  const [showPaymentForm, setShowPaymentForm] = useState(false);
  const [paymentAmount, setPaymentAmount] = useState('');
  const [paymentNote, setPaymentNote] = useState('');
  const [submittingPayment, setSubmittingPayment] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showThermalPreview, setShowThermalPreview] = useState(false);
  const submitInFlightRef = useRef(false);
  const idempotencyKeyRef = useRef<{ signature: string; key: string } | null>(null);

  const normalizedRole = String(userRole || '').toUpperCase().trim();
  const isRestrictedBasicTech = ['TECHNICIAN', 'TECHNICAL_ASSISTANT'].includes(normalizedRole);
  const canManageAssignment = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST', 'HEAD_TECHNICIAN', 'LEAD_TECHNICIAN'].includes(normalizedRole);
  const canManagePayments = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'].includes(normalizedRole);
  const canSendSms = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'].includes(normalizedRole);
  const canEditJob = ['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST'].includes(normalizedRole);

  useEffect(() => {
    setRepair(initialRepair);
    setShowPaymentForm(false);
    setShowThermalPreview(false);
    setNoteText('');
    idempotencyKeyRef.current = null;
    submitInFlightRef.current = false;
  }, [initialRepair?.id, open]);

  useEffect(() => {
    if (!open || !initialRepair?.id) return;
    let active = true;
    const loadFullRecord = async () => {
      setLoadingDetail(true);
      try {
        const fullData = await api.get(`/repairs/${initialRepair.id}`);
        if (active && fullData && fullData.id) {
          setRepair(fullData);
        }
      } catch {
        // Keep initialRepair summary if network hiccups
      } finally {
        if (active) setLoadingDetail(false);
      }
    };
    loadFullRecord();
    return () => {
      active = false;
    };
  }, [open, initialRepair?.id]);

  // Trigger clean 80mm thermal print mode via body class + @media print
  const triggerThermalPrint = () => {
    setShowThermalPreview(true);
    setTimeout(() => {
      if (typeof document !== 'undefined') {
        document.body.classList.add('mts-thermal-print-mode');
        const cleanup = () => {
          document.body.classList.remove('mts-thermal-print-mode');
          window.removeEventListener('afterprint', cleanup);
        };
        window.addEventListener('afterprint', cleanup);
        window.print();
        setTimeout(cleanup, 1200);
      }
    }, 120);
  };

  const deviceInfo = useMemo(
    () => formatDeviceName(repair?.deviceBrand, repair?.deviceModel),
    [repair?.deviceBrand, repair?.deviceModel]
  );

  const deviceCategory = useMemo(
    () => getDeviceCategory(repair?.deviceBrand, repair?.deviceModel),
    [repair?.deviceBrand, repair?.deviceModel]
  );

  const currentStatus = String(repair?.status || 'PENDING').toUpperCase().trim();
  const statusMeta = STATUS_BADGE_MAP[currentStatus] || {
    label: currentStatus.replace(/_/g, ' '),
    badge: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  };

  const contact = useMemo(
    () =>
      buildCustomerContactLinks({
        phone: repair?.customerPhone,
        customerName: repair?.customerName,
        deviceName: deviceInfo.fullName,
        repairNumber: repair?.repairNumber,
        status: statusMeta.label,
      }),
    [repair?.customerPhone, repair?.customerName, deviceInfo.fullName, repair?.repairNumber, statusMeta.label]
  );

  if (!repair) return null;

  const estCost = Number(repair.estimatedCost ?? repair.totalCost ?? 0) || 0;
  const advPaid = Number(repair.advancePaid ?? 0) || 0;
  const totPaid = Number(repair.totalPaid ?? advPaid ?? 0) || 0;
  const balanceDue = Math.max(0, estCost - totPaid);
  const paymentStatus = String(
    repair.paymentStatus || (estCost > 0 && totPaid >= estCost ? 'PAID' : totPaid > 0 ? 'PARTIAL' : 'UNPAID')
  ).toUpperCase();

  const availableStatuses = isRestrictedBasicTech
    ? QUICK_STATUS_OPTIONS.filter((o) =>
        ['IN_PROCESS', 'WAITING_FOR_PARTS', 'TESTING', 'REPAIRED', 'CANNOT_REPAIR'].includes(o.value)
      )
    : QUICK_STATUS_OPTIONS;

  const handleCopy = (val: string, label: string) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKey(label);
    toast.success(`${label} copied`);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleStatusChange = async (nextStatus: string) => {
    if (!nextStatus || nextStatus === currentStatus || updatingStatus) return;
    if (nextStatus === 'CANCELLED' && !isRestrictedBasicTech) {
      onOpenCancelModal(repair);
      return;
    }

    setUpdatingStatus(true);
    try {
      const updated = isRestrictedBasicTech
        ? await api.patch(`/repairs/${repair.id}/technician-update`, { status: nextStatus })
        : await api.patch(`/repairs/${repair.id}`, { status: nextStatus });

      const nextRecord = updated?.repair || updated;
      await syncRepairToRtdb(nextRecord).catch(() => {});
      setRepair(nextRecord);
      useRepairCache.getState().updateRepair(repair.id, nextRecord);
      onRepairUpdated(nextRecord);
      toast.success(`Status updated to ${nextStatus.replace(/_/g, ' ')}`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update status');
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleTechnicianChange = async (techId: string) => {
    if (!techId || assigningTech) return;
    setAssigningTech(true);
    try {
      const updated = await api.post(`/repairs/${repair.id}/assign`, { technicianId: techId });
      const nextRecord = updated?.repair || updated;
      await syncRepairToRtdb(nextRecord).catch(() => {});
      setRepair(nextRecord);
      useRepairCache.getState().updateRepair(repair.id, nextRecord);
      onRepairUpdated(nextRecord);
      toast.success('Technician updated');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to assign technician');
    } finally {
      setAssigningTech(false);
    }
  };

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repair?.id || submitInFlightRef.current) return;
    const amountNum = parseFloat(paymentAmount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) {
      toast.error('Please enter a valid payment amount greater than 0');
      return;
    }

    const trimmedNote = paymentNote.trim();
    const method = inferPaymentMethodFromNote(trimmedNote);
    const reference = trimmedNote ? trimmedNote.slice(0, 120) : null;
    const notes = trimmedNote ? trimmedNote.slice(0, 500) : null;
    const type = balanceDue > 0 && amountNum >= balanceDue ? 'SETTLEMENT' : 'PARTIAL';
    const signature = JSON.stringify({
      repairId: repair.id,
      amount: amountNum,
      method,
      reference,
      notes,
      type,
    });
    if (!idempotencyKeyRef.current || idempotencyKeyRef.current.signature !== signature) {
      idempotencyKeyRef.current = {
        signature,
        key: generatePaymentIdempotencyKey(),
      };
    }

    submitInFlightRef.current = true;
    setSubmittingPayment(true);
    try {
      const res: any = await api.post(`/repairs/${repair.id}/payments`, {
        amount: amountNum,
        method,
        reference,
        notes,
        type,
        idempotencyKey: idempotencyKeyRef.current.key,
      });

      const nextRecord = res?.repair || (await api.get(`/repairs/${repair.id}`));
      idempotencyKeyRef.current = null;
      if (nextRecord?.id) {
        await syncRepairToRtdb(nextRecord).catch(() => {});
        setRepair(nextRecord);
        useRepairCache.getState().updateRepair(repair.id, nextRecord);
        onRepairUpdated(nextRecord);
      }
      setPaymentAmount('');
      setPaymentNote('');
      setShowPaymentForm(false);
      toast.success(`Recorded ${formatNPR(amountNum)} payment`);
    } catch (err: any) {
      toast.error(err?.response?.data?.error || err?.message || 'Failed to record payment');
    } finally {
      submitInFlightRef.current = false;
      setSubmittingPayment(false);
    }
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteText.trim() || submittingNote) return;
    setSubmittingNote(true);
    try {
      await api.post(`/repairs/${repair.id}/notes`, {
        note: noteText.trim(),
        isInternal: true,
      });
      setNoteText('');
      const fullData = await api.get(`/repairs/${repair.id}`);
      if (fullData?.id) {
        setRepair(fullData);
        onRepairUpdated(fullData);
      }
      toast.success('Workorder note added');
    } catch (err: any) {
      toast.error(err?.message || 'Unable to add note');
    } finally {
      setSubmittingNote(false);
    }
  };

  const notesList = Array.isArray(repair.notes) ? repair.notes : [];
  const logsList = Array.isArray(repair.logs) ? repair.logs : [];
  const partsList = Array.isArray(repair.sparePartsUsed) ? repair.sparePartsUsed : [];
  const repairNumLabel = String(repair.repairNumber || '').startsWith('#')
    ? repair.repairNumber
    : `#${repair.repairNumber || 'N/A'}`;

  const DeviceCatIcon =
    deviceCategory === 'TABLET' ? Tablet : deviceCategory === 'LAPTOP' ? Laptop : Smartphone;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          className={cn(
            'mts-modal-surface p-0 gap-0 overflow-hidden border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100',
            'w-[calc(100vw-16px)] max-w-[96vw] max-h-[92dvh] rounded-2xl flex flex-col',
            'sm:fixed sm:right-0 sm:left-auto sm:top-0 sm:bottom-0 sm:translate-x-0 sm:translate-y-0 sm:w-[92vw] sm:max-w-[680px] lg:max-w-[740px] sm:h-dvh sm:max-h-dvh sm:rounded-none sm:rounded-l-2xl sm:border-y-0 sm:border-r-0 sm:shadow-2xl'
          )}
        >
          {/* Sticky Header */}
          <DialogHeader className="mts-surface-secondary px-4 sm:px-6 py-4 border-b border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/80 shrink-0 text-left">
            <div className="flex flex-wrap items-start justify-between gap-3 pr-7">
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <DialogTitle className="text-lg sm:text-xl font-bold font-mono tracking-tight text-indigo-600 dark:text-indigo-400">
                    {repairNumLabel}
                  </DialogTitle>
                  <Badge variant="outline" className={cn('text-[11px] font-semibold border', statusMeta.badge)}>
                    {statusMeta.label}
                  </Badge>
                  {repair.priority && repair.priority !== 'NORMAL' && (
                    <Badge
                      variant="outline"
                      className="text-[10px] font-bold uppercase tracking-wide bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60"
                    >
                      {repair.priority}
                    </Badge>
                  )}
                  {(repair.isCourierIn || repair.isCourierOut || repair.receivingMethod === 'COURIER') && (
                    <Badge
                      variant="outline"
                      className="text-[10px] font-semibold bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/60"
                    >
                      Courier
                    </Badge>
                  )}
                </div>
                <DialogDescription className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    Registered {formatNepalDateTime(repair.createdAt)} NPT
                  </span>
                  {loadingDetail && (
                    <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                      <Loader2 className="w-3 h-3 animate-spin" />
                      Syncing full history...
                    </span>
                  )}
                </DialogDescription>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Link
                  to={`/dashboard/repairs/${repair.id}`}
                  onClick={() => onOpenChange(false)}
                  className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
                >
                  Full Page <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          </DialogHeader>

          {/* Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
            {/* Quick Controls: Status & Technician */}
            <div className="mts-surface-secondary grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span>Workorder Status</span>
                  {updatingStatus && <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />}
                </label>
                <Select value={currentStatus} onValueChange={handleStatusChange} disabled={updatingStatus}>
                  <SelectTrigger className="mts-input-surface h-9 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs font-semibold">
                    <SelectValue placeholder="Select status" />
                  </SelectTrigger>
                  <SelectContent className="dark:bg-slate-900 dark:border-slate-800">
                    {availableStatuses.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value} className="text-xs font-medium">
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center justify-between">
                  <span>Assigned Technician</span>
                  {assigningTech && <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-500" />}
                </label>
                {canManageAssignment ? (
                  <Select
                    value={repair.technicianId || 'UNASSIGNED'}
                    onValueChange={(val) => {
                      if (val && val !== 'UNASSIGNED') handleTechnicianChange(val);
                    }}
                    disabled={assigningTech}
                  >
                    <SelectTrigger className="h-9 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs font-semibold">
                      <SelectValue placeholder="Select technician" />
                    </SelectTrigger>
                    <SelectContent className="dark:bg-slate-900 dark:border-slate-800 max-h-60">
                      {!repair.technicianId && (
                        <SelectItem value="UNASSIGNED" disabled className="text-xs text-slate-400">
                          Unassigned
                        </SelectItem>
                      )}
                      {technicians.map((tech) => (
                        <SelectItem key={tech.id} value={tech.id} className="text-xs font-medium">
                          {tech.name} {tech.specialization ? `(${tech.specialization})` : ''}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <div className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 flex items-center gap-2 text-xs font-semibold">
                    <UserCheck className="w-3.5 h-3.5 text-slate-400" />
                    <span className="truncate">{repair.technician?.name || 'Unassigned'}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Customer Contact Card */}
            <div className="mts-surface-card p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                    Customer Details
                  </p>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-0.5 break-words">
                    {repair.customerName || 'Walk-in Customer'}
                  </h3>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-slate-600 dark:text-slate-400">
                    <span className="font-mono font-medium">{contact.displayPhone}</span>
                    {repair.customerEmail && <span className="truncate">{repair.customerEmail}</span>}
                    {repair.customerAddress && <span className="truncate">{repair.customerAddress}</span>}
                  </div>
                </div>

                {/* Direct Call & WhatsApp buttons */}
                <div className="flex items-center gap-2 shrink-0">
                  {contact.isCallable && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <a
                            href={contact.telHref}
                            aria-label="Call Customer"
                            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/60 dark:hover:bg-emerald-900/70 dark:text-emerald-300 dark:border-emerald-800/60 text-xs font-semibold transition-colors"
                          >
                            <Phone className="w-4 h-4" />
                            Call
                          </a>
                        }
                      />
                      <TooltipContent>Call Customer ({contact.displayPhone})</TooltipContent>
                    </Tooltip>
                  )}

                  {contact.hasWhatsApp && (
                    <Tooltip>
                      <TooltipTrigger
                        render={
                          <a
                            href={contact.whatsappHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label="Message on WhatsApp"
                            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg bg-[var(--ok-soft)] hover:opacity-90 text-[var(--ok)] border border-[var(--line)] text-xs font-semibold transition-colors"
                          >
                            <MessageCircle className="w-4 h-4" />
                            WhatsApp
                          </a>
                        }
                      />
                      <TooltipContent>Message on WhatsApp</TooltipContent>
                    </Tooltip>
                  )}

                  {canSendSms && isRepairedOrReadyStatus(currentStatus) && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => onOpenSmsModal(repair)}
                      className="h-9 px-3 rounded-lg text-xs font-semibold border-indigo-200 text-indigo-700 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60"
                    >
                      <Send className="w-3.5 h-3.5 mr-1.5" />
                      SMS Ready Alert
                    </Button>
                  )}
                </div>
              </div>
            </div>

            {/* Device Specifications & Diagnostics */}
            <div className="mts-surface-card p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0">
                    <DeviceCatIcon className="w-4 h-4 text-slate-600 dark:text-slate-300" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      Device & Diagnostics
                    </p>
                    <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 break-words">
                      {deviceInfo.fullName}
                    </h4>
                  </div>
                </div>
                {repair.imeiNumber && (
                  <button
                    type="button"
                    onClick={() => handleCopy(String(repair.imeiNumber), 'IMEI / SN')}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-[11px] font-mono text-slate-700 dark:text-slate-300 transition-colors"
                  >
                    <span>IMEI: {repair.imeiNumber}</span>
                    {copiedKey === 'IMEI / SN' ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs pt-1">
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] font-semibold uppercase text-slate-400 block">Color</span>
                  <span className="font-medium text-slate-800 dark:text-slate-200">{repair.deviceColor || 'Standard'}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800">
                  <span className="text-[10px] font-semibold uppercase text-slate-400 block">Condition</span>
                  <span className="font-medium text-slate-800 dark:text-slate-200">{repair.deviceCondition || 'Normal'}</span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 col-span-2 sm:col-span-1">
                  <span className="text-[10px] font-semibold uppercase text-slate-400 block">Accessories</span>
                  <span className="font-medium text-slate-800 dark:text-slate-200">{repair.accessoriesReceived || 'None'}</span>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200/70 dark:border-slate-800 space-y-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block">
                  Reported Problem Description
                </span>
                <p className="text-sm text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                  {repair.problemDescription || 'No problem description recorded.'}
                </p>
                {repair.remarks && (
                  <p className="text-xs text-slate-500 dark:text-slate-400 pt-1 border-t border-slate-200/70 dark:border-slate-800 whitespace-pre-wrap">
                    <strong className="text-slate-600 dark:text-slate-300">Remarks:</strong> {repair.remarks}
                  </p>
                )}
              </div>

              {partsList.length > 0 && (
                <div className="pt-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5 mb-1.5">
                    <Package className="w-3.5 h-3.5" /> Spare Parts Used
                  </span>
                  <div className="space-y-1">
                    {partsList.map((part: any, i: number) => (
                      <div
                        key={part.id || i}
                        className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-md bg-slate-50 dark:bg-slate-800/60"
                      >
                        <span className="font-medium">
                          {part.partName || part.name || 'Part'} × {part.quantity || 1}
                        </span>
                        {!isRestrictedBasicTech && (
                          <span className="font-mono text-slate-600 dark:text-slate-300">
                            {formatNPR((part.unitPrice || part.price || 0) * (part.quantity || 1))}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Financial Breakdown (Hidden for restricted technician-only roles) */}
            {!isRestrictedBasicTech && (
              <div className="mts-surface-card p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CreditCard className="w-4 h-4 text-slate-500 dark:text-slate-400" />
                    <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                      NPR Cost & Payment Summary
                    </span>
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[10px] font-bold',
                        paymentStatus === 'PAID'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60'
                          : paymentStatus === 'PARTIAL'
                            ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60'
                            : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                      )}
                    >
                      {paymentStatus}
                    </Badge>
                  </div>

                  {canManagePayments && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setPaymentAmount(balanceDue > 0 ? String(balanceDue) : '');
                        setShowPaymentForm((prev) => !prev);
                      }}
                      className="h-8 px-2.5 text-xs font-semibold rounded-lg border-slate-200 dark:border-slate-700"
                    >
                      <Plus className="w-3.5 h-3.5 mr-1" />
                      {showPaymentForm ? 'Cancel' : 'Record Payment'}
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800">
                    <span className="text-[10px] font-semibold uppercase text-slate-400 block">Estimated</span>
                    <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {formatNPR(estCost)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-100 dark:border-emerald-900/40">
                    <span className="text-[10px] font-semibold uppercase text-emerald-600 dark:text-emerald-400 block">
                      Total Paid
                    </span>
                    <span className="text-sm font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-300">
                      {formatNPR(totPaid)}
                    </span>
                  </div>
                  <div className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-100 dark:border-amber-900/40">
                    <span className="text-[10px] font-semibold uppercase text-amber-600 dark:text-amber-400 block">
                      Balance Due
                    </span>
                    <span className="text-sm font-bold font-mono tabular-nums text-amber-700 dark:text-amber-300">
                      {formatNPR(balanceDue)}
                    </span>
                  </div>
                </div>

                {showPaymentForm && canManagePayments && (
                  <form
                    onSubmit={handleRecordPayment}
                    className="p-3 rounded-lg bg-slate-50 dark:bg-slate-950/70 border border-slate-200 dark:border-slate-700 space-y-2.5"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                          Amount Received (Rs)
                        </label>
                        <Input
                          type="number"
                          min="1"
                          step="any"
                          value={paymentAmount}
                          onChange={(e) => setPaymentAmount(e.target.value)}
                          placeholder="e.g. 2500"
                          className="h-9 bg-white dark:bg-slate-900 text-xs"
                          required
                        />
                      </div>
                      <div>
                        <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 block mb-1">
                          Payment Reference / Note
                        </label>
                        <Input
                          type="text"
                          value={paymentNote}
                          onChange={(e) => setPaymentNote(e.target.value)}
                          placeholder="Cash / eSewa / Khalti / Fonepay"
                          className="h-9 bg-white dark:bg-slate-900 text-xs"
                        />
                      </div>
                    </div>
                    <div className="flex justify-end gap-2">
                      <Button
                        type="submit"
                        size="sm"
                        disabled={submittingPayment}
                        className="h-8 px-3 rounded-lg text-xs font-semibold bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-100 dark:hover:bg-slate-200 dark:text-slate-900"
                      >
                        {submittingPayment ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" /> : <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />}
                        Save Payment
                      </Button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Notes & Timeline History */}
            <div className="mts-surface-card p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 space-y-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <Wrench className="w-3.5 h-3.5" /> Notes & Audit Timeline
              </span>

              <form onSubmit={handleAddNote} className="flex gap-2">
                <Textarea
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Add an internal technician or front-desk note..."
                  rows={2}
                  className="mts-input-surface text-xs min-h-[56px] bg-slate-50 dark:bg-slate-950/60 border-slate-200 dark:border-slate-700"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={submittingNote || !noteText.trim()}
                  className="mts-btn-primary h-auto px-3 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 text-white shrink-0"
                >
                  {submittingNote ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Add Note'}
                </Button>
              </form>

              {(notesList.length > 0 || logsList.length > 0) ? (
                <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                  {notesList.map((n: any, idx: number) => (
                    <div
                      key={n.id || `note-${idx}`}
                      className="p-2.5 rounded-lg bg-indigo-50/60 dark:bg-indigo-950/30 border border-indigo-100 dark:border-indigo-900/40 text-xs"
                    >
                      <div className="flex items-center justify-between text-[11px] text-indigo-700 dark:text-indigo-300 font-semibold mb-0.5">
                        <span>{n.user?.name || n.authorName || 'Staff Note'}</span>
                        <span className="font-normal text-slate-500 dark:text-slate-400">
                          {formatNepalDateTime(n.createdAt)}
                        </span>
                      </div>
                      <p className="text-slate-700 dark:text-slate-200 whitespace-pre-wrap">{n.note || n.content}</p>
                    </div>
                  ))}
                  {logsList.map((log: any, idx: number) => (
                    <div
                      key={log.id || `log-${idx}`}
                      className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-100 dark:border-slate-800 text-xs flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                          {String(log.newStatus || log.action || 'Update').replace(/_/g, ' ')}
                        </span>
                        {log.notes && (
                          <span className="text-[11px] text-slate-500 dark:text-slate-400 block mt-0.5 break-words">
                            {log.notes}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {formatNepalDateTime(log.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-400 dark:text-slate-500 italic">
                  No notes or status logs recorded yet.
                </p>
              )}
            </div>
          </div>

          {/* Sticky Footer Actions */}
          <div className="mts-surface-secondary px-4 sm:px-6 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/80 flex flex-wrap items-center justify-between gap-2 shrink-0">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenServiceSlip(repair)}
                className="mts-btn-secondary h-9 px-3 rounded-lg text-xs font-semibold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <FileText className="w-3.5 h-3.5 mr-1.5 text-indigo-600 dark:text-indigo-400" />
                A4 Service Slip
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowThermalPreview(true)}
                className="mts-btn-secondary h-9 px-3 rounded-lg text-xs font-semibold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
              >
                <Receipt className="w-3.5 h-3.5 mr-1.5 text-emerald-600 dark:text-emerald-400" />
                80mm Receipt
              </Button>
              {canEditJob && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    onOpenEditModal(repair);
                  }}
                  className="mts-btn-secondary h-9 px-3 rounded-lg text-xs font-semibold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900"
                >
                  <Edit3 className="w-3.5 h-3.5 mr-1.5" />
                  Edit Info
                </Button>
              )}
            </div>

            {canEditJob && !isCancelledStatus(currentStatus) && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => onOpenCancelModal(repair)}
                className="h-9 px-3 rounded-lg text-xs font-semibold text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50"
              >
                <Ban className="w-3.5 h-3.5 mr-1.5" />
                Cancel Job
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Dedicated 80mm Thermal Receipt Preview & Direct Print Modal (No window.open) */}
      <Dialog open={showThermalPreview} onOpenChange={setShowThermalPreview}>
        <DialogContent className="mts-modal-surface sm:max-w-[400px] p-4 bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-2">
              <Receipt className="w-4 h-4 text-emerald-600" />
              80mm Thermal Receipt Preview
            </DialogTitle>
            <DialogDescription className="text-xs">
              Formatted for standard 80mm POS thermal printers.
            </DialogDescription>
          </DialogHeader>

          <div className="flex justify-center py-2 bg-slate-100 dark:bg-slate-950 rounded-xl overflow-y-auto max-h-[65dvh]">
            <div
              id="mts-thermal-receipt-sheet"
              className="mts-thermal-receipt-sheet w-[80mm] max-w-full bg-white text-slate-950 p-3 font-mono text-[11px] leading-snug shadow-sm border border-slate-200"
            >
              <div className="text-center border-b border-dashed border-slate-400 pb-2 mb-2">
                <div className="text-sm font-black tracking-wide">MTS LAB</div>
                <div className="text-[10px]">Smartphone Restoration Center</div>
                <div className="text-[10px]">Kathmandu, Nepal</div>
              </div>

              <div className="space-y-1 border-b border-dashed border-slate-400 pb-2 mb-2">
                <div className="flex justify-between gap-2">
                  <span className="font-bold">JOB #:</span>
                  <span className="font-bold">{repairNumLabel}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>DATE:</span>
                  <span>{formatNepalDateTime(repair.createdAt)}</span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>STATUS:</span>
                  <span className="font-bold">{statusMeta.label.toUpperCase()}</span>
                </div>
              </div>

              <div className="space-y-1 border-b border-dashed border-slate-400 pb-2 mb-2">
                <div>
                  <span className="font-bold">CUSTOMER: </span>
                  {repair.customerName || 'Walk-in'}
                </div>
                <div>
                  <span className="font-bold">PHONE: </span>
                  {contact.displayPhone}
                </div>
                <div>
                  <span className="font-bold">DEVICE: </span>
                  {deviceInfo.fullName}
                </div>
                {repair.imeiNumber && (
                  <div>
                    <span className="font-bold">IMEI/SN: </span>
                    {repair.imeiNumber}
                  </div>
                )}
                <div>
                  <span className="font-bold">ISSUE: </span>
                  {repair.problemDescription || 'Diagnostic'}
                </div>
              </div>

              {!isRestrictedBasicTech && (
                <div className="space-y-1 border-b border-dashed border-slate-400 pb-2 mb-2">
                  <div className="flex justify-between">
                    <span>ESTIMATED:</span>
                    <span>{formatNPR(estCost)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>PAID:</span>
                    <span>{formatNPR(totPaid)}</span>
                  </div>
                  <div className="flex justify-between font-bold text-xs">
                    <span>BALANCE DUE:</span>
                    <span>{formatNPR(balanceDue)}</span>
                  </div>
                </div>
              )}

              <div className="text-center text-[10px] space-y-1 pt-1">
                <div className="font-semibold">Thank you for trusting MTS LAB!</div>
                <div className="text-[9px] text-slate-600">
                  Please retain this slip for device pickup and service warranty verification.
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={() => setShowThermalPreview(false)}>
              Close
            </Button>
            <Button size="sm" onClick={triggerThermalPrint} className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900">
              <Printer className="w-4 h-4 mr-1.5" />
              Print Thermal Slip
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

export default WorkorderDrawer;
