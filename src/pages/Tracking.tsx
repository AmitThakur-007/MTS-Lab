import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Search,
  Package,
  Clock,
  CheckCircle2,
  AlertCircle,
  Smartphone,
  MapPin,
  ShieldCheck,
  Phone,
  History,
  Hash,
  Copy,
  Check,
  Wrench,
  Truck,
  RotateCw,
  Calendar,
  AlertTriangle,
  Inbox,
  ClipboardCheck,
  PackageCheck,
  RefreshCw
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
import Footer from '@/components/Footer';
import { api } from '@/services/api';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { formatDeviceName } from '@/lib/device';
import { useRealtimeSync } from '@/services/realtime';
import {
  validateTrackingFormInputs,
  toCustomerFriendlyTrackingError,
  formatNepalDateOnly,
  formatNepalDateTime,
  sortChronologicalLogs,
  CUSTOMER_TRACKING_MESSAGES,
} from '@/lib/trackingHelpers';
import { Tooltip } from '@/components/ui/tooltip';

const statusConfig: Record<
  string,
  { label: string; color: string; bgSoft: string; textColor: string; icon: any; progress: number; desc: string }
> = {
  PENDING: {
    label: 'Pending Queue',
    color: 'bg-slate-500',
    bgSoft: 'bg-slate-50 dark:bg-slate-850 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700',
    textColor: 'text-slate-600 dark:text-slate-300',
    icon: Clock,
    progress: 10,
    desc: 'Your device is cataloged in the service queue awaiting laboratory intake and diagnosis.',
  },
  RECEIVED: {
    label: 'Device Received',
    color: 'bg-amber-500',
    bgSoft: 'bg-amber-50 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-200 dark:border-amber-800/70',
    textColor: 'text-amber-600 dark:text-amber-400',
    icon: Inbox,
    progress: 16,
    desc: 'Your device has been safely cataloged and checked into MTS Lab inventory.',
  },
  DIAGNOSING: {
    label: 'Diagnosis In Progress',
    color: 'bg-blue-600',
    bgSoft: 'bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 border-blue-200 dark:border-blue-800/70',
    textColor: 'text-blue-600 dark:text-blue-400',
    icon: Search,
    progress: 33,
    desc: 'Certified micro-engineers are inspecting device hardware, IC circuits, and display assemblies.',
  },
  IN_PROCESS: {
    label: 'Restoration In Progress',
    color: 'bg-indigo-600',
    bgSoft: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800/70',
    textColor: 'text-indigo-600 dark:text-indigo-400',
    icon: Wrench,
    progress: 50,
    desc: 'Active hardware repair, precision micro-soldering, and OEM component replacement in progress.',
  },
  IN_PROGRESS: {
    label: 'Restoration In Progress',
    color: 'bg-indigo-600',
    bgSoft: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-200 border-indigo-200 dark:border-indigo-800/70',
    textColor: 'text-indigo-600 dark:text-indigo-400',
    icon: Wrench,
    progress: 50,
    desc: 'Active hardware repair, precision micro-soldering, and OEM component replacement in progress.',
  },
  WAITING_FOR_PARTS: {
    label: 'Waiting For Parts',
    color: 'bg-purple-600',
    bgSoft: 'bg-purple-50 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 border-purple-200 dark:border-purple-800/70',
    textColor: 'text-purple-600 dark:text-purple-400',
    icon: Package,
    progress: 55,
    desc: 'Sourcing genuine Grade-A replacement components from logistics inventory.',
  },
  TESTING: {
    label: 'QA Testing',
    color: 'bg-orange-500',
    bgSoft: 'bg-orange-50 dark:bg-orange-950/60 text-orange-900 dark:text-orange-200 border-orange-200 dark:border-orange-800/70',
    textColor: 'text-orange-600 dark:text-orange-400',
    icon: ClipboardCheck,
    progress: 70,
    desc: 'Performing comprehensive 36-point diagnostic inspection and display touch calibration.',
  },
  REPAIRED: {
    label: 'Device Repaired',
    color: 'bg-teal-600',
    bgSoft: 'bg-teal-50 dark:bg-teal-950/60 text-teal-900 dark:text-teal-200 border-teal-200 dark:border-teal-800/70',
    textColor: 'text-teal-600 dark:text-teal-400',
    icon: CheckCircle2,
    progress: 88,
    desc: 'Technical repair completed successfully and passed quality verification standards.',
  },
  READY_FOR_PICKUP: {
    label: 'Ready For Collection',
    color: 'bg-emerald-600',
    bgSoft: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/70',
    textColor: 'text-emerald-600 dark:text-emerald-400',
    icon: MapPin,
    progress: 90,
    desc: 'Restoration verified. Your device is sanitized and packaged ready for counter pickup or return courier dispatch.',
  },
  READY_FOR_DELIVERY: {
    label: 'Ready For Collection',
    color: 'bg-emerald-600',
    bgSoft: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border-emerald-200 dark:border-emerald-800/70',
    textColor: 'text-emerald-600 dark:text-emerald-400',
    icon: MapPin,
    progress: 90,
    desc: 'Restoration verified. Your device is packaged ready for counter pickup or courier handover.',
  },
  COURIER_DISPATCHED: {
    label: 'Return Courier Dispatched',
    color: 'bg-blue-700',
    bgSoft: 'bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 border-blue-300 dark:border-blue-800/80 ring-2 ring-blue-500/20',
    textColor: 'text-blue-700 dark:text-blue-400',
    icon: Truck,
    progress: 95,
    desc: 'Repaired device has been safely packed and dispatched via courier logistics back to your destination.',
  },
  DISPATCHED_VIA_COURIER: {
    label: 'Return Courier Dispatched',
    color: 'bg-blue-700',
    bgSoft: 'bg-blue-50 dark:bg-blue-950/60 text-blue-900 dark:text-blue-200 border-blue-300 dark:border-blue-800/80 ring-2 ring-blue-500/20',
    textColor: 'text-blue-700 dark:text-blue-400',
    icon: Truck,
    progress: 95,
    desc: 'Repaired device has been safely packed and dispatched via courier logistics back to your destination.',
  },
  DELIVERED: {
    label: 'Delivered & Handed Over',
    color: 'bg-emerald-700',
    bgSoft: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-950 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800/80',
    textColor: 'text-emerald-700 dark:text-emerald-400',
    icon: PackageCheck,
    progress: 100,
    desc: 'Device handed over to customer successfully.',
  },
  COMPLETED: {
    label: 'Delivered & Handed Over',
    color: 'bg-emerald-700',
    bgSoft: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-950 dark:text-emerald-200 border-emerald-300 dark:border-emerald-800/80',
    textColor: 'text-emerald-700 dark:text-emerald-400',
    icon: PackageCheck,
    progress: 100,
    desc: 'Device handed over to customer successfully.',
  },
  RE_PROBLEM: {
    label: 'Re-Check Inspection',
    color: 'bg-rose-600',
    bgSoft: 'bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-800/80 ring-2 ring-rose-500/20',
    textColor: 'text-rose-600 dark:text-rose-400',
    icon: AlertCircle,
    progress: 40,
    desc: 'Device received for priority post-delivery diagnostic inspection.',
  },
  REPROBLEM: {
    label: 'Re-Check Inspection',
    color: 'bg-rose-600',
    bgSoft: 'bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border-rose-300 dark:border-rose-800/80 ring-2 ring-rose-500/20',
    textColor: 'text-rose-600 dark:text-rose-400',
    icon: AlertCircle,
    progress: 40,
    desc: 'Device received for priority post-delivery diagnostic inspection.',
  },
  CANNOT_REPAIR: {
    label: 'Cannot Repair',
    color: 'bg-rose-600',
    bgSoft: 'bg-rose-50 dark:bg-rose-950/60 text-rose-900 dark:text-rose-200 border-rose-200 dark:border-rose-800/70',
    textColor: 'text-rose-600 dark:text-rose-400',
    icon: AlertCircle,
    progress: 100,
    desc: 'Catastrophic circuit damage exceeds viable safe restoration standards.',
  },
  CANCELLED: {
    label: 'Service Cancelled',
    color: 'bg-slate-600',
    bgSoft: 'bg-slate-50 dark:bg-slate-850 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-700',
    textColor: 'text-slate-600 dark:text-slate-300',
    icon: AlertTriangle,
    progress: 100,
    desc: 'Repair service ticket was closed or cancelled by customer request.',
  },
};

