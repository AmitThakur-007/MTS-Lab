import React from 'react';
import {
  Flame,
  Zap,
  Clock,
  ShieldCheck,
  Smartphone,
  Tablet,
  Laptop,
  Tv,
  HelpCircle,
  LucideIcon
} from 'lucide-react';

export type DeviceCategory = 'ALL' | 'IPHONE' | 'SMARTPHONE' | 'IPAD' | 'TABLET' | 'LAPTOP' | 'TV';

export interface DeviceCategoryOption {
  key: DeviceCategory;
  label: string;
  icon: LucideIcon;
  badgeClass: string;
}

export const DEVICE_CATEGORIES: DeviceCategoryOption[] = [
  { key: 'ALL', label: 'All Devices', icon: HelpCircle, badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)]' },
  { key: 'IPHONE', label: 'iPhones', icon: Smartphone, badgeClass: 'bg-[var(--brand-soft)] text-[var(--brand)] border border-[var(--line)]' },
  { key: 'SMARTPHONE', label: 'Smartphones', icon: Smartphone, badgeClass: 'bg-[var(--info-soft)] text-[var(--info)] border border-[var(--line)]' },
  { key: 'IPAD', label: 'iPads', icon: Tablet, badgeClass: 'bg-[var(--brand-soft)] text-[var(--brand)] border border-[var(--line)]' },
  { key: 'TABLET', label: 'Tablets', icon: Tablet, badgeClass: 'bg-[var(--info-soft)] text-[var(--info)] border border-[var(--line)]' },
  { key: 'LAPTOP', label: 'Laptops', icon: Laptop, badgeClass: 'bg-[var(--ok-soft)] text-[var(--ok)] border border-[var(--line)]' },
  { key: 'TV', label: 'Smart TVs', icon: Tv, badgeClass: 'bg-[var(--warn-soft)] text-[var(--warn)] border border-[var(--line)]' },
];

/**
 * Detects device category from brand, model, and category fields
 */
export function detectDeviceCategory(repair: {
  deviceBrand?: string;
  deviceModel?: string;
  deviceType?: string;
  category?: string;
}): 'IPHONE' | 'SMARTPHONE' | 'IPAD' | 'TABLET' | 'LAPTOP' | 'TV' {
  const brand = (repair.deviceBrand || '').toLowerCase();
  const model = (repair.deviceModel || '').toLowerCase();
  const type = (repair.deviceType || repair.category || '').toLowerCase();

  // TV Check
  if (
    type.includes('tv') ||
    model.includes('tv') ||
    model.includes('television') ||
    model.includes('bravia') ||
    model.includes('oled') ||
    model.includes('qled') ||
    model.includes('smart tv') ||
    model.includes('led')
  ) {
    return 'TV';
  }

  // Laptop Check
  if (
    type.includes('laptop') ||
    model.includes('macbook') ||
    model.includes('laptop') ||
    model.includes('thinkpad') ||
    model.includes('notebook') ||
    model.includes('zenbook') ||
    model.includes('pavilion') ||
    model.includes('ideapad') ||
    model.includes('dell xps')
  ) {
    return 'LAPTOP';
  }

  // iPad Check
  if (model.includes('ipad') || type.includes('ipad')) {
    return 'IPAD';
  }

  // Tablet Check
  if (
    type.includes('tablet') ||
    model.includes('tab') ||
    model.includes('galaxy tab') ||
    model.includes('pad')
  ) {
    return 'TABLET';
  }

  // iPhone Check
  if (brand.includes('apple') || brand.includes('iphone') || model.includes('iphone')) {
    return 'IPHONE';
  }

  // Default Smartphone
  return 'SMARTPHONE';
}

