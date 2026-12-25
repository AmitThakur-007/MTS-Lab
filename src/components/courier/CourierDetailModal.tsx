import React from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  BatteryCharging,
  Check,
  Copy,
  Edit3,
  ExternalLink,
  FileText,
  History,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  Printer,
  RotateCcw,
  RotateCw,
  Smartphone,
  Trash2,
  Truck,
  User,
} from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import { SkeletonRegion } from '@/components/common/SkeletonShapes';
import { ErrorState } from '@/components/common/ErrorState';
import type { LoadErrorState } from '@/lib/loadError';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { Tooltip } from '@/components/ui/tooltip';
import {
  CourierTabFilter,
  NCM_TRACKING_URL,
  formatMilestoneLabel,
  getShipmentViewFields,
  getStatusToneClasses,
  isNepalCanMove,
} from '@/lib/courierHelpers';
import { formatDeviceName } from '@/lib/device';

interface CourierDetailModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shipment: any | null;
  detailLoading: boolean;
  detailError?: LoadErrorState | null;
  onRetryDetail?: () => void;
  activeTab: CourierTabFilter;
  copiedId: string | null;
  canArchive: boolean;
  onCopy: (text: string, id: string) => void;
  onCall: (phone: string) => void;
  onWhatsApp: (shipment: any, type: 'DISPATCH' | 'RECEIVED' | 'DELIVERED') => void;
  onOpenEdit: (shipment: any) => void;
  onOpenStatus: (shipment: any) => void;
  onOpenPrint: (shipment: any) => void;
  onOpenArchive: (shipment: any) => void;
  onRestore: (shipment: any) => void;
  onNavigateRepair: (repairId: string) => void;
}

function safeFormatDate(val?: string | null, pattern = 'dd MMM yyyy, HH:mm'): string {
  if (!val) return '—';
  const d = new Date(val);
  if (isNaN(d.getTime())) return '—';
  return format(d, pattern);
}