export interface TimelineStageDefinition {
  key: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  shortDesc: string;
}

// The official 6 customer-facing repair journey stages with professional icons
export const REPAIR_TIMELINE_STAGES: TimelineStageDefinition[] = [
  {
    key: 'RECEIVED',
    label: 'Received',
    icon: Inbox,
    shortDesc: 'Cataloged & checked in',
  },
  {
    key: 'DIAGNOSING',
    label: 'Diagnosing',
    icon: Search,
    shortDesc: 'Circuit inspection',
  },
  {
    key: 'RESTORATION',
    label: 'Restoration',
    icon: Wrench,
    shortDesc: 'Component repair',
  },
  {
    key: 'QA_TESTING',
    label: 'QA Testing',
    icon: ClipboardCheck,
    shortDesc: '36-point calibration',
  },
  {
    key: 'REPAIRED',
    label: 'Repaired',
    icon: CheckCircle2,
    shortDesc: 'Ready for collection',
  },
  {
    key: 'DELIVERED',
    label: 'Delivered',
    icon: PackageCheck,
    shortDesc: 'Service completed',
  },
];

function getCustomerFriendlyLogDetails(
  action: string,
  status?: string,
  notes?: string,
  currentRepairStatus?: string
) {
  const state = (status || action || '').toUpperCase().trim();
  const overall = (currentRepairStatus || '').toUpperCase().trim();

  const isDeliveredOverall = overall === 'DELIVERED' || overall === 'COMPLETED';
  const isRepairedOrBeyond =
    isDeliveredOverall ||
    overall === 'REPAIRED' ||
    overall === 'READY_FOR_PICKUP' ||
    overall === 'READY_FOR_DELIVERY' ||
    overall === 'READY' ||
    overall === 'COURIER_DISPATCHED' ||
    overall === 'DISPATCHED_VIA_COURIER' ||
    overall === 'REPROBLEM_FIXED' ||
    overall === 'WARRANTY_FIXED';

  const isTestingOrBeyond =
    isRepairedOrBeyond ||
    overall === 'TESTING' ||
    overall === 'QA_TESTING' ||
    overall === 'QA';

  const isRestorationOrBeyond =
    isTestingOrBeyond ||
    overall === 'IN_PROCESS' ||
    overall === 'IN_PROGRESS' ||
    overall === 'WAITING_FOR_PARTS' ||
    overall === 'RESTORATION' ||
    overall === 'REPAIRING' ||
    overall === 'RE_PROBLEM' ||
    overall === 'REPROBLEM';

  // 1. REPAIRED stage
  if (state === 'REPAIRED' || state.includes('WARRANTY_FIXED') || state.includes('REPROBLEM_FIXED')) {
    return {
      title: 'Repaired',
      desc: 'The technical repair was successfully completed and the device passed the required quality verification.',
      statusText: 'Completed',
    };
  }

  // 2. READY FOR PICKUP / DELIVERY
  if (state.includes('READY') || state.includes('PICKUP')) {
    return {
      title: 'Ready for Collection',
      desc: 'The repaired device is sanitized, packaged, and ready for customer pickup.',
      statusText: 'Completed',
    };
  }

  // 3. COURIER LOGISTICS
  if (state.includes('COURIER') || state.includes('DISPATCH')) {
    return {
      title: 'Courier Dispatched',
      desc: 'The repaired device was safely packed and dispatched via courier logistics.',
      statusText: 'Completed',
    };
  }

  // 4. DELIVERED
  if (state.includes('DELIVERED') || state.includes('COMPLETED')) {
    return {
      title: 'Delivered',
      desc: 'The device was handed over to the customer when the actual status reaches Delivered.',
      statusText: 'Completed',
    };
  }

  // 5. TESTING / QA
  if (state.includes('TEST') || state.includes('QA')) {
    return {
      title: 'QA Testing',
      desc: isRepairedOrBeyond
        ? 'The repaired device underwent quality verification/testing.'
        : 'The repaired device is undergoing comprehensive quality verification and calibration.',
      statusText: isRepairedOrBeyond ? 'Completed' : 'Active',
    };
  }

  // 6. RESTORATION / IN_PROCESS / WAITING_FOR_PARTS
  if (
    state.includes('PROCESS') ||
    state.includes('RESTORATION') ||
    state.includes('WAITING_FOR_PARTS') ||
    state === 'REPAIRING'
  ) {
    return {
      title: 'Restoration',
      desc: isRepairedOrBeyond
        ? 'The required repair/restoration work was carried out.'
        : 'Active hardware restoration and component replacement under way.',
      statusText: isRepairedOrBeyond ? 'Completed' : 'Active',
    };
  }

  // 7. DIAGNOSING
  if (state.includes('DIAGNOSING')) {
    return {
      title: 'Diagnosing',
      desc: 'The device was inspected/diagnosed to identify the reported issue.',
      statusText: isRestorationOrBeyond || isRepairedOrBeyond ? 'Completed' : 'Active',
    };
  }

  // 8. RECEIVED / INTAKE
  if (state.includes('RECEIVED') || state.includes('CREATED')) {
    return {
      title: 'Received',
      desc: 'The device was received by MTS Lab for repair.',
      statusText: 'Completed',
    };
  }

  // 9. PENDING
  if (state.includes('PENDING')) {
    return {
      title: 'Pending Queue',
      desc: 'Your device is cataloged in the service queue awaiting laboratory intake and diagnosis.',
      statusText: 'Pending',
    };
  }

  // 10. RE_PROBLEM
  if (state.includes('RE_PROBLEM') || state.includes('REPROBLEM')) {
    return {
      title: 'Re-Check Inspection',
      desc: 'Device received for priority diagnostic re-evaluation.',
      statusText: 'Active',
    };
  }

  // 11. CANCELLED
  if (state.includes('CANCEL')) {
    return {
      title: 'Service Cancelled',
      desc: 'Repair service ticket was closed or cancelled by customer request.',
      statusText: 'Closed',
    };
  }

  // 12. CANNOT REPAIR
  if (state.includes('CANNOT')) {
    return {
      title: 'Cannot Repair',
      desc: 'Hardware damage exceeds viable safe restoration standards.',
      statusText: 'Closed',
    };
  }

  return {
    title: 'Laboratory Update',
    desc: 'Device status updated to reflect laboratory progress.',
    statusText: isRepairedOrBeyond ? 'Completed' : 'Active',
  };
}

