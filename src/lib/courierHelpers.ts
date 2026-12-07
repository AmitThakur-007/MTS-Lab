// src/lib/courierHelpers.ts
import { formatDeviceName } from './device';

export type CourierDirection = 'INCOMING' | 'OUTGOING';
export type CourierTabFilter = 'ALL' | 'INCOMING' | 'OUTGOING';

export const NCM_TRACKING_URL = 'https://portal.nepalcanmove.com/track/';
export const MTS_OFFICIAL_WEBSITE = 'https://www.mobiletechnologystation.com.np/';
export const MTS_OFFICIAL_PHONE = '+977-9869276668';

export const INCOMING_STATUS_OPTIONS = [
  { value: 'COURIER_REQUESTED', label: 'Courier Requested' },
  { value: 'PICKUP_SCHEDULED', label: 'Pickup Scheduled' },
  { value: 'PICKED_UP', label: 'Picked Up by Courier' },
  { value: 'IN_TRANSIT', label: 'In Transit to MTS Lab' },
  { value: 'RECEIVED_AT_LAB', label: 'Received at MTS Lab' },
  { value: 'CANCELLED', label: 'Cancelled' },
] as const;

export const OUTGOING_STATUS_OPTIONS = [
  { value: 'READY_FOR_DISPATCH', label: 'Ready for Dispatch' },
  { value: 'COURIER_BOOKED', label: 'Courier Booked' },
  { value: 'DISPATCHED', label: 'Dispatched via Courier' },
  { value: 'IN_TRANSIT', label: 'In Transit to Customer' },
  { value: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { value: 'DELIVERED', label: 'Delivered to Customer' },
  { value: 'RETURNED', label: 'Returned to Lab' },
  { value: 'CANCELLED', label: 'Cancelled' },
] as const;

export const ALL_STATUS_FILTER_OPTIONS = [
  { value: 'ALL', label: 'All Statuses' },
  { value: 'COURIER_REQUESTED', label: 'Courier Requested' },
  { value: 'PICKUP_SCHEDULED', label: 'Pickup Scheduled' },
  { value: 'PICKED_UP', label: 'Picked Up' },
  { value: 'IN_TRANSIT', label: 'In Transit' },
  { value: 'RECEIVED_AT_LAB', label: 'Received at Lab' },
  { value: 'READY_FOR_DISPATCH', label: 'Ready for Dispatch' },
  { value: 'COURIER_BOOKED', label: 'Courier Booked' },
  { value: 'DISPATCHED', label: 'Dispatched' },
  { value: 'OUT_FOR_DELIVERY', label: 'Out for Delivery' },
  { value: 'DELIVERED', label: 'Delivered' },
  { value: 'RETURNED', label: 'Returned' },
  { value: 'CANCELLED', label: 'Cancelled' },
] as const;

export const POPULAR_COURIERS = [
  'Nepal Can Move (NCM)',
  'Sundarban Courier',
  'Nepal Post (EMS)',
  'Gorkha Courier',
  'Pathao Logistics',
  'ShipXpress Nepal',
  'Air Cargo Nepal',
  'NMC Cargo & Logistics',
  'United Logistics',
  'FedEx / DHL Nepal',
  'Local Bus / Transporter',
  'Other Courier',
] as const;

export function isNepalCanMove(company: string = ''): boolean {
  const norm = (company || '').toLowerCase();
  return norm.includes('nepal can move') || norm.includes('ncm');
}

export function isRecordOutbound(shipment: any): boolean {
  if (!shipment) return false;
  const st = String(shipment.courierStatus || '').toUpperCase();
  return Boolean(
    shipment.isCourierOut ||
      shipment.isReturnCourierDispatched ||
      shipment.courierOutStatus ||
      st === 'COURIER_DISPATCHED'
  );
}

export function resolveDisplayDirection(
  shipment: any,
  activeTab: CourierTabFilter = 'ALL'
): CourierDirection {
  if (activeTab === 'INCOMING' && shipment?.isCourierIn) return 'INCOMING';
  if (activeTab === 'OUTGOING' && isRecordOutbound(shipment)) return 'OUTGOING';
  return isRecordOutbound(shipment) ? 'OUTGOING' : 'INCOMING';
}

export function normalizeStatusKey(raw: string): string {
  const s = String(raw || '').toUpperCase().trim();
  if (s === 'COURIER_DISPATCHED' || s === 'DISPATCHED_VIA_COURIER') return 'DISPATCHED';
  if (s === 'RECEIVED') return 'RECEIVED_AT_LAB';
  if (s === 'READY') return 'READY_FOR_DISPATCH';
  return s || 'RECEIVED_AT_LAB';
}

export function getShipmentEffectiveStatus(
  shipment: any,
  activeTab: CourierTabFilter = 'ALL'
): string {
  if (!shipment) return 'RECEIVED_AT_LAB';
  if (shipment.courierArchived || String(shipment.courierStatus || '').toUpperCase() === 'ARCHIVED') {
    return 'ARCHIVED';
  }
  const dir = resolveDisplayDirection(shipment, activeTab);
  const repairStatus = String(shipment.status || '').toUpperCase().trim();
  const courierStatus = String(shipment.courierStatus || '').toUpperCase().trim();

  if (dir === 'OUTGOING') {
    const out = String(shipment.courierOutStatus || '').toUpperCase().trim();
    if (out) return normalizeStatusKey(out);
    if (courierStatus && courierStatus !== 'RECEIVED_AT_LAB') return normalizeStatusKey(courierStatus);
    if (repairStatus === 'DELIVERED') return 'DELIVERED';
    if (repairStatus === 'CANCELLED') return 'CANCELLED';
    return 'DISPATCHED';
  }

  const inn = String(shipment.courierInStatus || '').toUpperCase().trim();
  if (inn) return normalizeStatusKey(inn);
  if (courierStatus) return normalizeStatusKey(courierStatus);
  if (repairStatus === 'DELIVERED') return 'DELIVERED';
  if (repairStatus === 'CANCELLED') return 'CANCELLED';
  return 'RECEIVED_AT_LAB';
}

export function formatMilestoneLabel(status: string): string {
  return String(status || 'ACTIVE')
    .replace(/_/g, ' ')
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getStatusToneClasses(status: string): string {
  switch (normalizeStatusKey(status)) {
    case 'DELIVERED':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/80';
    case 'RECEIVED_AT_LAB':
      return 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/50 dark:text-cyan-300 dark:border-cyan-800/80';
    case 'DISPATCHED':
    case 'PICKED_UP':
    case 'COURIER_BOOKED':
      return 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/80';
    case 'IN_TRANSIT':
    case 'OUT_FOR_DELIVERY':
      return 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/80';
    case 'READY_FOR_DISPATCH':
    case 'PICKUP_SCHEDULED':
    case 'COURIER_REQUESTED':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/80';
    case 'RETURNED':
    case 'CANCELLED':
    case 'ARCHIVED':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/80';
    default:
      return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

export interface ShipmentViewFields {
  direction: CourierDirection;
  isOutbound: boolean;
  hasBothLegs: boolean;
  trackingNo: string;
  courierName: string;
  contactName: string;
  contactPhone: string;
  contactWhatsapp: string;
  district: string;
  address: string;
  status: string;
  charge: number | null;
  paymentStatus: string;
  activityDate: string | null;
}

export function getShipmentViewFields(
  shipment: any,
  activeTab: CourierTabFilter = 'ALL'
): ShipmentViewFields {
  const direction = resolveDisplayDirection(shipment, activeTab);
  const isOutbound = direction === 'OUTGOING';
  const hasBothLegs = Boolean(shipment?.isCourierIn && isRecordOutbound(shipment));

  const trackingNo = isOutbound
    ? shipment?.returnCourierTrackingNumber || shipment?.courierTrackingNumber || ''
    : shipment?.courierTrackingNumber || '';

  const courierName = isOutbound
    ? shipment?.returnCourierCompany || shipment?.courierCompany || ''
    : shipment?.courierCompany || '';

  const contactName = isOutbound
    ? shipment?.receiverName || shipment?.customerName || 'Customer'
    : shipment?.senderName || shipment?.customerName || 'Customer';

  const contactPhone = isOutbound
    ? shipment?.receiverPhone || shipment?.customerPhone || ''
    : shipment?.senderPhone || shipment?.customerPhone || '';

  const contactWhatsapp = isOutbound
    ? shipment?.receiverWhatsapp || shipment?.receiverPhone || shipment?.customerPhone || ''
    : shipment?.senderWhatsapp || shipment?.senderPhone || shipment?.customerPhone || '';

  const district = isOutbound
    ? shipment?.destinationDistrict || shipment?.customer?.district || 'Nepal'
    : shipment?.originDistrict || shipment?.customer?.district || 'Nepal';

  const address = isOutbound
    ? shipment?.destinationAddress || shipment?.customerAddress || shipment?.customer?.address || ''
    : shipment?.originAddress || shipment?.customerAddress || shipment?.customer?.address || '';

  const status = getShipmentEffectiveStatus(shipment, activeTab);

  const rawCharge = isOutbound ? shipment?.courierOutCharge : shipment?.courierInCharge;
  const charge =
    rawCharge !== null && rawCharge !== undefined && rawCharge !== '' && Number.isFinite(Number(rawCharge))
      ? Number(rawCharge)
      : null;

  const paymentStatus = String(
    (isOutbound ? shipment?.courierOutPaymentStatus : shipment?.courierInPaymentStatus) || 'UNPAID'
  ).toUpperCase();

  const activityDate = isOutbound
    ? shipment?.returnCourierDispatchDate || shipment?.returnCourierDispatchedAt || shipment?.createdAt || null
    : shipment?.courierReceivedDate || shipment?.courierDate || shipment?.createdAt || null;

  return {
    direction,
    isOutbound,
    hasBothLegs,
    trackingNo,
    courierName,
    contactName,
    contactPhone,
    contactWhatsapp,
    district,
    address,
    status,
    charge,
    paymentStatus,
    activityDate,
  };
}

export function buildWhatsAppTemplate(
  shipment: any,
  type: 'DISPATCH' | 'RECEIVED' | 'DELIVERED'
): string {
  const customerName =
    shipment?.receiverName || shipment?.customerName || shipment?.customer?.name || 'Valued Customer';
  const repairNo = shipment?.repairNumber || 'MTS-JOB';
  const isOut = isRecordOutbound(shipment);
  const trackingNo =
    (type === 'RECEIVED' && shipment?.courierTrackingNumber) ||
    (isOut ? shipment?.returnCourierTrackingNumber : shipment?.courierTrackingNumber) ||
    shipment?.returnCourierTrackingNumber ||
    shipment?.courierTrackingNumber ||
    'Pending';
  const courierPartner =
    (type === 'RECEIVED' && shipment?.courierCompany) ||
    (isOut ? shipment?.returnCourierCompany : shipment?.courierCompany) ||
    shipment?.returnCourierCompany ||
    shipment?.courierCompany ||
    'Courier Logistics';
  const deviceModel = formatDeviceName(shipment?.deviceBrand, shipment?.deviceModel).fullName;

  if (type === 'DISPATCH') {
    if (isNepalCanMove(courierPartner)) {
      return `Hello ${customerName},\n\nYour repaired device (${deviceModel}) under Repair Job #${repairNo} has been dispatched through Nepal Can Move.\n\nCourier: Nepal Can Move\nTracking ID: ${trackingNo}\n\nTrack with Nepal Can Move:\n${NCM_TRACKING_URL}\n\nTrack your repair through MTS Lab:\n${MTS_OFFICIAL_WEBSITE}track?repairNumber=${repairNo}\n\nSupport: ${MTS_OFFICIAL_PHONE}\n\nYou can use your tracking ID on the Nepal Can Move tracking page to check the courier status.\n\nThank you for choosing MTS Lab!`;
    }
    return `Hello ${customerName},\n\nYour repaired device (${deviceModel}) under Repair Job #${repairNo} has been dispatched via ${courierPartner}.\n\nCourier Tracking / AWB No: ${trackingNo}\n\nTrack your live service status anytime on our website:\n${MTS_OFFICIAL_WEBSITE}track?repairNumber=${repairNo}\n\nSupport: ${MTS_OFFICIAL_PHONE}\n\nThank you for choosing MTS Lab!`;
  }

  if (type === 'RECEIVED') {
    return `Hello ${customerName},\n\nWe have safely received your device (${deviceModel}) at MTS Lab via ${courierPartner} (AWB #${trackingNo}).\n\nRepair Ticket: #${repairNo}\nOur micro-engineers will initiate diagnosis and keep you updated.\n\nTrack progress: ${MTS_OFFICIAL_WEBSITE}track?repairNumber=${repairNo}\n\nSupport: ${MTS_OFFICIAL_PHONE}\n\n— MTS Lab Repair Management`;
  }

  return `Hello ${customerName},\n\nYour device (${deviceModel}) for Repair Job #${repairNo} has been delivered successfully.\n\nWe hope you are satisfied with our repair service. If you have any questions or need further assistance, please feel free to contact MTS Lab.\n\nThank you for trusting MTS Lab!`;
}
