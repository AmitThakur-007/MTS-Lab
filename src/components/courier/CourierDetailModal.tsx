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
      <DialogContent className="mts-modal-surface w-[calc(100vw-1.5rem)] sm:w-full sm:max-w-3xl max-h-[90dvh] overflow-y-auto rounded-2xl p-4 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <DialogHeader className="space-y-1.5 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-900 dark:bg-slate-800 border border-slate-800 dark:border-cyan-500/30 text-white flex items-center justify-center shrink-0">
                <Truck className="w-4 h-4 text-cyan-400" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-base sm:text-lg font-black text-slate-900 dark:text-white tracking-tight font-mono">
                  Shipment #{shipment.repairNumber}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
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
        <div className="flex flex-wrap items-center gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
          {view.contactPhone && (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onCall(view.contactPhone)}
                className="mts-btn-secondary rounded-xl h-8.5 text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 gap-1.5 cursor-pointer"
              >
                <Phone className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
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
            className="mts-btn-secondary rounded-xl h-8.5 text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 gap-1.5 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
            <span>Edit Shipment</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onOpenStatus(shipment)}
            className="rounded-xl h-8.5 text-xs font-bold border-indigo-200 dark:border-indigo-800/80 bg-indigo-50/70 dark:bg-indigo-950/40 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 gap-1.5 cursor-pointer"
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Update Status</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onOpenPrint(shipment)}
            className="mts-btn-secondary rounded-xl h-8.5 text-xs font-bold border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700 gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Waybill</span>
          </Button>

          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onNavigateRepair(shipment.id)}
            className="rounded-xl h-8.5 text-xs font-bold text-cyan-700 dark:text-cyan-400 hover:bg-cyan-50 dark:hover:bg-cyan-950/40 gap-1.5 cursor-pointer"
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
                className="rounded-xl h-8.5 text-xs font-bold border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 gap-1.5 cursor-pointer ml-auto"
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
                className="rounded-xl h-8.5 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 gap-1.5 cursor-pointer ml-auto"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Archive</span>
              </Button>
            )
          )}
        </div>

        {/* Section 1: Shipment Info (Inbound & Outbound Legs) */}
        <section className="space-y-2.5">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-cyan-600 dark:text-cyan-400" />
            <span>1. Shipment & Waybill Information</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {shipment.isCourierIn && (
              <div className="p-3.5 rounded-xl bg-amber-50/60 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-900/60 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-amber-800 dark:text-amber-300 uppercase text-[10px] tracking-wider flex items-center gap-1">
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
                <div className="space-y-1 text-slate-700 dark:text-slate-300">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Partner</span>
                    <strong className="text-slate-900 dark:text-white text-right break-words">
                      {shipment.courierCompany || 'N/A'}
                    </strong>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500 dark:text-slate-400">AWB / Track ID</span>
                    <div className="flex items-center gap-1 font-mono font-bold text-indigo-700 dark:text-cyan-300">
                      <span className="break-all">{shipment.courierTrackingNumber || 'N/A'}</span>
                      {shipment.courierTrackingNumber && (
                        <Tooltip content="Copy inbound AWB" side="top">
                          <button
                            type="button"
                            onClick={() => onCopy(shipment.courierTrackingNumber, `in-${shipment.id}`)}
                            aria-label="Copy inbound AWB"
                            className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer p-0.5"
                          >
                            {copiedId === `in-${shipment.id}` ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </Tooltip>
                      )}
                    </div>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Received Date</span>
                    <span className="tabular-nums font-medium">
                      {safeFormatDate(shipment.courierReceivedDate || shipment.courierDate, 'dd MMM yyyy')}
                    </span>
                  </div>
                  {shipment.courierNotes && (
                    <div className="pt-1 border-t border-amber-200/60 dark:border-amber-900/40 text-[11px] text-slate-600 dark:text-slate-300 break-words">
                      <span className="font-semibold">Notes: </span>
                      {shipment.courierNotes}
                    </div>
                  )}
                </div>
              </div>
            )}

            {(shipment.isCourierOut || shipment.isReturnCourierDispatched) && (
              <div className="p-3.5 rounded-xl bg-blue-50/60 dark:bg-blue-950/25 border border-blue-200 dark:border-blue-900/60 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-extrabold text-blue-800 dark:text-blue-300 uppercase text-[10px] tracking-wider flex items-center gap-1">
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
                <div className="space-y-1 text-slate-700 dark:text-slate-300">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Partner</span>
                    <strong className="text-slate-900 dark:text-white text-right break-words">
                      {shipment.returnCourierCompany || 'N/A'}
                    </strong>
                  </div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-slate-500 dark:text-slate-400">AWB / Track ID</span>
                    <div className="flex items-center gap-1 font-mono font-bold text-indigo-700 dark:text-cyan-300">
                      <span className="break-all">{shipment.returnCourierTrackingNumber || 'N/A'}</span>
                      {shipment.returnCourierTrackingNumber && (
                        <Tooltip content="Copy outbound AWB" side="top">
                          <button
                            type="button"
                            onClick={() => onCopy(shipment.returnCourierTrackingNumber, `out-${shipment.id}`)}
                            aria-label="Copy outbound AWB"
                            className="text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer p-0.5"
                          >
                            {copiedId === `out-${shipment.id}` ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </Tooltip>
                      )}
                    </div>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 dark:text-slate-400">Dispatch Date</span>
                    <span className="tabular-nums font-medium">
                      {safeFormatDate(shipment.returnCourierDispatchDate || shipment.returnCourierDispatchedAt, 'dd MMM yyyy')}
                    </span>
                  </div>
                  {shipment.courierOutDeliveredDate && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500 dark:text-slate-400">Delivered Date</span>
                      <span className="tabular-nums font-semibold text-emerald-700 dark:text-emerald-400">
                        {safeFormatDate(shipment.courierOutDeliveredDate, 'dd MMM yyyy')}
                      </span>
                    </div>
                  )}
                  {shipment.returnCourierNotes && (
                    <div className="pt-1 border-t border-blue-200/60 dark:border-blue-900/40 text-[11px] text-slate-600 dark:text-slate-300 break-words">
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
        <section className="mts-surface-secondary p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5 text-indigo-600 dark:text-cyan-400" />
              <span>2. Item & Repair Job Information</span>
            </h3>
            {(shipment.batteryWarranty || shipment.hasBatteryWarranty) && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 px-2 py-0.5 rounded-md border border-emerald-200 dark:border-emerald-800">
                <BatteryCharging className="w-3 h-3" />
                Battery Warranty {shipment.batteryWarranty?.warrantyNumber ? `#${shipment.batteryWarranty.warrantyNumber}` : 'Active'}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 block">Device</span>
              <strong className="text-slate-900 dark:text-white break-words">
                {formatDeviceName(shipment.deviceBrand, shipment.deviceModel).fullName}
              </strong>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 block">IMEI / Serial</span>
              <span className="font-mono text-slate-800 dark:text-slate-200 break-all">
                {shipment.imeiNumber || 'Not Recorded'}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 block">Repair Status</span>
              <span className="font-bold text-slate-900 dark:text-white">
                {formatMilestoneLabel(shipment.status || 'RECEIVED')}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 block">Condition</span>
              <span className="text-slate-700 dark:text-slate-300 break-words">
                {shipment.deviceCondition || 'Normal Intake'}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 block">Accessories</span>
              <span className="text-slate-700 dark:text-slate-300 break-words">
                {shipment.accessoriesReceived || 'None listed'}
              </span>
            </div>
            <div>
              <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 block">Reported Issue</span>
              <span className="text-slate-700 dark:text-slate-300 break-words">
                {shipment.problemDescription || '—'}
              </span>
            </div>
          </div>
        </section>

        {/* Section 3: Sender & Receiver Info */}
        <section className="mts-surface-secondary p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <User className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            <span>3. Sender & Receiver Contact Details</span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="mts-surface-card p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 space-y-1">
              <span className="text-[10px] font-extrabold uppercase text-slate-400 dark:text-slate-500 block">
                Customer / Sender (Origin)
              </span>
              <p className="font-bold text-slate-900 dark:text-white break-words">
                {shipment.senderName || shipment.customerName}
              </p>
              <p className="font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                {shipment.senderPhone || shipment.customerPhone || '—'}
              </p>
              <p className="text-slate-500 dark:text-slate-400 flex items-start gap-1 break-words">
                <MapPin className="w-3 h-3 mt-0.5 shrink-0" />
                <span>
                  {[shipment.originDistrict || shipment.customer?.district, shipment.originAddress || shipment.customerAddress]
                    .filter(Boolean)
                    .join(' · ') || 'Address not specified'}
                </span>
              </p>
            </div>

            <div className="mts-surface-card p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80 space-y-1">
              <span className="text-[10px] font-extrabold uppercase text-slate-400 dark:text-slate-500 block">
                Receiver (Destination)
              </span>
              <p className="font-bold text-slate-900 dark:text-white break-words">
                {shipment.receiverName || shipment.customerName}
              </p>
              <p className="font-mono text-slate-700 dark:text-slate-300 tabular-nums">
                {shipment.receiverPhone || shipment.customerPhone || '—'}
              </p>
              <p className="text-slate-500 dark:text-slate-400 flex items-start gap-1 break-words">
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
        <section className="mts-surface-secondary p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 space-y-2.5 text-xs">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Banknote className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
            <span>4. Courier & Repair Financial Summary</span>
          </h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="mts-surface-card p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 block">Inbound Charge</span>
              <strong className="text-slate-900 dark:text-white font-mono tabular-nums">
                {shipment.courierInCharge ? `Rs. ${Number(shipment.courierInCharge).toLocaleString()}` : '—'}
              </strong>
              <span className={cn(
                'block text-[10px] font-bold mt-0.5',
                shipment.courierInPaymentStatus === 'PAID'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              )}>
                {shipment.courierInPaymentStatus || 'UNPAID'}
              </span>
            </div>
            <div className="mts-surface-card p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 block">Outbound Charge</span>
              <strong className="text-slate-900 dark:text-white font-mono tabular-nums">
                {shipment.courierOutCharge ? `Rs. ${Number(shipment.courierOutCharge).toLocaleString()}` : '—'}
              </strong>
              <span className={cn(
                'block text-[10px] font-bold mt-0.5',
                shipment.courierOutPaymentStatus === 'PAID'
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              )}>
                {shipment.courierOutPaymentStatus || 'UNPAID'}
              </span>
            </div>
            <div className="mts-surface-card p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 block">Repair Estimate</span>
              <strong className="text-slate-900 dark:text-white font-mono tabular-nums">
                {shipment.estimatedCost ? `Rs. ${Number(shipment.estimatedCost).toLocaleString()}` : '—'}
              </strong>
              <span className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-0.5">
                {shipment.paymentStatus || 'UNPAID'}
              </span>
            </div>
            <div className="mts-surface-card p-2.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/80">
              <span className="text-[10px] font-bold uppercase text-slate-400 dark:text-slate-500 block">Repair Paid</span>
              <strong className="text-slate-900 dark:text-white font-mono tabular-nums">
                {shipment.totalPaid ? `Rs. ${Number(shipment.totalPaid).toLocaleString()}` : 'Rs. 0'}
              </strong>
              <span className="block text-[10px] font-medium text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                {safeFormatDate(shipment.createdAt, 'dd MMM yyyy')}
              </span>
            </div>
          </div>
        </section>

        {/* Section 5: Tracking Links & Activity History */}
        <section className="space-y-3">
          <div className="p-3.5 rounded-xl bg-slate-900 dark:bg-slate-950 border border-slate-800 text-white space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-extrabold text-[10px] uppercase text-slate-300 tracking-wider">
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
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Track Repair on MTS Lab</span>
                  <ExternalLink className="w-3 h-3 opacity-80" />
                </a>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-[11px] font-extrabold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              <History className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400" />
              <span>Activity & Audit Timeline</span>
            </div>
            {detailLoading ? (
              <div className="space-y-2 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                <Skeleton className="h-3.5 w-3/4 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
                <Skeleton className="h-3 w-1/3 bg-slate-200 dark:bg-slate-800 motion-reduce:animate-none" />
                <Skeleton className="h-3.5 w-2/3 bg-slate-200 dark:bg-slate-700 motion-reduce:animate-none" />
              </div>
            ) : shipment.logs && shipment.logs.length > 0 ? (
              <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800 bg-slate-50/50 dark:bg-slate-800/30">
                {shipment.logs.map((log: any) => (
                  <div key={log.id} className="p-2.5 text-xs space-y-0.5">
                    <p className="text-slate-800 dark:text-slate-200 font-medium break-words">
                      {log.message}
                    </p>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                      <span>{formatMilestoneLabel(log.status || '')}</span>
                      <span>{safeFormatDate(log.createdAt)}</span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="p-3 rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                No logistics activity logs recorded for this ticket yet.
              </div>
            )}
          </div>
        </section>

        <DialogFooter className="pt-2 border-t border-slate-100 dark:border-slate-800">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="mts-btn-secondary rounded-xl h-9 text-xs font-bold border-slate-200 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
