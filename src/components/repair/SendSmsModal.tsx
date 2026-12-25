import React, { useState, useEffect, useRef } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  MessageSquare,
  Phone,
  Copy,
  Check,
  Smartphone,
  AlertCircle,
  CheckCircle2,
  Clock,
  Send,
  Loader2,
  ShieldCheck,
  RefreshCw,
  Info,
  ExternalLink,
  XCircle,
  Tag,
  CheckSquare,
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { validateAndFormatNepalPhone } from '@/lib/nepalPhone';
import {
  analyzeSmsEncoding,
  generateRepairedDeviceSmsMessage,
  generateReceivedDeviceSmsMessage,
} from '@/lib/smsEncoding';
import { cn } from '@/lib/utils';
import { formatDeviceName } from '@/lib/device';
import { SmsNotificationModalSkeleton } from '@/components/common/SkeletonLoaders';

export interface SendSmsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  repair: any;
  onSuccess?: (record?: any) => void;
  defaultNotificationType?: 'REPAIR_COMPLETED' | 'DEVICE_RECEIVED';
}

const ALLOWED_SEND_ROLES = ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST'];

export default function SendSmsModal({
  open,
  onOpenChange,
  repair,
  onSuccess,
  defaultNotificationType,
}: SendSmsModalProps) {
  const { user } = useAuthStore();
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [notificationType, setNotificationType] = useState<'REPAIR_COMPLETED' | 'DEVICE_RECEIVED'>('REPAIR_COMPLETED');
  const [copiedMessage, setCopiedMessage] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [history, setHistory] = useState<any[]>([]);
  const [activeSmsRecordId, setActiveSmsRecordId] = useState<string | null>(null);

  // Confirmation flow state
  const [pendingConfirmation, setPendingConfirmation] = useState<{
    channel: 'WINDOWS_PHONE_LINK' | 'SMS_PROTOCOL' | 'WHATSAPP';
    recordId: string;
  } | null>(null);

  // Synchronous lock against rapid multi-clicking
  const isProcessingRef = useRef(false);

  const userRole = (user?.role || '').toUpperCase().trim();
  const canSend = ALLOWED_SEND_ROLES.includes(userRole);
  const isManager = userRole === 'MANAGER';

  const customerName = repair?.customerName || repair?.customer?.name || 'Customer';
  const customerPhoneRaw = repair?.customerPhone || repair?.customer?.phone || repair?.customerPhoneRaw || '';
  const deviceModel = formatDeviceName(repair?.deviceBrand, repair?.deviceModel).fullName || 'Device';
  const repairNumber = repair?.repairNumber || repair?.id?.substring(0, 8) || 'MTS-Job';

  // Authoritative phone validation
  const phoneInfo = validateAndFormatNepalPhone(customerPhoneRaw);

  // SMS encoding analysis
  const encodingInfo = analyzeSmsEncoding(message);

  // Switch template
  const handleSelectTemplateType = (type: 'REPAIR_COMPLETED' | 'DEVICE_RECEIVED') => {
    setNotificationType(type);
    const newMsg = type === 'REPAIR_COMPLETED'
      ? generateRepairedDeviceSmsMessage(repairNumber)
      : generateReceivedDeviceSmsMessage(repairNumber);
    setMessage(newMsg);
  };

  // Fetch status and history from server when modal opens
  useEffect(() => {
    if (!open || !repair?.id) return;

    const isRepairedStatus = repair?.status && ['REPAIRED', 'READY_FOR_PICKUP', 'READY', 'READY_FOR_DELIVERY', 'REPROBLEM_FIXED'].includes(String(repair.status).toUpperCase());
    const initialType = defaultNotificationType || (isRepairedStatus ? 'REPAIR_COMPLETED' : 'DEVICE_RECEIVED');
    setNotificationType(initialType);

    const initialTemplate = initialType === 'REPAIR_COMPLETED'
      ? generateRepairedDeviceSmsMessage(repairNumber)
      : generateReceivedDeviceSmsMessage(repairNumber);

    setMessage(initialTemplate);
    setCopiedMessage(false);
    setCopiedPhone(false);
    setActiveSmsRecordId(null);
    setPendingConfirmation(null);
    isProcessingRef.current = false;

    let isMounted = true;
    setLoading(true);

    api
      .get(`/sms/repair/${repair.id}`)
      .then((data) => {
        if (isMounted && data) {
          if (Array.isArray(data.history)) {
            setHistory(data.history);
            const activeDraft = data.history.find(
              (h: any) => h.status === 'OPENED' || h.status === 'PREPARED' || h.status === 'INITIATED'
            );
            if (activeDraft) {
              setActiveSmsRecordId(activeDraft.id);
            }
          }
        }
      })
      .catch((err) => {
        console.warn('[SMS STATUS FETCH WARN]', err);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => {
      isMounted = false;
    };
  }, [open, repair?.id, defaultNotificationType, repairNumber]);

  const handleCopyMessage = async () => {
    try {
      await navigator.clipboard.writeText(message);
      setCopiedMessage(true);
      toast.success('Message text copied to clipboard.');
      setTimeout(() => setCopiedMessage(false), 2500);
    } catch (_) {
      toast.error('Could not copy to clipboard.');
    }
  };

  const handleCopyPhone = async () => {
    try {
      const phoneToCopy = phoneInfo.isValid ? phoneInfo.international : customerPhoneRaw;
      await navigator.clipboard.writeText(phoneToCopy);
      setCopiedPhone(true);
      toast.success('Customer phone copied to clipboard.');
      setTimeout(() => setCopiedPhone(false), 2500);
    } catch (_) {
      toast.error('Could not copy phone number.');
    }
  };

  // Launch Windows Phone Link or native SMS protocol
  const handleSendViaPhoneLink = async () => {
    if (isProcessingRef.current || submitting) return;
    if (!phoneInfo.isValid) {
      toast.error(phoneInfo.error || 'Invalid customer phone number.');
      return;
    }

    const cleanMsg = (message || '').trim();
    if (!cleanMsg) {
      toast.error('SMS message content cannot be empty.');
      return;
    }

    if (!encodingInfo.isSingleSegment) {
      toast.error(
        `Message exceeds single-segment limit (${encodingInfo.unitsUsed}/${encodingInfo.maxUnitsSingleSegment} ${encodingInfo.encoding}). Please shorten the message.`
      );
      return;
    }

    isProcessingRef.current = true;
    setSubmitting(true);

    try {
      try {
        await navigator.clipboard.writeText(cleanMsg);
        setCopiedMessage(true);
      } catch (_) {}

      const res = await api.post('/sms/open', {
        repairId: repair.id,
        smsRecordId: activeSmsRecordId || undefined,
        customMessage: cleanMsg,
        channel: 'WINDOWS_PHONE_LINK',
        notificationType,
      });

      const record = res?.record;
      if (record) {
        setActiveSmsRecordId(record.id);
        setHistory((prev) => [record, ...prev.filter((p) => p.id !== record.id)]);
      }

      // Universal SMS protocol handoff (compatible with Phone Link on Windows, Android SMS, iOS Messages)
      const smsUrl = `sms:${phoneInfo.international}?body=${encodeURIComponent(cleanMsg)}`;
      window.location.href = smsUrl;

      setPendingConfirmation({
        channel: 'WINDOWS_PHONE_LINK',
        recordId: record?.id || activeSmsRecordId || '',
      });

      toast.info('SMS application / Phone Link opened. Please confirm once sent.', { duration: 5000 });
      if (onSuccess) onSuccess(record);
    } catch (err: any) {
      toast.error(err.message || 'Failed to initiate SMS dispatch.');
    } finally {
      setSubmitting(false);
      setTimeout(() => {
        isProcessingRef.current = false;
      }, 500);
    }
  };

  // Launch WhatsApp Click-to-Chat
  const handleSendViaWhatsApp = async () => {
    if (isProcessingRef.current || submitting) return;
    if (!phoneInfo.isValid) {
      toast.error(phoneInfo.error || 'Invalid customer phone number.');
      return;
    }

    const cleanMsg = (message || '').trim();
    if (!cleanMsg) {
      toast.error('Message content cannot be empty.');
      return;
    }

    isProcessingRef.current = true;
    setSubmitting(true);

    try {
      try {
        await navigator.clipboard.writeText(cleanMsg);
        setCopiedMessage(true);
      } catch (_) {}

      const res = await api.post('/sms/open', {
        repairId: repair.id,
        smsRecordId: activeSmsRecordId || undefined,
        customMessage: cleanMsg,
        channel: 'WHATSAPP',
        notificationType,
      });

      const record = res?.record;
      if (record) {
        setActiveSmsRecordId(record.id);
        setHistory((prev) => [record, ...prev.filter((p) => p.id !== record.id)]);
      }

      const waUrl = `https://wa.me/${phoneInfo.whatsappPhone}?text=${encodeURIComponent(cleanMsg)}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');

      setPendingConfirmation({
        channel: 'WHATSAPP',
        recordId: record?.id || activeSmsRecordId || '',
      });

      toast.info('WhatsApp opened. Please confirm once message is sent.', { duration: 5000 });
      if (onSuccess) onSuccess(record);
    } catch (err: any) {
      toast.error(err.message || 'Failed to open WhatsApp.');
    } finally {
      setSubmitting(false);
      setTimeout(() => {
        isProcessingRef.current = false;
      }, 500);
    }
  };

  // Staff Confirmation Actions
  const handleConfirmAction = async (confirmedStatus: 'STAFF_CONFIRMED_SENT' | 'FAILED', failureReason?: string) => {
    if (submitting) return;
    setSubmitting(true);

    try {
      const recordIdToConfirm = pendingConfirmation?.recordId || activeSmsRecordId;
      const res = await api.post('/sms/confirm', {
        smsRecordId: recordIdToConfirm,
        repairId: repair.id,
        status: confirmedStatus,
        failureReason,
      });

      if (confirmedStatus === 'STAFF_CONFIRMED_SENT') {
        toast.success(
          pendingConfirmation?.channel === 'WHATSAPP'
            ? 'WhatsApp notification confirmed sent.'
            : 'SMS notification confirmed sent.'
        );
      } else {
        toast.error('Notification recorded as failed.');
      }

      if (res?.record) {
        setHistory((prev) => [res.record, ...prev.filter((p) => p.id !== res.record.id)]);
      }
      setPendingConfirmation(null);
      if (onSuccess) onSuccess(res?.record);
      if (confirmedStatus === 'STAFF_CONFIRMED_SENT') {
        onOpenChange(false);
      }
    } catch (err: any) {
      toast.error(err.message || 'Failed to confirm notification.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!canSend && !isManager) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="mts-modal-surface w-[calc(100vw-1rem)] sm:w-full sm:max-w-md rounded-3xl bg-[var(--surface)] border-[var(--line)] text-[var(--ink)]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[var(--bad)]">
              <AlertCircle className="w-5 h-5" />
              <span>Permission Denied</span>
            </DialogTitle>
            <DialogDescription className="text-[var(--ink-2)]">
              Sending customer SMS notifications is restricted to Super Admin, Admin, and Receptionist roles.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="mts-btn-secondary rounded-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink-2)] hover:bg-[var(--raised)]"
            >
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  const isSendDisabled =
    !phoneInfo.isValid ||
    submitting ||
    !message.trim() ||
    !encodingInfo.isSingleSegment ||
    !canSend;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="mts-modal-surface w-[calc(100vw-1rem)] sm:w-full sm:max-w-2xl max-h-[88dvh] overflow-y-auto p-4 sm:p-6 space-y-4 bg-[var(--surface)] border-[var(--line)] text-[var(--ink)] shadow-2xl rounded-3xl">
        <DialogHeader className="space-y-1">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[var(--info-soft)] border border-[var(--info)]/30 text-[var(--info)] flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-lg sm:text-xl font-black text-[var(--ink)] tracking-tight flex items-center gap-2 flex-wrap">
                <span>Customer Notification Dispatch</span>
                {isManager && (
                  <Badge variant="outline" className="text-[10px] font-bold border-[var(--warn)]/50 text-[var(--warn)] bg-[var(--warn-soft)]">
                    Read-Only (Manager)
                  </Badge>
                )}
              </DialogTitle>
              <DialogDescription className="text-xs text-[var(--ink-2)]">
                Staff-assisted single-segment SMS and WhatsApp notification with tracking link.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {loading ? (
          <SmsNotificationModalSkeleton />
        ) : (
          <div className="space-y-4">
            
            {/* Customer & Device Meta Card */}
            <div className="mts-surface-secondary p-3.5 bg-[var(--raised)] rounded-2xl border border-[var(--line)] space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
                <div>
                  <span className="text-[10px] font-extrabold uppercase text-[var(--ink-3)] tracking-wider block">Customer</span>
                  <span className="font-bold text-[var(--ink)] truncate block">{customerName}</span>
                </div>

                <div>
                  <span className="text-[10px] font-extrabold uppercase text-[var(--ink-3)] tracking-wider block">Repair Number</span>
                  <span className="font-mono font-bold text-[var(--ink)] truncate block">{repairNumber}</span>
                </div>

                <div className="col-span-2 sm:col-span-1">
                  <span className="text-[10px] font-extrabold uppercase text-[var(--ink-3)] tracking-wider block">Device Model</span>
                  <span className="font-bold text-[var(--ink)] truncate block">{deviceModel}</span>
                </div>
              </div>

              {/* Phone Status Row */}
              <div className="pt-2 border-t border-[var(--line)] flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <Phone className="w-3.5 h-3.5 text-[var(--ink-3)]" />
                  <span className="text-xs font-mono font-bold text-[var(--ink)]">
                    {phoneInfo.isValid ? phoneInfo.displayFormatted : customerPhoneRaw || 'No phone recorded'}
                  </span>
                  {phoneInfo.isValid ? (
                    <Badge variant="outline" className="text-[10px] bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30">
                      Valid Nepal Mobile
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-[10px] bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30">
                      Invalid Phone
                    </Badge>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={handleCopyPhone}
                    className="h-7 text-xs px-2.5 text-[var(--ink-2)] hover:text-[var(--info)]"
                  >
                    {copiedPhone ? <Check className="w-3.5 h-3.5 text-[var(--ok)] mr-1" /> : <Copy className="w-3.5 h-3.5 mr-1" />}
                    {copiedPhone ? 'Copied' : 'Copy Phone'}
                  </Button>
                </div>
              </div>

              {!phoneInfo.isValid && (
                <div className="flex items-start gap-2 p-2 rounded-lg bg-[var(--bad-soft)] text-[var(--bad)] text-xs border border-[var(--bad)]/30">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{phoneInfo.error || 'Please update the customer mobile number before sending SMS.'}</span>
                </div>
              )}
            </div>

            {/* Template Selector Pills */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold text-[var(--ink-2)] uppercase tracking-wider block">
                Standard Notification Template:
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <Button
                  type="button"
                  size="sm"
                  variant={notificationType === 'REPAIR_COMPLETED' ? "default" : "outline"}
                  onClick={() => handleSelectTemplateType('REPAIR_COMPLETED')}
                  className={cn(
                    "h-8 text-xs font-semibold px-3",
                    notificationType === 'REPAIR_COMPLETED'
                      ? "bg-cyan-600 hover:bg-cyan-700 text-white"
                      : "border-[var(--line)] text-[var(--ink-2)]"
                  )}
                >
                  <CheckSquare className="w-3.5 h-3.5 mr-1.5" />
                  Repaired & Ready for Pickup
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant={notificationType === 'DEVICE_RECEIVED' ? "default" : "outline"}
                  onClick={() => handleSelectTemplateType('DEVICE_RECEIVED')}
                  className={cn(
                    "h-8 text-xs font-semibold px-3",
                    notificationType === 'DEVICE_RECEIVED'
                      ? "bg-cyan-600 hover:bg-cyan-700 text-white"
                      : "border-[var(--line)] text-[var(--ink-2)]"
                  )}
                >
                  <Tag className="w-3.5 h-3.5 mr-1.5" />
                  Device Received Confirmation
                </Button>
              </div>
            </div>

            {/* Post-Trigger Confirmation Banner (Visible when messaging was opened) */}
            {pendingConfirmation && (
              <div className="p-4 rounded-2xl bg-[var(--info-soft)] border-2 border-[var(--info)]/50 shadow-lg space-y-3 animate-in fade-in zoom-in-95">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-cyan-600 text-white flex items-center justify-center shrink-0">
                    <Send className="w-4 h-4" />
                  </div>
                  <div className="flex-1">
                    <h4 className="text-sm font-bold text-[var(--ink)]">
                      Did you successfully dispatch this {pendingConfirmation.channel === 'WHATSAPP' ? 'WhatsApp' : 'SMS'}?
                    </h4>
                    <p className="text-xs text-[var(--ink-2)] mt-0.5">
                      Confirming will mark this notification as <strong>Staff-Confirmed Sent</strong> and log the staff member's timestamp in the audit trail.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <Button
                    size="sm"
                    className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                    onClick={() => handleConfirmAction('STAFF_CONFIRMED_SENT')}
                    disabled={submitting}
                  >
                    {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <CheckCircle2 className="w-3.5 h-3.5 mr-1" />}
                    Yes, Confirmed Sent
                  </Button>

                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs border-[var(--bad)]/30 text-[var(--bad)] hover:bg-[var(--bad-soft)]"
                    onClick={() => handleConfirmAction('FAILED', 'Staff reported delivery issue')}
                    disabled={submitting}
                  >
                    <XCircle className="w-3.5 h-3.5 mr-1" />
                    Report Failed
                  </Button>

                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 text-xs text-[var(--ink-2)]"
                    onClick={() => setPendingConfirmation(null)}
                    disabled={submitting}
                  >
                    Dismiss Prompt
                  </Button>
                </div>
              </div>
            )}

            {/* Notification Composer */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="sms-message" className="text-xs font-bold text-[var(--ink-2)] flex items-center gap-1.5">
                  <span>Message Content (Max 160 Characters)</span>
                  <Badge variant="outline" className={cn(
                    "text-[10px] font-mono",
                    encodingInfo.encoding === 'GSM_7'
                      ? "text-[var(--info)] bg-[var(--info-soft)] border-[var(--info)]/30"
                      : "text-[var(--warn)] bg-[var(--warn-soft)] border-[var(--warn)]/30"
                  )}>
                    {encodingInfo.encoding} Encoding
                  </Badge>
                </Label>

                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-[11px] text-[var(--ink-2)] hover:text-[var(--ink)] hover:bg-[var(--raised)]"
                    onClick={() => handleSelectTemplateType(notificationType)}
                    disabled={!canSend}
                  >
                    <RefreshCw className="w-3 h-3 mr-1" />
                    Reset
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 text-[11px] text-[var(--info)] hover:text-[var(--info)] hover:bg-[var(--info-soft)]"
                    onClick={handleCopyMessage}
                  >
                    {copiedMessage ? <Check className="w-3 h-3 mr-1 text-[var(--ok)]" /> : <Copy className="w-3 h-3 mr-1" />}
                    {copiedMessage ? 'Copied' : 'Copy Text'}
                  </Button>
                </div>
              </div>

              <div className="relative">
                <Textarea
                  id="sms-message"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  disabled={!canSend}
                  rows={3}
                  className={cn(
                    "mts-input-surface font-sans text-xs sm:text-sm resize-none pr-4 bg-[var(--raised)] border-[var(--line)] text-[var(--ink)] placeholder:text-[var(--ink-3)] focus:ring-[var(--brand)]/30",
                    !encodingInfo.isSingleSegment && "border-[var(--bad)]/50 focus:border-[var(--bad)] focus:ring-[var(--bad)]/30"
                  )}
                  placeholder="Type customer message..."
                />
              </div>

              {/* Single-Segment & Character Counter Indicators */}
              <div className="flex items-center justify-between text-xs px-1">
                <div className="flex items-center gap-2">
                  <span className={cn(
                    "font-mono font-bold",
                    !encodingInfo.isSingleSegment ? "text-[var(--bad)]" : "text-[var(--ink-2)]"
                  )}>
                    {encodingInfo.unitsUsed} / {encodingInfo.maxUnitsSingleSegment} {encodingInfo.encoding === 'GSM_7' ? 'septets' : 'chars'}
                  </span>
                  
                  <Badge variant="outline" className={cn(
                    "text-[10px] font-bold",
                    encodingInfo.isSingleSegment
                      ? "text-[var(--ok)] bg-[var(--ok-soft)] border-[var(--ok)]/30"
                      : "text-[var(--bad)] bg-[var(--bad-soft)] border-[var(--bad)]/30"
                  )}>
                    {encodingInfo.segmentCount} / 1 Segment
                  </Badge>
                </div>

                <span className="text-[11px] text-[var(--ink-2)]">
                  {encodingInfo.isSingleSegment ? `${encodingInfo.remainingUnits} units remaining` : 'Exceeds 1 SMS limit!'}
                </span>
              </div>

              {/* Single-Segment Violation Warning Banner */}
              {!encodingInfo.isSingleSegment && (
                <div className="p-2.5 rounded-xl bg-[var(--bad-soft)] border border-[var(--bad)]/30 text-[var(--bad)] text-xs flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[var(--bad)]" />
                  <div>
                    <span className="font-bold">Single-Segment Policy Enforced: </span>
                    <span>
                      This message requires {encodingInfo.segmentCount} segments ({encodingInfo.unitsUsed}/{encodingInfo.maxUnitsSingleSegment} {encodingInfo.encoding}).
                      Please trim text so it fits in exactly 1 SMS (max {encodingInfo.maxUnitsSingleSegment} {encodingInfo.encoding === 'GSM_7' ? 'septets' : 'characters'}).
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Quick Action Buttons */}
            {canSend ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2">
                <Button
                  type="button"
                  onClick={handleSendViaPhoneLink}
                  disabled={isSendDisabled}
                  className="h-11 bg-cyan-600 hover:bg-cyan-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md shadow-cyan-600/20"
                >
                  {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Smartphone className="w-4 h-4" />}
                  <span>Send via SMS / Phone Link</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleSendViaWhatsApp}
                  disabled={!phoneInfo.isValid || submitting || !message.trim()}
                  className="h-11 border-[var(--ok)]/30 text-[var(--ok)] hover:bg-[var(--ok-soft)] font-bold text-xs flex items-center justify-center gap-2"
                >
                  <MessageSquare className="w-4 h-4 text-[var(--ok)]" />
                  <span>Send via WhatsApp</span>
                  <ExternalLink className="w-3 h-3 text-[var(--ink-3)]" />
                </Button>
              </div>
            ) : (
              <div className="p-3 bg-[var(--warn-soft)] border border-[var(--warn)]/30 rounded-xl text-[var(--warn)] text-xs flex items-center gap-2">
                <Info className="w-4 h-4 shrink-0" />
                <span>Manager accounts have read-only access. Sending notifications is reserved for Super Admin, Admin, and Receptionist.</span>
              </div>
            )}

            {/* Notification History for this Repair */}
            <div className="space-y-2 pt-2 border-t border-[var(--line)]">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-[var(--ink-2)] flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-[var(--ink-3)]" />
                  <span>Ticket Notification History ({history.length})</span>
                </h4>
              </div>

              {history.length === 0 ? (
                <div className="mts-surface-secondary py-4 text-center text-xs text-[var(--ink-3)] bg-[var(--raised)] rounded-xl border border-dashed border-[var(--line)]">
                  No previous notification records for this repair ticket.
                </div>
              ) : (
                <div className="space-y-2 max-h-44 overflow-y-auto pr-1">
                  {history.map((record) => {
                    const isConfirmed = record.status === 'STAFF_CONFIRMED_SENT' || record.status === 'SENT';
                    const isWa = record.channel === 'WHATSAPP';
                    const isFailed = record.status === 'FAILED';

                    return (
                      <div
                        key={record.id}
                        className={cn(
                          "p-2.5 rounded-xl border text-xs space-y-1.5 transition-all",
                          isConfirmed
                            ? "bg-[var(--ok-soft)] border-[var(--ok)]/30"
                            : isFailed
                            ? "bg-[var(--bad-soft)] border-[var(--bad)]/30"
                            : "bg-[var(--raised)] border-[var(--line)]"
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5">
                            <Badge
                              variant="outline"
                              className={cn(
                                "text-[10px] font-bold",
                                isConfirmed
                                  ? "bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--ok)]/30"
                                  : isFailed
                                  ? "bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--bad)]/30"
                                  : "bg-[var(--raised)] text-[var(--ink)] border-[var(--line-strong)]"
                              )}
                            >
                              {record.status.replace(/_/g, ' ')}
                            </Badge>

                            <Badge variant="outline" className="text-[10px] text-[var(--ink-2)]">
                              {isWa ? 'WhatsApp' : record.channel?.replace(/_/g, ' ') || 'SMS'}
                            </Badge>
                          </div>

                          <span className="text-[10px] text-[var(--ink-3)]">
                            {new Date(record.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>

                        <p className="text-[11px] text-[var(--ink-2)] line-clamp-2 italic">
                          "{record.messageContent}"
                        </p>

                        <div className="flex items-center justify-between text-[10px] text-[var(--ink-2)] pt-0.5">
                          <span>By: {record.senderStaffName} ({record.senderStaffRole})</span>
                          {record.failureReason && (
                            <span className="text-[var(--bad)] font-semibold truncate max-w-[180px]">
                              Fail: {record.failureReason}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </div>
        )}

        <DialogFooter className="pt-2 border-t border-[var(--line)] flex justify-between items-center sm:justify-between gap-2">
          <span className="text-[11px] text-[var(--ink-2)] flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-[var(--info)] shrink-0" />
            <span>MTS Lab Secure Notification Dispatch</span>
          </span>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            className="mts-btn-secondary min-h-[40px] sm:min-h-0 rounded-xl border-[var(--line)] bg-[var(--surface)] text-[var(--ink-2)] hover:bg-[var(--raised)]"
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