export const CourierDetailModal: React.FC<CourierDetailModalProps> = ({
  open,
  onOpenChange,
  shipment,
  detailLoading,
  detailError = null,
  onRetryDetail,
  activeTab,
  copiedId,
  canArchive,
  onCopy,
  onCall,
  onWhatsApp,
  onOpenEdit,
  onOpenStatus,
  onOpenPrint,
  onOpenArchive,
  onRestore,
  onNavigateRepair,
}) => {
  if (!shipment) return null;

  const view = getShipmentViewFields(shipment, activeTab);
  const isArchived = Boolean(shipment.courierArchived) || view.status === 'ARCHIVED';
  const primaryPartner = shipment.returnCourierCompany || shipment.courierCompany || '';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="mts-modal-surface w-[calc(100vw-1.5rem)] sm:w-full sm:max-w-3xl max-h-[90dvh] overflow-y-auto rounded-2xl p-4 sm:p-6 bg-[var(--surface)] border border-[var(--line)] space-y-4">
        <DialogHeader className="space-y-1.5 pb-3 border-b border-[var(--line)]">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[var(--brand-fill)] border border-[var(--line-strong)] text-[var(--on-brand)] flex items-center justify-center shrink-0">
                <Truck className="w-4 h-4 text-cyan-400" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base sm:text-lg font-black text-[var(--ink)] tracking-tight font-mono">
                  Shipment #{shipment.repairNumber}
                </DialogTitle>
                <DialogDescription className="text-xs text-[var(--ink-2)]">
                  Consignment logistics, device profile, financials, and audit timeline.
                </DialogDescription>
              </div>
            </div>
            <Badge
              variant="outline"
              className={cn(
                'text-[11px] font-bold px-2.5 py-0.5 rounded-md border shrink-0',
                getStatusToneClasses(view.status)
              )}
            >
              {formatMilestoneLabel(view.status)}
            </Badge>
          </div>
        </DialogHeader>

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-[var(--line)]">
          {view.contactPhone && (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onCall(view.contactPhone)}
                className="mts-btn-secondary rounded-xl h-8.5 text-xs font-bold border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--raised)] gap-1.5 cursor-pointer"
              >
                <Phone className="w-3.5 h-3.5 text-[var(--ok)]" />
                <span>Call</span>
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => onWhatsApp(shipment, view.isOutbound ? 'DISPATCH' : 'RECEIVED')}
                className="rounded-xl h-8.5 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 cursor-pointer"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>WhatsApp</span>
              </Button>
            </>
          )}

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onOpenEdit(shipment)}
            className="mts-btn-secondary rounded-xl h-8.5 text-xs font-bold border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--raised)] gap-1.5 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5 text-[var(--info)]" />
            <span>Edit Shipment</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onOpenStatus(shipment)}
            className="rounded-xl h-8.5 text-xs font-bold border-[var(--brand)]/30 bg-[var(--brand-soft)] text-[var(--brand)] hover:bg-[var(--brand-soft)] gap-1.5 cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Update Status</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onOpenPrint(shipment)}
            className="mts-btn-secondary rounded-xl h-8.5 text-xs font-bold border-[var(--line)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--raised)] gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Waybill</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onNavigateRepair(shipment.id)}
            className="rounded-xl h-8.5 text-xs font-bold text-[var(--info)] hover:bg-[var(--info-soft)] gap-1.5 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Core Repair</span>
          </Button>

          {canArchive && (
            isArchived ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onRestore(shipment)}
                className="rounded-xl h-8.5 text-xs font-bold border-[var(--ok)]/30 text-[var(--ok)] hover:bg-[var(--ok-soft)] gap-1.5 cursor-pointer ml-auto"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore</span>
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onOpenArchive(shipment)}
                className="rounded-xl h-8.5 text-xs font-bold text-[var(--bad)] hover:bg-[var(--bad-soft)] gap-1.5 cursor-pointer ml-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Archive</span>
              </Button>
            )
          )}
        </div>

        {/* Section 1: Shipment Info (Inbound & Outbound Legs) */}
        <section className="space-y-2.5">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-[var(--info)]" />
            <span>1. Shipment & Waybill Information</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {shipment.isCourierIn && (
              <div className="p-3.5 rounded-xl bg-[var(--warn-soft)] border border-[var(--warn)]/30 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-[var(--warn)] uppercase text-[10px] tracking-wider flex items-center gap-1">
                    <ArrowDownLeft className="w-3.5 h-3.5" /> Inbound Leg
                  </span>
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-[10px] font-bold px-2 py-0 rounded-md',
                      getStatusToneClasses(shipment.courierInStatus || 'RECEIVED_AT_LAB')
                    )}
                  >
                    {formatMilestoneLabel(shipment.courierInStatus || 'RECEIVED_AT_LAB')}
                  </Badge>
                </div>
                <div className="space-y-1 text-[var(--ink-2)]">
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--ink-2)]">Partner</span>
                    <strong className="text-[var(--ink)] text-right break-words">
                      {shipment.courierCompany || 'N/A'}
                    </strong>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-[var(--ink-2)]">AWB / Track ID</span>
                    <div className="flex items-center gap-1 font-mono font-bold text-[var(--brand)]">
                      <span className="break-all">{shipment.courierTrackingNumber || 'N/A'}</span>
                      {shipment.courierTrackingNumber && (
                        <Tooltip content="Copy inbound AWB" side="top">
                          <button
                            type="button"
                            onClick={() => onCopy(shipment.courierTrackingNumber, `in-${shipment.id}`)}
                            aria-label="Copy inbound AWB"
                            className="text-[var(--ink-3)] hover:text-[var(--ink-2)] cursor-pointer p-0.5"
                          >
                            {copiedId === `in-${shipment.id}` ? (
                              <Check className="w-3 h-3 text-[var(--ok)]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </Tooltip>
                      )}
                    </div>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--ink-2)]">Received Date</span>
                    <span className="tabular-nums font-medium">
                      {safeFormatDate(shipment.courierReceivedDate || shipment.courierDate, 'dd MMM yyyy')}
                    </span>
                  </div>
                  {shipment.courierNotes && (
                    <div className="pt-1 border-t border-[var(--warn)]/30 text-[11px] text-[var(--ink-2)] break-words">
                      <span className="font-semibold">Notes: </span>
                      {shipment.courierNotes}
                    </div>
                  )}
                </div>
              </div>
            )}

            {(shipment.isCourierOut || shipment.isReturnCourierDispatched) && (
              <div className="p-3.5 rounded-xl bg-[var(--info-soft)] border border-[var(--info)]/30 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-[var(--info)] uppercase text-[10px] tracking-wider flex items-center gap-1">
                    <ArrowUpRight className="w-3.5 h-3.5" /> Outbound Dispatch Leg
                  </span>
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-[10px] font-bold px-2 py-0 rounded-md',
                      getStatusToneClasses(shipment.courierOutStatus || 'DISPATCHED')
                    )}
                  >
                    {formatMilestoneLabel(shipment.courierOutStatus || 'DISPATCHED')}
                  </Badge>
                </div>
                <div className="space-y-1 text-[var(--ink-2)]">
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--ink-2)]">Partner</span>
                    <strong className="text-[var(--ink)] text-right break-words">
                      {shipment.returnCourierCompany || 'N/A'}
                    </strong>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-[var(--ink-2)]">AWB / Track ID</span>
                    <div className="flex items-center gap-1 font-mono font-bold text-[var(--brand)]">
                      <span className="break-all">{shipment.returnCourierTrackingNumber || 'N/A'}</span>
                      {shipment.returnCourierTrackingNumber && (
                        <Tooltip content="Copy outbound AWB" side="top">
                          <button
                            type="button"
                            onClick={() => onCopy(shipment.returnCourierTrackingNumber, `out-${shipment.id}`)}
                            aria-label="Copy outbound AWB"
                            className="text-[var(--ink-3)] hover:text-[var(--ink-2)] cursor-pointer p-0.5"
                          >
                            {copiedId === `out-${shipment.id}` ? (
                              <Check className="w-3 h-3 text-[var(--ok)]" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </Tooltip>
                      )}
                    </div>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[var(--ink-2)]">Dispatch Date</span>
                    <span className="tabular-nums font-medium">
                      {safeFormatDate(shipment.returnCourierDispatchDate || shipment.returnCourierDispatchedAt, 'dd MMM yyyy')}
                    </span>
                  </div>
                  {shipment.courierOutDeliveredDate && (
                    <div className="flex justify-between gap-2">
                      <span className="text-[var(--ink-2)]">Delivered Date</span>
                      <span className="tabular-nums font-semibold text-[var(--ok)]">
                        {safeFormatDate(shipment.courierOutDeliveredDate, 'dd MMM yyyy')}
                      </span>
                    </div>
                  )}
                  {shipment.returnCourierNotes && (
                    <div className="pt-1 border-t border-[var(--info)]/30 text-[11px] text-[var(--ink-2)] break-words">
                      <span className="font-semibold">Notes: </span>
                      {shipment.returnCourierNotes}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Section 2: Item / Device Info */}
        <section className="mts-surface-secondary p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--line)] space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-[var(--brand)]" />
              <span>2. Item & Repair Job Information</span>
            </h3>
            {(shipment.batteryWarranty || shipment.hasBatteryWarranty) && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--ok)] bg-[var(--ok-soft)] px-2 py-0.5 rounded-md border border-[var(--ok)]/30">
                <BatteryCharging className="w-3 h-3" />
                Battery Warranty {shipment.batteryWarranty?.warrantyNumber ? `#${shipment.batteryWarranty.warrantyNumber}` : 'Active'}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <div>
              <span className="text-[10px] font-bold uppercase text-[var(--ink-3)] block">Device</span>
              <strong className="text-[var(--ink)] break-words">
                {formatDeviceName(shipment.deviceBrand, shipment.deviceModel).fullName}
              </strong>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-[var(--ink-3)] block">IMEI / Serial</span>
              <span className="font-mono text-[var(--ink)] break-all">
                {shipment.imeiNumber || 'Not Recorded'}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-[var(--ink-3)] block">Repair Status</span>
              <span className="font-bold text-[var(--ink)]">
                {formatMilestoneLabel(shipment.status || 'RECEIVED')}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-[var(--ink-3)] block">Condition</span>
              <span className="text-[var(--ink-2)] break-words">
                {shipment.deviceCondition || 'Normal Intake'}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-[var(--ink-3)] block">Accessories</span>
              <span className="text-[var(--ink-2)] break-words">
                {shipment.accessoriesReceived || 'None listed'}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-[var(--ink-3)] block">Reported Issue</span>
              <span className="text-[var(--ink-2)] break-words">
                {shipment.problemDescription || '—'}
              </span>
            </div>
          </div>
        </section>

        {/* Section 3: Sender & Receiver Info */}
        <section className="mts-surface-secondary p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--line)] space-y-2.5 text-xs">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-[var(--ok)]" />
            <span>3. Sender & Receiver Contact Details</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="mts-surface-card p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] space-y-1">
              <span className="text-[10px] font-extrabold uppercase text-[var(--ink-3)] block">
                Customer / Sender (Origin)
              </span>
              <p className="font-bold text-[var(--ink)] break-words">
                {shipment.senderName || shipment.customerName}
              </p>
              <p className="font-mono text-[var(--ink-2)] tabular-nums">
                {shipment.senderPhone || shipment.customerPhone || '—'}
              </p>
              <p className="text-[var(--ink-2)] flex items-start gap-1 break-words">
                <MapPin className="w-3 h-3 mt-0.5 shrink-0" />
                <span>
                  {[shipment.originDistrict || shipment.customer?.district, shipment.originAddress || shipment.customerAddress]
                    .filter(Boolean)
                    .join(' · ') || 'Address not specified'}
                </span>
              </p>
            </div>

            <div className="mts-surface-card p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)] space-y-1">
              <span className="text-[10px] font-extrabold uppercase text-[var(--ink-3)] block">
                Receiver (Destination)
              </span>
              <p className="font-bold text-[var(--ink)] break-words">
                {shipment.receiverName || shipment.customerName}
              </p>
              <p className="font-mono text-[var(--ink-2)] tabular-nums">
                {shipment.receiverPhone || shipment.customerPhone || '—'}
              </p>
              <p className="text-[var(--ink-2)] flex items-start gap-1 break-words">
                <MapPin className="w-3 h-3 mt-0.5 shrink-0" />
                <span>
                  {[shipment.destinationDistrict || shipment.customer?.district, shipment.destinationAddress || shipment.customerAddress]
                    .filter(Boolean)
                    .join(' · ') || 'Destination not assigned'}
                </span>
              </p>
            </div>
          </div>
        </section>

        {/* Section 4: Financial Info */}
        <section className="mts-surface-secondary p-3.5 rounded-xl bg-[var(--raised)] border border-[var(--line)] space-y-2.5 text-xs">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--ink-2)] flex items-center gap-1.5">
            <Banknote className="w-3.5 h-3.5 text-[var(--warn)]" />
            <span>4. Courier & Repair Financial Summary</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="mts-surface-card p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)]">
              <span className="text-[10px] font-bold uppercase text-[var(--ink-3)] block">Inbound Charge</span>
              <strong className="text-[var(--ink)] font-mono tabular-nums">
                {shipment.courierInCharge ? `Rs. ${Number(shipment.courierInCharge).toLocaleString()}` : '—'}
              </strong>
              <span className={cn(
                'block text-[10px] font-bold mt-0.5',
                shipment.courierInPaymentStatus === 'PAID'
                  ? 'text-[var(--ok)]'
                  : 'text-[var(--warn)]'
              )}>
                {shipment.courierInPaymentStatus || 'UNPAID'}
              </span>
            </div>
            <div className="mts-surface-card p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)]">
              <span className="text-[10px] font-bold uppercase text-[var(--ink-3)] block">Outbound Charge</span>
              <strong className="text-[var(--ink)] font-mono tabular-nums">
                {shipment.courierOutCharge ? `Rs. ${Number(shipment.courierOutCharge).toLocaleString()}` : '—'}
              </strong>
              <span className={cn(
                'block text-[10px] font-bold mt-0.5',
                shipment.courierOutPaymentStatus === 'PAID'
                  ? 'text-[var(--ok)]'
                  : 'text-[var(--warn)]'
              )}>
                {shipment.courierOutPaymentStatus || 'UNPAID'}
              </span>
            </div>
            <div className="mts-surface-card p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)]">
              <span className="text-[10px] font-bold uppercase text-[var(--ink-3)] block">Repair Estimate</span>
              <strong className="text-[var(--ink)] font-mono tabular-nums">
                {shipment.estimatedCost ? `Rs. ${Number(shipment.estimatedCost).toLocaleString()}` : '—'}
              </strong>
              <span className="block text-[10px] font-medium text-[var(--ink-2)] mt-0.5">
                {shipment.paymentStatus || 'UNPAID'}
              </span>
            </div>
            <div className="mts-surface-card p-2.5 rounded-lg bg-[var(--surface)] border border-[var(--line)]">
              <span className="text-[10px] font-bold uppercase text-[var(--ink-3)] block">Repair Paid</span>
              <strong className="text-[var(--ink)] font-mono tabular-nums">
                {shipment.totalPaid ? `Rs. ${Number(shipment.totalPaid).toLocaleString()}` : 'Rs. 0'}
              </strong>
              <span className="block text-[10px] font-medium text-[var(--ink-2)] mt-0.5 tabular-nums">
                {safeFormatDate(shipment.createdAt, 'dd MMM yyyy')}
              </span>
            </div>
          </div>
        </section>

        {/* Section 5: Tracking Links & Activity History */}
        <section className="space-y-3">
          <div className="p-3.5 rounded-xl bg-[var(--brand-fill)] border border-[var(--line-strong)] text-[var(--on-brand)] space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-[10px] uppercase text-[var(--ink-3)] tracking-wider">
                5. Live Consignment & Repair Tracking
              </span>
              <span className="text-[10px] text-cyan-300 font-mono font-bold">
                {formatMilestoneLabel(view.status)}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isNepalCanMove(primaryPartner) && (
                <a
                  href={NCM_TRACKING_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors"
                >
                  <Truck className="w-3.5 h-3.5" />
                  <span>Track on Nepal Can Move</span>
                  <ExternalLink className="w-3 h-3 opacity-80" />
                </a>
              )}
              {shipment.repairNumber && (
                <a
                  href={`/track?repairNumber=${shipment.repairNumber}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--info)] hover:bg-cyan-400 text-[var(--ink)] font-bold text-xs transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Track Repair on MTS Lab</span>
                  <ExternalLink className="w-3 h-3 opacity-80" />
                </a>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-extrabold text-[var(--ink-2)] uppercase tracking-wider flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-[var(--ink-2)]" />
              <span>Activity & Audit Timeline</span>
            </div>
            {detailLoading ? (
              <SkeletonRegion
                label="Loading shipment activity timeline..."
                ariaLabel="Loading shipment activity timeline"
                className="motion-reduce:animate-none"
              >
                <div
                  aria-hidden="true"
                  className="space-y-2 p-3 rounded-xl border border-[var(--line)] bg-[var(--raised)]"
                >
                  <Skeleton className="h-3.5 w-3/4" />
                  <Skeleton className="h-3 w-1/3" />
                  <Skeleton className="h-3.5 w-2/3" />
                </div>
              </SkeletonRegion>
            ) : detailError && (!shipment.logs || shipment.logs.length === 0) ? (
              <ErrorState
                compact
                title="Couldn't load activity timeline"
                message={detailError.message}
                onRetry={detailError.forbidden ? undefined : onRetryDetail}
              />
            ) : shipment.logs && shipment.logs.length > 0 ? (
              <div className="space-y-2">
                {detailError && (
                  <ErrorState
                    inline
                    title="Couldn't refresh timeline"
                    message={detailError.message}
                    onRetry={detailError.forbidden ? undefined : onRetryDetail}
                  />
                )}
                <div className="max-h-48 overflow-y-auto rounded-xl border border-[var(--line)] divide-y divide-[var(--line)] bg-[var(--raised)]">
                  {shipment.logs.map((log: any) => (
                    <div key={log.id} className="p-2.5 text-xs space-y-0.5">
                      <p className="text-[var(--ink)] font-medium break-words">
                        {log.message}
                      </p>
                      <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--ink-2)] tabular-nums">
                        <span>{formatMilestoneLabel(log.status || '')}</span>
                        <span>{safeFormatDate(log.createdAt)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-xl border border-dashed border-[var(--line)] text-xs text-[var(--ink-2)]">
                No logistics activity logs recorded for this ticket yet.
              </div>
            )}
          </div>
        </section>

        <DialogFooter className="pt-2 border-t border-[var(--line)]">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="mts-btn-secondary rounded-xl h-9 text-xs font-bold border-[var(--line)] cursor-pointer"
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