const TRACKING_REALTIME_ENTITIES = ['repair', 'repairLog'];

export default function Tracking() {
  const [searchParams] = useSearchParams();
  const [repairNumber, setRepairNumber] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [loading, setLoading] = useState(false);
  const [trackingData, setTrackingData] = useState<any>(null);
  const [errorState, setErrorState] = useState<{ title: string; message: string; retryable: boolean } | null>(null);
  const [selectedDeviceIndex, setSelectedDeviceIndex] = useState(0);
  const [copied, setCopied] = useState(false);

  const inFlightRef = useRef(false);
  const requestSeqRef = useRef(0);
  const abortControllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const executeTracking = useCallback(
    async (repNo: string, phone: string, options?: { silent?: boolean }) => {
      const validation = validateTrackingFormInputs(repNo, phone);
      if (!validation.valid) {
        const msg = validation.errorMessage || CUSTOMER_TRACKING_MESSAGES.INVALID_INPUT;
        setErrorState({
          title: !repNo.trim() || !phone.trim() ? 'Missing Details' : 'Check Your Details',
          message: msg,
          retryable: false,
        });
        setTrackingData(null);
        if (!options?.silent) {
          toast.error(msg);
        }
        return;
      }

      // Prevent duplicate concurrent manual submissions
      if (inFlightRef.current && !options?.silent) {
        return;
      }

      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;
      const timeoutId = setTimeout(() => controller.abort(), 15000);

      const requestSeq = ++requestSeqRef.current;
      inFlightRef.current = true;
      setLoading(true);
      if (!options?.silent) {
        setErrorState(null);
      }

      try {
        const params = new URLSearchParams();
        params.set('repairNumber', validation.cleanRepairNumber);
        params.set('phone', validation.cleanPhone);

        const res: any = await api.get(`/track?${params.toString()}`, {
          forceFresh: true,
          signal: controller.signal,
        });

        if (requestSeq !== requestSeqRef.current) return;

        let normalizedData: any = null;

        if (Array.isArray(res)) {
          if (res.length === 0) {
            setTrackingData(null);
            setErrorState({
              title: 'No Matching Repair Found',
              message: CUSTOMER_TRACKING_MESSAGES.NOT_FOUND,
              retryable: false,
            });
            return;
          }
          normalizedData = res.length === 1 ? res[0] : { devices: res, customer: { name: res[0]?.customerName } };
        } else if (res?.repairs && Array.isArray(res.repairs)) {
          if (res.repairs.length === 0) {
            setTrackingData(null);
            setErrorState({
              title: 'No Matching Repair Found',
              message: CUSTOMER_TRACKING_MESSAGES.NOT_FOUND,
              retryable: false,
            });
            return;
          }
          normalizedData =
            res.repairs.length === 1
              ? res.repairs[0]
              : { devices: res.repairs, customer: { name: res.repairs[0]?.customerName } };
        } else if (res?.repair) {
          normalizedData = res.repair;
        } else if (res && res.success !== false && !res.error && res.repairNumber) {
          normalizedData = res;
        }

        if (!normalizedData || (normalizedData.devices && normalizedData.devices.length === 0)) {
          setTrackingData(null);
          setErrorState({
            title: 'No Matching Repair Found',
            message: CUSTOMER_TRACKING_MESSAGES.NOT_FOUND,
            retryable: false,
          });
          return;
        }

        setErrorState(null);
        setTrackingData(normalizedData);
        setSelectedDeviceIndex(0);
        if (!options?.silent) {
          toast.success('Live repair records retrieved successfully.');
        }
      } catch (err: any) {
        if (requestSeq !== requestSeqRef.current) return;
        console.error('[TRACK REPAIR ERROR]', err?.status || err?.code || 'ERR');
        const friendly = toCustomerFriendlyTrackingError(err);
        setErrorState(friendly);
        if (!options?.silent) {
          setTrackingData(null);
          toast.error(friendly.message);
        }
      } finally {
        clearTimeout(timeoutId);
        if (requestSeq === requestSeqRef.current) {
          inFlightRef.current = false;
          setLoading(false);
        }
      }
    },
    []
  );

  useEffect(() => {
    const urlRepairNo =
      searchParams.get('repairNumber')?.trim() ||
      searchParams.get('job')?.trim() ||
      searchParams.get('ticket')?.trim();
    const urlPhone = searchParams.get('phone')?.trim();

    if (urlRepairNo) setRepairNumber(urlRepairNo);
    if (urlPhone) setPhoneNumber(urlPhone);

    // Automatically track only when BOTH repair number and phone number are provided in URL
    if (urlRepairNo && urlPhone) {
      executeTracking(urlRepairNo, urlPhone);
    }
  }, [searchParams, executeTracking]);

  const handleTrackSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    executeTracking(repairNumber, phoneNumber);
  };

  useRealtimeSync(
    TRACKING_REALTIME_ENTITIES,
    useCallback(
      (event: any) => {
        if (trackingData && repairNumber.trim() && phoneNumber.trim()) {
          const activeRep = trackingData.devices?.[selectedDeviceIndex] || trackingData;
          if (!event?.data?.repairNumber || event.data.repairNumber === activeRep?.repairNumber) {
            executeTracking(repairNumber, phoneNumber, { silent: true });
          }
        }
      },
      [trackingData, selectedDeviceIndex, repairNumber, phoneNumber, executeTracking]
    )
  );

  const activeRepair = trackingData?.devices?.[selectedDeviceIndex] || trackingData;
  const isCourierDevice =
    activeRepair?.receivingMethod === 'COURIER' ||
    activeRepair?.isCourierIn === true ||
    Boolean(activeRepair?.isReturnCourierDispatched);

  const currentStatusRaw = (activeRepair?.status || 'RECEIVED').toUpperCase();
  const currentStatus = statusConfig[currentStatusRaw] || statusConfig.RECEIVED;
  const isPending = currentStatusRaw === 'PENDING';
  const isCancelled = currentStatusRaw.includes('CANCEL');
  const isCannotRepair = currentStatusRaw.includes('CANNOT');
  const isClosedTerminal = isCancelled || isCannotRepair;
  const isRepaired = [
    'REPAIRED',
    'READY_FOR_PICKUP',
    'READY_FOR_DELIVERY',
    'READY',
    'COURIER_DISPATCHED',
    'DISPATCHED_VIA_COURIER',
    'REPROBLEM_FIXED',
    'WARRANTY_FIXED',
  ].includes(currentStatusRaw);
  const isDelivered = currentStatusRaw === 'DELIVERED' || currentStatusRaw === 'COMPLETED';

  const copyRepairNumber = (num: string) => {
    if (!num) return;
    navigator.clipboard.writeText(num.replace(/^#+/, ''));
    setCopied(true);
    toast.success(`Copied Repair #${num.replace(/^#+/, '')}`);
    setTimeout(() => setCopied(false), 2000);
  };

  // Safely map current backend status to the 6-stage customer timeline
  const getStageStatus = (stageIdx: number): 'completed' | 'current' | 'upcoming' => {
    if (isDelivered) {
      return 'completed';
    }

    if (isClosedTerminal) {
      return stageIdx === 0 ? 'completed' : 'upcoming';
    }

    if (isRepaired) {
      if (stageIdx <= 4) return 'completed';
      return 'upcoming';
    }

    let activeStageIdx = 0;

    if (
      currentStatusRaw === 'TESTING' ||
      currentStatusRaw === 'QA_TESTING' ||
      currentStatusRaw === 'QA'
    ) {
      activeStageIdx = 3; // QA Testing
    } else if (
      currentStatusRaw === 'IN_PROCESS' ||
      currentStatusRaw === 'IN_PROGRESS' ||
      currentStatusRaw === 'WAITING_FOR_PARTS' ||
      currentStatusRaw === 'RESTORATION' ||
      currentStatusRaw === 'REPAIRING' ||
      currentStatusRaw === 'RE_PROBLEM' ||
      currentStatusRaw === 'REPROBLEM'
    ) {
      activeStageIdx = 2; // Restoration
    } else if (currentStatusRaw === 'DIAGNOSING') {
      activeStageIdx = 1; // Diagnosing
    } else if (currentStatusRaw === 'RECEIVED' || currentStatusRaw === 'PENDING') {
      activeStageIdx = 0; // Received
    } else {
      activeStageIdx = 0;
    }

    if (stageIdx < activeStageIdx) return 'completed';
    if (stageIdx === activeStageIdx) return 'current';
    return 'upcoming';
  };

  const getStageSubtext = (stageIdx: number, status: 'completed' | 'current' | 'upcoming'): string => {
    if (status === 'completed') return 'Completed';
    if (status === 'current') return 'Active';
    if (isClosedTerminal) return 'Closed';
    if (stageIdx === 5) {
      if (currentStatusRaw === 'READY_FOR_PICKUP') return 'Ready for Pickup';
      if (currentStatusRaw === 'READY_FOR_DELIVERY') return 'Ready for Delivery';
      if (currentStatusRaw === 'COURIER_DISPATCHED' || currentStatusRaw === 'DISPATCHED_VIA_COURIER') return 'In Transit';
      if (isRepaired) return 'Waiting for Delivery';
    }
    return 'Pending';
  };

  // Calculate percentage for progress connector line
  const progressPercentage = (() => {
    if (isDelivered) return 100;
    if (isClosedTerminal) return 0;
    if (isRepaired) return 80;
    if (
      currentStatusRaw === 'TESTING' ||
      currentStatusRaw === 'QA_TESTING' ||
      currentStatusRaw === 'QA'
    ) {
      return 60;
    }
    if (
      currentStatusRaw === 'IN_PROCESS' ||
      currentStatusRaw === 'IN_PROGRESS' ||
      currentStatusRaw === 'WAITING_FOR_PARTS' ||
      currentStatusRaw === 'RESTORATION' ||
      currentStatusRaw === 'REPAIRING' ||
      currentStatusRaw === 'RE_PROBLEM' ||
      currentStatusRaw === 'REPROBLEM'
    ) {
      return 40;
    }
    if (currentStatusRaw === 'DIAGNOSING') {
      return 20;
    }
    return 0;
  })();

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex flex-col font-sans selection:bg-slate-900 selection:text-white overflow-x-hidden">
      <main className="flex-1 pt-24 sm:pt-28 md:pt-32 pb-12 sm:pb-16 px-4 sm:px-6 lg:px-8">
        <div className="max-w-4xl mx-auto space-y-6 sm:space-y-8 min-w-0">
          {/* Header Banner */}
          <div className="text-center space-y-2 max-w-xl mx-auto">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-200/80 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 text-[11px] font-bold uppercase tracking-wider">
              <ShieldCheck className="w-3.5 h-3.5 text-slate-700 dark:text-slate-300" />
              <span>MTS Lab Live Tracking Portal</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">Track Your Repair</h1>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400">
              Enter your repair number and registered phone number to check live diagnostic progress and delivery status.
            </p>
          </div>

          {/* Search Card */}
          <Card className="rounded-2xl border border-slate-200 dark:border-slate-800 shadow-md bg-white dark:bg-slate-900 overflow-hidden max-w-2xl mx-auto">
            <CardContent className="p-5 sm:p-7">
              <form onSubmit={handleTrackSubmit} className="space-y-4" noValidate>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <label
                      htmlFor="tracking-repair-number-input"
                      className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
                    >
                      <Hash className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span>Repair Number</span>
                    </label>
                    <Input
                      id="tracking-repair-number-input"
                      placeholder="e.g. MTS-2026-4201"
                      value={repairNumber}
                      onChange={(e) => {
                        setRepairNumber(e.target.value);
                        if (errorState) setErrorState(null);
                      }}
                      autoComplete="off"
                      className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 font-mono text-base md:text-sm pl-3.5 focus-visible:ring-slate-900 dark:focus-visible:ring-blue-500"
                    />
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <label
                      htmlFor="tracking-phone-number-input"
                      className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5"
                    >
                      <Phone className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0" />
                      <span>Registered Phone Number</span>
                    </label>
                    <Input
                      id="tracking-phone-number-input"
                      type="tel"
                      inputMode="tel"
                      placeholder="e.g. 98XXXXXXXX or +977..."
                      value={phoneNumber}
                      onChange={(e) => {
                        setPhoneNumber(e.target.value);
                        if (errorState) setErrorState(null);
                      }}
                      autoComplete="tel"
                      className="h-11 rounded-xl bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 text-base md:text-sm pl-3.5 focus-visible:ring-slate-900 dark:focus-visible:ring-blue-500"
                    />
                  </div>
                </div>

                <Button
                  id="track-repair-submit-btn"
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-950 dark:bg-blue-600 dark:hover:bg-blue-700 text-white font-bold text-xs sm:text-sm shadow-sm cursor-pointer transition-colors disabled:opacity-70"
                >
                  {loading ? <RotateCw className="w-4 h-4 animate-spin mr-1.5" /> : <Search className="w-4 h-4 mr-1.5" />}
                  <span>{loading ? 'Searching Records...' : 'Track Repair'}</span>
                </Button>
              </form>

              {/* Inline Customer-Safe Error Banner with Retry */}
              {errorState && !loading && (
                <div
                  role="alert"
                  className="mt-4 rounded-xl border border-rose-200 dark:border-rose-800/80 bg-rose-50/90 dark:bg-rose-950/40 p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs sm:text-sm font-bold text-rose-950 dark:text-rose-100">
                        {errorState.title}
                      </p>
                      <p className="text-xs text-rose-800 dark:text-rose-200 leading-relaxed break-words">
                        {errorState.message}
                      </p>
                    </div>
                  </div>
                  {errorState.retryable && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => executeTracking(repairNumber, phoneNumber)}
                      className="shrink-0 h-9 rounded-lg border-rose-300 dark:border-rose-700 bg-white dark:bg-rose-950/60 text-rose-900 dark:text-rose-100 hover:bg-rose-100 dark:hover:bg-rose-900/60 font-bold text-xs cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5 mr-1.5" />
                      Try Again
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Loading Skeleton */}
          {loading && !trackingData && (
            <div
              role="status"
              aria-busy="true"
              aria-label="Loading repair tracking details"
              className="space-y-4"
            >
              <span className="sr-only">Loading repair tracking details...</span>
              <div className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 shadow-xs">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-2">
                    <Skeleton className="h-5 w-32 rounded-full" />
                    <Skeleton className="h-7 w-52 rounded-lg" />
                  </div>
                  <Skeleton className="h-8 w-36 rounded-xl" />
                </div>
                <Skeleton className="h-12 w-full rounded-xl" />
                <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 pt-2">
                  {Array.from({ length: 6 }).map((_, idx) => (
                    <div key={idx} className="flex flex-col items-center gap-2">
                      <Skeleton className="w-9 h-9 rounded-full" />
                      <Skeleton className="h-3 w-16 rounded" />
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="mts-surface-card rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-xs">
                  <Skeleton className="h-4 w-44" />
                  <Skeleton className="h-14 w-full rounded-xl" />
                  <Skeleton className="h-14 w-full rounded-xl" />
                  <Skeleton className="h-14 w-full rounded-xl" />
                </div>
                <div className="mts-surface-card lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3 shadow-xs">
                  <Skeleton className="h-4 w-48" />
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div key={idx} className="flex items-start gap-3 p-3 rounded-xl bg-[var(--surface-secondary)]">
                      <Skeleton className="w-7 h-7 rounded-full shrink-0" />
                      <div className="space-y-1.5 flex-1">
                        <Skeleton className="h-3.5 w-44" />
                        <Skeleton className="h-3 w-64 max-w-full" />
                      </div>
                      <Skeleton className="h-3 w-16 shrink-0" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Results Section */}
          <AnimatePresence mode="wait">
            {trackingData && activeRepair && (
              <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
                {/* Multi-Device Selector Pills (if customer has multiple devices) */}
                {trackingData?.devices && trackingData.devices.length > 1 && (
                  <div className="flex items-center gap-2 flex-wrap pb-1">
                    <span className="text-xs font-bold text-slate-600 dark:text-slate-400 whitespace-nowrap">Your Devices:</span>
                    {trackingData.devices.map((dev: any, idx: number) => (
                      <button
                        type="button"
                        key={dev.repairNumber || idx}
                        onClick={() => setSelectedDeviceIndex(idx)}
                        className={cn(
                          'px-3 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer border max-w-full truncate',
                          selectedDeviceIndex === idx
                            ? 'bg-slate-900 text-white border-slate-900 dark:bg-blue-600 dark:border-blue-600 shadow-xs'
                            : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-800 hover:bg-slate-100 dark:hover:bg-slate-800'
                        )}
                      >
                        Device #{idx + 1}: {formatDeviceName(dev.deviceBrand, dev.deviceModel).fullName}
                      </button>
                    ))}
                  </div>
                )}

                {/* Pending Status Banner */}
                {isPending && (
                  <div className="bg-amber-50/90 dark:bg-amber-950/40 border-2 border-amber-300 dark:border-amber-800/80 rounded-2xl p-5 sm:p-6 text-amber-950 dark:text-amber-100 shadow-sm flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 sm:gap-4">
                      <div className="w-11 h-11 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-md shadow-amber-500/20">
                        <Clock className="w-6 h-6" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base sm:text-lg font-black text-amber-950 dark:text-amber-100 tracking-tight">
                            Your device is currently in Pending status.
                          </h3>
                          <Badge className="bg-amber-500 hover:bg-amber-500 text-white text-[10px] font-extrabold uppercase px-2 py-0.5">
                            Pending
                          </Badge>
                        </div>
                        <p className="text-xs sm:text-sm text-amber-900 dark:text-amber-200 font-semibold leading-relaxed">
                          For more information or assistance, please contact MTS Lab directly.
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 w-full lg:w-auto pt-3 lg:pt-0 border-t lg:border-t-0 border-amber-200/80 dark:border-amber-800/60">
                      <a
                        href="tel:9869276668"
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs sm:text-sm font-bold transition-colors shadow-xs shrink-0 flex-1 sm:flex-initial"
                      >
                        <Phone className="w-4 h-4" />
                        <span>Call: 9869276668</span>
                      </a>
                      <a
                        href="tel:015364307"
                        className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white dark:bg-amber-950/60 hover:bg-amber-100 dark:hover:bg-amber-900/60 text-amber-950 dark:text-amber-100 border border-amber-300 dark:border-amber-700 text-xs sm:text-sm font-bold transition-colors shadow-xs shrink-0 flex-1 sm:flex-initial"
                      >
                        <Phone className="w-4 h-4" />
                        <span>Tel: 015364307</span>
                      </a>
                    </div>
                  </div>
                )}

                {/* Delivered Completion Banner */}
                {isDelivered && (
                  <div className="bg-emerald-50 dark:bg-emerald-950/40 border-2 border-emerald-200 dark:border-emerald-800/80 rounded-2xl p-5 sm:p-6 text-emerald-950 dark:text-emerald-100 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <h3 className="text-base sm:text-lg font-black text-emerald-950 dark:text-emerald-100">
                            Delivered & Handed Over
                          </h3>
                          <Badge className="bg-emerald-600 text-white text-[10px] font-extrabold uppercase px-2 py-0.5">
                            Completed
                          </Badge>
                        </div>
                        <p className="text-xs sm:text-sm text-emerald-800 dark:text-emerald-200 font-medium mt-1">
                          This device was successfully delivered and handed over to the customer.
                        </p>
                        {(activeRepair.deliveredAt || activeRepair.updatedAt) && (
                          <div className="flex items-center gap-1.5 text-xs text-emerald-900 dark:text-emerald-300 font-bold mt-2">
                            <Calendar className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400" />
                            <span>Delivered on: {formatNepalDateOnly(activeRepair.deliveredAt || activeRepair.updatedAt)}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Closed Terminal Status Banner (Cancelled / Cannot Repair) */}
                {isClosedTerminal && (
                  <div className="bg-rose-50/90 dark:bg-rose-950/40 border-2 border-rose-300 dark:border-rose-800/80 rounded-2xl p-5 sm:p-6 text-rose-950 dark:text-rose-100 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                        <AlertCircle className="w-5 h-5" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base sm:text-lg font-black text-rose-950 dark:text-rose-100">
                            {isCancelled ? 'Service Ticket Cancelled' : 'Device Cannot Be Repaired'}
                          </h3>
                          <Badge className="bg-rose-600 text-white text-[10px] font-extrabold uppercase px-2 py-0.5">
                            Closed
                          </Badge>
                        </div>
                        <p className="text-xs sm:text-sm text-rose-900 dark:text-rose-200 font-medium leading-relaxed">
                          {currentStatus.desc} Please contact MTS Lab reception for collection or assistance.
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                {/* Device Repaired — Ready for Pickup Banner */}
                {isRepaired && !isDelivered && (
                  <div className="bg-emerald-50/90 dark:bg-emerald-950/40 border-2 border-emerald-300 dark:border-emerald-800/80 rounded-2xl p-5 sm:p-6 text-emerald-950 dark:text-emerald-100 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5 sm:gap-4">
                      <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-md shadow-emerald-600/20">
                        <CheckCircle2 className="w-6 h-6" />
                      </div>
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base sm:text-lg font-black text-emerald-950 dark:text-emerald-100 tracking-tight">
                            Your Device Is Repaired
                          </h3>
                          <Badge className="bg-emerald-600 hover:bg-emerald-600 text-white text-[10px] font-extrabold uppercase px-2 py-0.5">
                            Ready for Pickup
                          </Badge>
                        </div>
                        <p className="text-xs sm:text-sm text-emerald-900 dark:text-emerald-200 font-semibold leading-relaxed">
                          Your device has been successfully repaired and is ready for pickup. You can pick it up now.
                        </p>
                        {activeRepair.updatedAt && (
                          <p className="text-[11px] text-emerald-800 dark:text-emerald-300 font-medium pt-0.5">
                            Verified completed: {formatNepalDateOnly(activeRepair.updatedAt)}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Main Status & Timeline Card */}
                <Card className="rounded-2xl border border-slate-200 dark:border-slate-800 shadow-md bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="p-5 sm:p-6 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={cn('px-2.5 py-0.5 rounded-full text-xs font-bold border', currentStatus.bgSoft)}>
                          {currentStatus.label}
                        </span>
                      </div>
                      <h2 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white mt-1.5">
                        {formatDeviceName(activeRepair.deviceBrand, activeRepair.deviceModel).fullName}
                      </h2>
                    </div>

                    <div className="flex items-center gap-2 bg-white dark:bg-slate-800 px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 self-start sm:self-auto shadow-2xs">
                      <span className="text-xs text-slate-500 dark:text-slate-400 font-bold uppercase">Ticket:</span>
                      <span className="font-mono font-black text-slate-900 dark:text-white text-sm">#{activeRepair.repairNumber}</span>
                      <Tooltip content={copied ? 'Copied!' : 'Copy Repair Number'}>
                        <button
                          type="button"
                          onClick={() => copyRepairNumber(activeRepair.repairNumber)}
                          className="text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer transition-colors p-1"
                          aria-label="Copy Repair Number"
                        >
                          {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </Tooltip>
                    </div>
                  </div>

                  <CardContent className="p-5 sm:p-6 space-y-6">
                    {/* Status Description Message */}
                    <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-700 dark:text-slate-300 font-medium leading-relaxed">
                      {currentStatus.desc}
                    </div>

                    {/* Desktop & Tablet Timeline (Horizontal) */}
                    <div className="hidden sm:block pt-3 pb-2">
                      <div className="relative px-2">
                        {/* Background Track */}
                        <div className="absolute top-5 left-8 right-8 h-1 bg-slate-200 dark:bg-slate-700 z-0 rounded-full" />
                        {/* Active Progress Fill */}
                        <div
                          className="absolute top-5 left-8 h-1 bg-emerald-600 z-0 rounded-full transition-all duration-500 ease-out"
                          style={{
                            width: `calc(${progressPercentage}% - ${progressPercentage === 100 ? '0px' : '32px'})`,
                            maxWidth: 'calc(100% - 64px)'
                          }}
                        />

                        {/* 6 Stage Nodes */}
                        <div className="grid grid-cols-6 relative z-10">
                          {REPAIR_TIMELINE_STAGES.map((stage, idx) => {
                            const status = getStageStatus(idx);
                            const StageIcon = stage.icon;
                            const isCompleted = status === 'completed';
                            const isCurrent = status === 'current';

                            return (
                              <div key={stage.key} className="flex flex-col items-center text-center px-1">
                                <div
                                  className={cn(
                                    'w-10 h-10 rounded-full flex items-center justify-center font-bold text-xs transition-all duration-200',
                                    isCompleted
                                      ? 'bg-emerald-600 text-white shadow-xs'
                                      : isCurrent
                                      ? 'bg-slate-900 dark:bg-blue-600 text-white ring-4 ring-slate-200 dark:ring-blue-900/50 shadow-md scale-105'
                                      : 'bg-white dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-2 border-slate-200 dark:border-slate-700'
                                  )}
                                >
                                  {isCompleted ? (
                                    <Check className="w-5 h-5 stroke-[2.5]" />
                                  ) : (
                                    <StageIcon className="w-4 h-4" />
                                  )}
                                </div>
                                <div className="mt-2.5 space-y-0.5">
                                  <p
                                    className={cn(
                                      'text-xs font-bold leading-tight',
                                      isCurrent
                                        ? 'text-slate-900 dark:text-white font-extrabold'
                                        : isCompleted
                                        ? 'text-emerald-700 dark:text-emerald-400'
                                        : 'text-slate-400 dark:text-slate-500'
                                    )}
                                  >
                                    {stage.label}
                                  </p>
                                  <span
                                    className={cn(
                                      'text-[10px] block leading-tight font-medium',
                                      isCurrent
                                        ? 'text-slate-600 dark:text-slate-400 font-semibold'
                                        : isCompleted
                                        ? 'text-emerald-600/80 dark:text-emerald-400/80'
                                        : 'text-slate-400 dark:text-slate-500'
                                    )}
                                  >
                                    {getStageSubtext(idx, status)}
                                  </span>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Mobile Timeline (Vertical Stepper for clean responsive view) */}
                    <div className="block sm:hidden pt-2">
                      <div className="relative pl-7 space-y-4 before:absolute before:left-[15px] before:top-3 before:bottom-3 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
                        {REPAIR_TIMELINE_STAGES.map((stage, idx) => {
                          const status = getStageStatus(idx);
                          const StageIcon = stage.icon;
                          const isCompleted = status === 'completed';
                          const isCurrent = status === 'current';

                          return (
                            <div key={stage.key} className="relative flex items-start">
                              {/* Step Node Icon */}
                              <div
                                className={cn(
                                  'absolute -left-7 flex items-center justify-center w-8 h-8 rounded-full border-2 border-white dark:border-slate-900 shadow-xs transition-all',
                                  isCompleted
                                    ? 'bg-emerald-600 text-white'
                                    : isCurrent
                                    ? 'bg-slate-900 dark:bg-blue-600 text-white ring-2 ring-slate-200 dark:ring-blue-900/50 scale-105'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-700'
                                )}
                              >
                                {isCompleted ? (
                                  <Check className="w-4 h-4 stroke-[2.5]" />
                                ) : (
                                  <StageIcon className="w-3.5 h-3.5" />
                                )}
                              </div>

                              {/* Step Details */}
                              <div
                                className={cn(
                                  'ml-3 flex-1 rounded-xl p-3 border transition-all',
                                  isCurrent
                                    ? 'bg-slate-50/90 dark:bg-slate-800/90 border-slate-300 dark:border-slate-700 ring-1 ring-slate-200 dark:ring-slate-700 shadow-2xs'
                                    : isCompleted
                                    ? 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800'
                                    : 'bg-white/60 dark:bg-slate-900/60 border-slate-100 dark:border-slate-800/80 opacity-75'
                                )}
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span
                                    className={cn(
                                      'text-xs font-bold',
                                      isCurrent
                                        ? 'text-slate-900 dark:text-white'
                                        : isCompleted
                                        ? 'text-emerald-800 dark:text-emerald-400'
                                        : 'text-slate-500 dark:text-slate-400'
                                    )}
                                  >
                                    {stage.label}
                                  </span>
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      'text-[9px] uppercase px-1.5 py-0 font-extrabold',
                                      isCurrent
                                        ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                                        : isCompleted
                                        ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                        : 'bg-slate-50 dark:bg-slate-800 text-slate-400 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                    )}
                                  >
                                    {getStageSubtext(idx, status)}
                                  </Badge>
                                </div>
                                <p className="text-[11px] text-slate-600 dark:text-slate-400 font-medium mt-0.5">
                                  {stage.shortDesc}
                                </p>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {/* Device & Service Information Card */}
                <Card className="rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900 overflow-hidden w-full">
                  <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/90 flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <Smartphone className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                      <h3 className="font-bold text-slate-900 dark:text-white text-sm">Device & Service Information</h3>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 font-bold">#{activeRepair.repairNumber}</span>
                  </div>
                  <CardContent className="p-4 sm:p-6 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3.5 text-xs sm:text-sm">
                      <div className="p-3.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-700/80">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold block text-[11px] uppercase tracking-wider">Device Model</span>
                        <span className="font-bold text-slate-900 dark:text-white text-sm mt-1 block">
                          {formatDeviceName(activeRepair.deviceBrand, activeRepair.deviceModel).fullName}
                        </span>
                      </div>
                      <div className="p-3.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-700/80">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold block text-[11px] uppercase tracking-wider">Intake Method</span>
                        <span className="font-bold text-slate-900 dark:text-white text-sm mt-1 block">
                          {isCourierDevice ? 'Courier Logistics Delivery' : 'Walk-in Counter Service'}
                        </span>
                      </div>
                      <div className="p-3.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-700/80">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold block text-[11px] uppercase tracking-wider">Intake Date</span>
                        <span className="font-bold text-slate-900 dark:text-white text-sm mt-1 block">
                          {formatNepalDateOnly(activeRepair.createdAt) || 'Recorded'}
                        </span>
                      </div>
                    </div>

                    {activeRepair.problemDescription && (
                      <div className="p-3.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-700/80 space-y-1">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold block text-[11px] uppercase tracking-wider">Reported Issue / Fault</span>
                        <p className="font-medium text-slate-800 dark:text-slate-200 text-xs sm:text-sm leading-relaxed">
                          {activeRepair.problemDescription}
                        </p>
                      </div>
                    )}

                    {activeRepair.conditionNotes && (
                      <div className="p-3.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-700/80 space-y-1">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold block text-[11px] uppercase tracking-wider">Physical Condition Notes</span>
                        <p className="font-medium text-slate-800 dark:text-slate-200 text-xs sm:text-sm leading-relaxed">
                          {activeRepair.conditionNotes}
                        </p>
                      </div>
                    )}

                    {activeRepair.accessoriesReceived && (
                      <div className="p-3.5 bg-slate-50 dark:bg-slate-800/80 rounded-xl border border-slate-100 dark:border-slate-700/80 space-y-1">
                        <span className="text-slate-500 dark:text-slate-400 font-semibold block text-[11px] uppercase tracking-wider">Accessories Received</span>
                        <p className="font-medium text-slate-800 dark:text-slate-200 text-xs sm:text-sm">
                          {activeRepair.accessoriesReceived}
                        </p>
                      </div>
                    )}

                    {activeRepair.returnCourierTrackingNumber && (
                      <div className="p-3.5 bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 rounded-xl space-y-1">
                        <div className="flex items-center gap-1.5 text-blue-900 dark:text-blue-300 font-bold text-xs">
                          <Truck className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400" />
                          <span>Return Courier Tracking</span>
                        </div>
                        <p className="text-xs text-blue-800 dark:text-blue-200 font-medium">
                          {activeRepair.returnCourierCompany || 'Courier'}:{' '}
                          <strong className="font-mono font-bold text-blue-950 dark:text-white">{activeRepair.returnCourierTrackingNumber}</strong>
                        </p>
                      </div>
                    )}
                  </CardContent>
                </Card>

                {/* Diagnostic Activity Trace */}
                <Card className="rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm bg-white dark:bg-slate-900 overflow-hidden w-full">
                  <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between bg-slate-50/70 dark:bg-slate-900/90">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-slate-900 dark:bg-slate-800 text-white flex items-center justify-center shadow-xs">
                        <History className="w-3.5 h-3.5 text-white" />
                      </div>
                      <div>
                        <h3 className="font-bold text-slate-900 dark:text-white text-sm">Diagnostic Activity Trace</h3>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">Chronological service log for your device</p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 animate-pulse" />
                      Live
                    </span>
                  </div>

                  <CardContent className="p-4 sm:p-6">
                    {(() => {
                      const rawLogs = activeRepair?.logs || trackingData?.logs || activeRepair?.repairLogs || [];
                      let repairLogs: any[] = sortChronologicalLogs(rawLogs);

                      if (!Array.isArray(repairLogs) || repairLogs.length === 0) {
                        repairLogs = [
                          {
                            id: `fallback-${activeRepair?.repairNumber || 'ticket'}`,
                            action: 'STATUS_UPDATED',
                            status: activeRepair?.status || 'RECEIVED',
                            notes: `Device registered in system with status: ${activeRepair?.status || 'RECEIVED'}.`,
                            createdAt: activeRepair?.createdAt,
                          },
                        ];
                      }

                      return (
                        <div className="relative pl-5 sm:pl-6 space-y-4 before:absolute before:left-[9px] sm:before:left-[11px] before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-700">
                          {repairLogs.map((log: any, idx: number) => {
                            const friendlyInfo = getCustomerFriendlyLogDetails(
                              log.action,
                              log.status,
                              log.notes || log.message,
                              currentStatusRaw
                            );
                            const itemTitle = log.title || friendlyInfo.title;
                            const itemDesc = log.notes || log.message || friendlyInfo.desc;
                            const itemStatusText = log.statusText || friendlyInfo.statusText;
                            const isLatest = idx === repairLogs.length - 1;
                            const nepalTimestamp = log.nepalTime || formatNepalDateTime(log.createdAt);

                            return (
                              <div key={log.id || idx} className="relative flex items-start group">
                                <div
                                  className={cn(
                                    'absolute -left-[23px] sm:-left-[27px] flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-full border-2 border-white dark:border-slate-900 shadow-2xs transition-all',
                                    itemStatusText === 'Completed'
                                      ? 'bg-emerald-600 text-white'
                                      : isLatest && itemStatusText === 'Active'
                                      ? 'bg-slate-900 dark:bg-blue-600 text-white ring-2 ring-slate-200 dark:ring-blue-900/50'
                                      : itemStatusText === 'Closed'
                                      ? 'bg-rose-600 text-white'
                                      : 'bg-slate-200 dark:bg-slate-700 text-slate-500 dark:text-slate-400'
                                  )}
                                >
                                  {itemStatusText === 'Completed' ? (
                                    <Check className="w-3 h-3 stroke-[2.5]" />
                                  ) : (
                                    <span
                                      className={cn(
                                        'w-1.5 h-1.5 rounded-full bg-current',
                                        isLatest && itemStatusText === 'Active' ? 'animate-pulse' : ''
                                      )}
                                    />
                                  )}
                                </div>

                                <div className="ml-2 sm:ml-3 flex-1 min-w-0 bg-slate-50/80 dark:bg-slate-800/80 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-xl p-3.5 sm:p-4 border border-slate-200/70 dark:border-slate-700/70 transition-colors">
                                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                                    <span className="text-xs font-bold text-slate-900 dark:text-white">{itemTitle}</span>
                                    <div className="flex items-center gap-2 flex-wrap">
                                      {nepalTimestamp && (
                                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                          {nepalTimestamp}
                                        </span>
                                      )}
                                      <Badge
                                        variant="outline"
                                        className={cn(
                                          'text-[10px] uppercase px-2 py-0.5 font-extrabold',
                                          itemStatusText === 'Completed'
                                            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                                            : itemStatusText === 'Active'
                                            ? 'bg-slate-900 dark:bg-blue-600 text-white border-slate-900 dark:border-blue-600'
                                            : itemStatusText === 'Closed'
                                            ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800'
                                            : 'bg-slate-50 dark:bg-slate-800 text-slate-500 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                                        )}
                                      >
                                        {itemStatusText}
                                      </Badge>
                                    </div>
                                  </div>
                                  <p className="text-xs text-slate-600 dark:text-slate-300 font-medium leading-relaxed break-words">
                                    {itemDesc}
                                  </p>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </CardContent>
                </Card>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Support Banner */}
          <div className="bg-slate-900 text-white rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-extrabold text-white">Need Help With Your Repair?</h3>
              <p className="text-xs text-slate-300 mt-0.5">
                Call MTS Reception on 015364307 for live updates and collection assistance.
              </p>
            </div>
            <a
              id="call-mts-reception-button"
              href="tel:015364307"
              aria-label="Call MTS Reception at 015364307"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs shadow-xs transition-colors shrink-0"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>Call MTS Reception (015364307)</span>
            </a>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
