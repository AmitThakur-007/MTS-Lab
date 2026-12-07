import React, { useEffect, useState } from 'react';
import { CheckCircle2, Edit3, Loader2, Package, Send } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { api } from '@/services/api';
import { toast } from 'sonner';
import {
  INCOMING_STATUS_OPTIONS,
  OUTGOING_STATUS_OPTIONS,
  POPULAR_COURIERS,
  isRecordOutbound,
} from '@/lib/courierHelpers';
import {
  DEFAULT_DEVICE_BRAND,
  DEVICE_BRANDS,
  normalizeDeviceBrandOrDefault,
} from '@/lib/deviceBrands';

interface CourierEditModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shipment: any | null;
  onSaved: (updatedRepair: any) => void;
}

function toDateInputValue(val?: string | null): string {
  if (!val) return '';
  const d = new Date(val);
  if (isNaN(d.getTime())) return '';
  return d.toISOString().slice(0, 10);
}

export const CourierEditModal: React.FC<CourierEditModalProps> = ({
  open,
  onOpenChange,
  shipment,
  onSaved,
}) => {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    deviceBrand: DEFAULT_DEVICE_BRAND as string,
    deviceModel: '',
    imeiNumber: '',
    problemDescription: '',
    courierCompany: '',
    courierTrackingNumber: '',
    courierInStatus: 'RECEIVED_AT_LAB',
    senderName: '',
    senderPhone: '',
    originDistrict: '',
    originAddress: '',
    courierInCharge: '',
    courierInPaymentStatus: 'UNPAID',
    courierReceivedDate: '',
    courierNotes: '',
    returnCourierCompany: '',
    returnCourierTrackingNumber: '',
    courierOutStatus: '',
    receiverName: '',
    receiverPhone: '',
    destinationDistrict: '',
    destinationAddress: '',
    courierOutCharge: '',
    courierOutPaymentStatus: 'UNPAID',
    returnCourierDispatchDate: '',
    returnCourierNotes: '',
  });

  useEffect(() => {
    if (!shipment || !open) return;
    setForm({
      deviceBrand: normalizeDeviceBrandOrDefault(shipment.deviceBrand, DEFAULT_DEVICE_BRAND),
      deviceModel: shipment.deviceModel || '',
      imeiNumber: shipment.imeiNumber || '',
      problemDescription: shipment.problemDescription || '',
      courierCompany: shipment.courierCompany || '',
      courierTrackingNumber: shipment.courierTrackingNumber || '',
      courierInStatus: shipment.courierInStatus || 'RECEIVED_AT_LAB',
      senderName: shipment.senderName || shipment.customerName || '',
      senderPhone: shipment.senderPhone || shipment.customerPhone || '',
      originDistrict: shipment.originDistrict || '',
      originAddress: shipment.originAddress || '',
      courierInCharge:
        shipment.courierInCharge !== null && shipment.courierInCharge !== undefined
          ? String(shipment.courierInCharge)
          : '',
      courierInPaymentStatus: shipment.courierInPaymentStatus || 'UNPAID',
      courierReceivedDate: toDateInputValue(shipment.courierReceivedDate || shipment.courierDate),
      courierNotes: shipment.courierNotes || '',
      returnCourierCompany: shipment.returnCourierCompany || '',
      returnCourierTrackingNumber: shipment.returnCourierTrackingNumber || '',
      courierOutStatus: shipment.courierOutStatus || '',
      receiverName: shipment.receiverName || shipment.customerName || '',
      receiverPhone: shipment.receiverPhone || shipment.customerPhone || '',
      destinationDistrict: shipment.destinationDistrict || '',
      destinationAddress: shipment.destinationAddress || '',
      courierOutCharge:
        shipment.courierOutCharge !== null && shipment.courierOutCharge !== undefined
          ? String(shipment.courierOutCharge)
          : '',
      courierOutPaymentStatus: shipment.courierOutPaymentStatus || 'UNPAID',
      returnCourierDispatchDate: toDateInputValue(
        shipment.returnCourierDispatchDate || shipment.returnCourierDispatchedAt
      ),
      returnCourierNotes: shipment.returnCourierNotes || '',
    });
  }, [shipment, open]);

  if (!shipment) return null;

  const hasInbound = Boolean(shipment.isCourierIn);
  const hasOutbound = isRecordOutbound(shipment);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.deviceModel.trim()) {
      toast.error('Device model is required.');
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, any> = {
        deviceBrand: normalizeDeviceBrandOrDefault(form.deviceBrand, DEFAULT_DEVICE_BRAND),
        deviceModel: form.deviceModel.trim(),
        imeiNumber: form.imeiNumber.trim() || null,
        problemDescription: form.problemDescription.trim() || null,
      };

      if (hasInbound) {
        payload.courierCompany = form.courierCompany.trim() || null;
        payload.courierTrackingNumber = form.courierTrackingNumber.trim() || null;
        payload.courierInStatus = form.courierInStatus || undefined;
        payload.senderName = form.senderName.trim() || null;
        payload.senderPhone = form.senderPhone.trim() || null;
        payload.originDistrict = form.originDistrict.trim() || null;
        payload.originAddress = form.originAddress.trim() || null;
        payload.courierInCharge = form.courierInCharge === '' ? null : Number(form.courierInCharge);
        payload.courierInPaymentStatus = form.courierInPaymentStatus;
        payload.courierReceivedDate = form.courierReceivedDate || null;
        payload.courierNotes = form.courierNotes.trim() || null;
      }

      if (hasOutbound || form.returnCourierTrackingNumber.trim() || form.returnCourierCompany.trim()) {
        payload.returnCourierCompany = form.returnCourierCompany.trim() || null;
        payload.returnCourierTrackingNumber = form.returnCourierTrackingNumber.trim() || null;
        if (form.courierOutStatus) {
          payload.courierOutStatus = form.courierOutStatus;
        }
        payload.receiverName = form.receiverName.trim() || null;
        payload.receiverPhone = form.receiverPhone.trim() || null;
        payload.destinationDistrict = form.destinationDistrict.trim() || null;
        payload.destinationAddress = form.destinationAddress.trim() || null;
        payload.courierOutCharge = form.courierOutCharge === '' ? null : Number(form.courierOutCharge);
        payload.courierOutPaymentStatus = form.courierOutPaymentStatus;
        payload.returnCourierDispatchDate = form.returnCourierDispatchDate || null;
        payload.returnCourierNotes = form.returnCourierNotes.trim() || null;
      }

      const res: any = await api.patch(`/couriers/${shipment.id}`, payload);
      toast.success(res?.message || 'Shipment details updated.');
      onSaved(res?.repair || res);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update shipment details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="mts-modal-surface w-[calc(100vw-1.5rem)] sm:w-full sm:max-w-3xl max-h-[90dvh] overflow-y-auto rounded-2xl p-4 sm:p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-4">
        <DialogHeader className="pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-cyan-50 dark:bg-cyan-950/60 border border-cyan-200 dark:border-cyan-800/80 text-cyan-700 dark:text-cyan-300 flex items-center justify-center shrink-0">
              <Edit3 className="w-4 h-4" />
            </div>
            <div>
              <DialogTitle className="text-base sm:text-lg font-black text-slate-900 dark:text-white">
                Edit Shipment #{shipment.repairNumber}
              </DialogTitle>
              <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                Modify courier partner, AWB tracking, contacts, district, charges, or device details.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Device Info */}
          <div className="mts-surface-secondary p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="text-[11px] font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Device & Ticket Details
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div className="space-y-1">
                <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Brand</Label>
                <Select
                  value={form.deviceBrand}
                  onValueChange={(v) => setForm({ ...form, deviceBrand: v })}
                >
                  <SelectTrigger className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs font-semibold">
                    <SelectValue placeholder="Select Brand">{form.deviceBrand || 'Select Brand'}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="rounded-xl max-h-72 z-[70]">
                    {DEVICE_BRANDS.map((brand) => (
                      <SelectItem key={brand.value} value={brand.value} className="text-xs">
                        {brand.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Model *</Label>
                <Input
                  required
                  value={form.deviceModel}
                  onChange={(e) => setForm({ ...form, deviceModel: e.target.value })}
                  className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">IMEI / Serial</Label>
                <Input
                  value={form.imeiNumber}
                  onChange={(e) => setForm({ ...form, imeiNumber: e.target.value })}
                  className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs font-mono"
                />
              </div>
              <div className="space-y-1 sm:col-span-3">
                <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Problem Description</Label>
                <Input
                  value={form.problemDescription}
                  onChange={(e) => setForm({ ...form, problemDescription: e.target.value })}
                  className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {/* Inbound Fields */}
            {hasInbound && (
              <div className="mts-surface-secondary p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <Package className="w-3.5 h-3.5" />
                  <span>Inbound Logistics</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Courier Partner</Label>
                    <Input
                      list="edit-in-couriers"
                      value={form.courierCompany}
                      onChange={(e) => setForm({ ...form, courierCompany: e.target.value })}
                      className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
                    />
                    <datalist id="edit-in-couriers">
                      {POPULAR_COURIERS.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Inbound AWB</Label>
                    <Input
                      value={form.courierTrackingNumber}
                      onChange={(e) => setForm({ ...form, courierTrackingNumber: e.target.value })}
                      className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Inbound Status</Label>
                    <Select
                      value={form.courierInStatus}
                      onValueChange={(v) => setForm({ ...form, courierInStatus: v })}
                    >
                      <SelectTrigger className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl">
                        {INCOMING_STATUS_OPTIONS.map((o) => (
                          <SelectItem key={o.value} value={o.value} className="text-xs">
                            {o.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Sender Name</Label>
                    <Input
                      value={form.senderName}
                      onChange={(e) => setForm({ ...form, senderName: e.target.value })}
                      className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Sender Phone</Label>
                    <Input
                      value={form.senderPhone}
                      onChange={(e) => setForm({ ...form, senderPhone: e.target.value })}
                      className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Origin District</Label>
                    <Input
                      value={form.originDistrict}
                      onChange={(e) => setForm({ ...form, originDistrict: e.target.value })}
                      className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Origin Address</Label>
                    <Input
                      value={form.originAddress}
                      onChange={(e) => setForm({ ...form, originAddress: e.target.value })}
                      className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Charge (NPR)</Label>
                    <Input
                      type="number"
                      min="0"
                      value={form.courierInCharge}
                      onChange={(e) => setForm({ ...form, courierInCharge: e.target.value })}
                      className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Payment</Label>
                    <Select
                      value={form.courierInPaymentStatus}
                      onValueChange={(v) => setForm({ ...form, courierInPaymentStatus: v })}
                    >
                      <SelectTrigger className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="rounded-xl">
                        <SelectItem value="UNPAID">UNPAID</SelectItem>
                        <SelectItem value="PAID">PAID</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Received Date</Label>
                    <Input
                      type="date"
                      value={form.courierReceivedDate}
                      onChange={(e) => setForm({ ...form, courierReceivedDate: e.target.value })}
                      className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                  <div className="space-y-1 sm:col-span-2">
                    <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Inbound Notes</Label>
                    <Input
                      value={form.courierNotes}
                      onChange={(e) => setForm({ ...form, courierNotes: e.target.value })}
                      className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* Outbound Fields */}
            <div className={`mts-surface-secondary p-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 space-y-2.5 ${!hasInbound ? 'md:col-span-2' : ''}`}>
              <div className="text-[11px] font-extrabold uppercase tracking-wider text-blue-700 dark:text-cyan-400 flex items-center gap-1.5">
                <Send className="w-3.5 h-3.5" />
                <span>{hasOutbound ? 'Outbound Dispatch Logistics' : 'Optional Outbound Dispatch'}</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Return Courier Partner</Label>
                  <Input
                    list="edit-out-couriers"
                    placeholder="Select or enter partner"
                    value={form.returnCourierCompany}
                    onChange={(e) => setForm({ ...form, returnCourierCompany: e.target.value })}
                    className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
                  />
                  <datalist id="edit-out-couriers">
                    {POPULAR_COURIERS.map((c) => (
                      <option key={c} value={c} />
                    ))}
                  </datalist>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Outbound AWB</Label>
                  <Input
                    placeholder="AWB Tracking ID"
                    value={form.returnCourierTrackingNumber}
                    onChange={(e) => setForm({ ...form, returnCourierTrackingNumber: e.target.value })}
                    className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Outbound Status</Label>
                  <Select
                    value={form.courierOutStatus || 'DISPATCHED'}
                    onValueChange={(v) => setForm({ ...form, courierOutStatus: v })}
                  >
                    <SelectTrigger className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      {OUTGOING_STATUS_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value} className="text-xs">
                          {o.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Receiver Name</Label>
                  <Input
                    value={form.receiverName}
                    onChange={(e) => setForm({ ...form, receiverName: e.target.value })}
                    className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Receiver Phone</Label>
                  <Input
                    value={form.receiverPhone}
                    onChange={(e) => setForm({ ...form, receiverPhone: e.target.value })}
                    className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Destination District</Label>
                  <Input
                    value={form.destinationDistrict}
                    onChange={(e) => setForm({ ...form, destinationDistrict: e.target.value })}
                    className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Delivery Address</Label>
                  <Input
                    value={form.destinationAddress}
                    onChange={(e) => setForm({ ...form, destinationAddress: e.target.value })}
                    className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Charge (NPR)</Label>
                  <Input
                    type="number"
                    min="0"
                    value={form.courierOutCharge}
                    onChange={(e) => setForm({ ...form, courierOutCharge: e.target.value })}
                    className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Payment</Label>
                  <Select
                    value={form.courierOutPaymentStatus}
                    onValueChange={(v) => setForm({ ...form, courierOutPaymentStatus: v })}
                  >
                    <SelectTrigger className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl">
                      <SelectItem value="UNPAID">UNPAID</SelectItem>
                      <SelectItem value="PAID">PAID</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Dispatch Date</Label>
                  <Input
                    type="date"
                    value={form.returnCourierDispatchDate}
                    onChange={(e) => setForm({ ...form, returnCourierDispatchDate: e.target.value })}
                    className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Dispatch Notes</Label>
                  <Input
                    value={form.returnCourierNotes}
                    onChange={(e) => setForm({ ...form, returnCourierNotes: e.target.value })}
                    className="mts-input-surface h-9 rounded-lg bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-xs"
                  />
                </div>
              </div>
            </div>
          </div>

          <DialogFooter className="pt-2 border-t border-slate-100 dark:border-slate-800 gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => onOpenChange(false)}
              className="mts-btn-secondary rounded-xl h-9 text-xs font-bold border-slate-200 dark:border-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="mts-btn-primary rounded-xl h-9 text-xs font-bold bg-slate-950 dark:bg-cyan-500 hover:bg-slate-900 dark:hover:bg-cyan-400 text-white dark:text-slate-950 px-5 gap-1.5 cursor-pointer"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <CheckCircle2 className="w-4 h-4" />
              )}
              <span>{saving ? 'Saving Changes...' : 'Save Shipment Changes'}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