export function getPriorityMeta(repair: any) {
  const priority = (repair.priority || '').toUpperCase();
  const isUrgentFlag = repair.isUrgent === true;

  if (priority === 'URGENT' || isUrgentFlag) {
    return {
      tier: 'URGENT' as const,
      label: 'Urgent',
      badgeClass: 'bg-[var(--bad-soft)] text-[var(--bad)] border border-[var(--line)] font-semibold',
      cardBorder: 'border-[var(--line-strong)]',
      headerBg: 'bg-[var(--bad-soft)]',
      icon: Flame,
      iconColor: 'text-[var(--bad)]',
      tagColor: 'text-[var(--bad)]',
      indicatorText: 'Urgent'
    };
  }

  switch (priority) {
    case 'HIGH':
      return {
        tier: 'HIGH' as const,
        label: 'High',
        badgeClass: 'bg-[var(--warn-soft)] text-[var(--warn)] border border-[var(--line)] font-semibold',
        cardBorder: 'border-[var(--line-strong)]',
        headerBg: 'bg-[var(--warn-soft)]',
        icon: Zap,
        iconColor: 'text-[var(--warn)]',
        tagColor: 'text-[var(--warn)]',
        indicatorText: 'High'
      };
    case 'MEDIUM':
      return {
        tier: 'MEDIUM' as const,
        label: 'Medium',
        badgeClass: 'bg-[var(--info-soft)] text-[var(--info)] border border-[var(--line)] font-semibold',
        cardBorder: 'border-[var(--line)]',
        headerBg: 'bg-[var(--info-soft)]',
        icon: Clock,
        iconColor: 'text-[var(--info)]',
        tagColor: 'text-[var(--info)]',
        indicatorText: 'Medium'
      };
    default:
      return {
        tier: 'NORMAL' as const,
        label: 'Normal',
        badgeClass: 'bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)] font-medium',
        cardBorder: 'border-[var(--line)] hover:border-[var(--line-strong)]',
        headerBg: 'bg-transparent',
        icon: ShieldCheck,
        iconColor: 'text-[var(--ink-2)]',
        tagColor: 'text-[var(--ink-2)]',
        indicatorText: 'Normal'
      };
  }
}

export const STATUS_STYLES: Record<string, { label: string; badge: string }> = {
  PENDING: { label: 'Pending Intake', badge: 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--line)]' },
  DIAGNOSING: { label: 'Diagnosing', badge: 'bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--line)]' },
  IN_PROCESS: { label: 'In Progress', badge: 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--line)]' },
  IN_PROGRESS: { label: 'In Progress', badge: 'bg-[var(--info-soft)] text-[var(--info)] border-[var(--line)]' },
  WAITING_FOR_PARTS: { label: 'Waiting for Parts', badge: 'bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--line)]' },
  TESTING: { label: 'Testing / QA', badge: 'bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--line)]' },
  REPAIRED: { label: 'Repaired', badge: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--line)]' },
  REPROBLEM_FIXED: { label: 'Re-problem Fixed', badge: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--line)]' },
  CANNOT_REPAIR: { label: 'Cannot Repair', badge: 'bg-[var(--bad-soft)] text-[var(--bad)] border-[var(--line)]' },
  READY_FOR_PICKUP: { label: 'Ready for Pickup', badge: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--line)]' },
  DELIVERED: { label: 'Delivered', badge: 'bg-[var(--ok-soft)] text-[var(--ok)] border-[var(--line)]' },
  CANCELLED: { label: 'Cancelled', badge: 'bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]' }
};

export const TECHNICIAN_ALLOWED_STATUSES = [
  { value: 'PENDING', label: 'Pending Intake', desc: 'Device in intake queue awaiting initial technical inspection' },
  { value: 'DIAGNOSING', label: 'Diagnosing', desc: 'Currently performing hardware multimeter & software diagnostic tests' },
  { value: 'IN_PROCESS', label: 'In Progress (Bench Active)', desc: 'Active hardware repair, screen replacement, or logic board work' },
  { value: 'WAITING_FOR_PARTS', label: 'Waiting for Parts', desc: 'Paused pending arrival of specialized replacement component' },
  { value: 'TESTING', label: 'Testing / Quality Assurance', desc: 'Repair completed, running functional and stress tests' },
  { value: 'REPAIRED', label: 'Repaired (Bench Complete)', desc: 'Successfully repaired, ready for front desk pickup QA' },
  { value: 'REPROBLEM_FIXED', label: 'Re-problem Fixed', desc: 'Warranty re-service successfully resolved and tested' },
  { value: 'CANNOT_REPAIR', label: 'Cannot Repair (BER)', desc: 'Beyond economic or physical repair (e.g. unfixable SoC/board fracture)' }
];
