import React from 'react';
import {
  Smartphone,
  Cpu,
  BatteryMedium,
  Camera,
  Volume2,
  Mic,
  Wifi,
  Power,
  Flashlight,
  Fingerprint,
  Vibrate,
  Zap,
  Droplets,
  SquareTerminal,
} from 'lucide-react';
import {
  FrontGlassIcon,
  VerticalLaserScanIcon,
  FlexCableIcon,
  ScreenGlitchIcon,
  BackGlassIcon,
} from '@/components/icons/RepairServiceIcons';
import type { RepairPriceItem } from '@/store/serviceCache';

export interface ServiceCategoryVisualInfo {
  icon: React.ElementType;
  name: string;
  bgClass: string;
  textClass: string;
  badgeClass: string;
  iconClass: string;
  gradientClass: string;
  cardHover: string;
}

/**
 * Category style & icon resolver shared between Services.tsx and RecommendedServicesSection.
 */
export function getCategoryInfo(
  categoryName: string,
  serviceName?: string
): ServiceCategoryVisualInfo {
  const norm = `${categoryName || ''} ${serviceName || ''}`.toLowerCase();

  // 1. Microphone Repair
  if (norm.includes('microphone') || /\bmic\b/.test(norm) || norm.includes('voice')) {
    return {
      icon: Mic,
      name: 'Microphone Repair',
      bgClass: 'bg-cyan-50 dark:bg-cyan-950/60',
      textClass: 'text-cyan-700 dark:text-cyan-300',
      badgeClass: 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border-cyan-200/80 dark:border-cyan-800/70',
      iconClass: 'text-cyan-600 dark:text-cyan-400',
      gradientClass: 'from-cyan-500/10 to-cyan-500/5',
      cardHover: 'hover:border-cyan-400 hover:shadow-cyan-100/40',
    };
  }

  // 2. Speaker & Audio (earpiece, ringer, loudspeaker)
  if (
    norm.includes('speaker') ||
    norm.includes('sound') ||
    norm.includes('audio') ||
    norm.includes('earpiece') ||
    norm.includes('ringer') ||
    norm.includes('buzzer')
  ) {
    return {
      icon: Volume2,
      name: 'Speaker & Audio',
      bgClass: 'bg-rose-50 dark:bg-rose-950/60',
      textClass: 'text-rose-700 dark:text-rose-300',
      badgeClass: 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border-rose-200/80 dark:border-rose-800/70',
      iconClass: 'text-rose-600 dark:text-rose-400',
      gradientClass: 'from-rose-500/10 to-rose-500/5',
      cardHover: 'hover:border-rose-400 hover:shadow-rose-100/40',
    };
  }

  // 3. Front Glass (OCA) / Outer Glass
  if (
    norm.includes('front glass') ||
    norm.includes('outer glass') ||
    /\boca\b/.test(norm) ||
    norm.includes('glass change') ||
    norm.includes('glass lamination')
  ) {
    return {
      icon: FrontGlassIcon,
      name: 'Front Glass (OCA)',
      bgClass: 'bg-teal-50 dark:bg-teal-950/60',
      textClass: 'text-teal-700 dark:text-teal-300',
      badgeClass: 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-200/80 dark:border-teal-800/70',
      iconClass: 'text-teal-600 dark:text-teal-400',
      gradientClass: 'from-teal-500/10 to-teal-500/5',
      cardHover: 'hover:border-teal-400 hover:shadow-teal-100/40',
    };
  }

  // 4. Laser Line Removal (Lining / Green line / Pink line)
  if (
    norm.includes('lining') ||
    norm.includes('laser') ||
    norm.includes('green line') ||
    norm.includes('pink line') ||
    norm.includes('white line') ||
    norm.includes('screen line')
  ) {
    return {
      icon: VerticalLaserScanIcon,
      name: 'Laser Line Removal',
      bgClass: 'bg-orange-50 dark:bg-orange-950/60',
      textClass: 'text-orange-700 dark:text-orange-300',
      badgeClass: 'bg-orange-50 dark:bg-orange-950/60 text-orange-700 dark:text-orange-300 border-orange-200/80 dark:border-orange-800/70',
      iconClass: 'text-orange-600 dark:text-orange-400',
      gradientClass: 'from-orange-500/10 to-orange-500/5',
      cardHover: 'hover:border-orange-400 hover:shadow-orange-100/40',
    };
  }

  // 5. Flex Cable Bonding & Replacement
  if (norm.includes('flex')) {
    return {
      icon: FlexCableIcon,
      name: 'Flex Cable Bonding',
      bgClass: 'bg-amber-50 dark:bg-amber-950/60',
      textClass: 'text-amber-700 dark:text-amber-300',
      badgeClass: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/70',
      iconClass: 'text-amber-600 dark:text-amber-400',
      gradientClass: 'from-amber-500/10 to-amber-500/5',
      cardHover: 'hover:border-amber-400 hover:shadow-amber-100/40',
    };
  }

  // 6. Green Screen / White Screen Recovery (WSOD / GSOD)
  if (
    norm.includes('green') ||
    norm.includes('white screen') ||
    norm.includes('wsod') ||
    norm.includes('gsod')
  ) {
    return {
      icon: ScreenGlitchIcon,
      name: 'WSOD Screen Recovery',
      bgClass: 'bg-emerald-50 dark:bg-emerald-950/60',
      textClass: 'text-emerald-700 dark:text-emerald-300',
      badgeClass: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/70',
      iconClass: 'text-emerald-600 dark:text-emerald-400',
      gradientClass: 'from-emerald-500/10 to-emerald-500/5',
      cardHover: 'hover:border-emerald-400 hover:shadow-emerald-100/40',
    };
  }

  // 7. Display / Screen Replacement (AMOLED, OLED, LCD, Compatible Screen)
  if (
    norm.includes('display') ||
    norm.includes('screen') ||
    /\boled\b/.test(norm) ||
    norm.includes('amoled') ||
    /\blcd\b/.test(norm) ||
    (norm.includes('touch') && !norm.includes('touch id'))
  ) {
    return {
      icon: Smartphone,
      name: 'Display Replacement',
      bgClass: 'bg-blue-50 dark:bg-blue-950/60',
      textClass: 'text-blue-700 dark:text-blue-300',
      badgeClass: 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-200/80 dark:border-blue-800/70',
      iconClass: 'text-blue-600 dark:text-blue-400',
      gradientClass: 'from-blue-500/10 to-blue-500/5',
      cardHover: 'hover:border-blue-400 hover:shadow-blue-100/40',
    };
  }

  // 8. Battery Replacement
  if (
    norm.includes('battery') ||
    norm.includes('drain') ||
    /\bbatt\b/.test(norm) ||
    norm.includes('backup') ||
    /\bcell\b/.test(norm)
  ) {
    return {
      icon: BatteryMedium,
      name: 'Battery Replacement',
      bgClass: 'bg-lime-50 dark:bg-lime-950/60',
      textClass: 'text-lime-700 dark:text-lime-300',
      badgeClass: 'bg-lime-50 dark:bg-lime-950/60 text-lime-700 dark:text-lime-300 border-lime-200/80 dark:border-lime-800/70',
      iconClass: 'text-lime-700 dark:text-lime-400',
      gradientClass: 'from-lime-500/10 to-lime-500/5',
      cardHover: 'hover:border-lime-400 hover:shadow-lime-100/40',
    };
  }

  // 9. Charging Port & Pin (Type-C, Lightning, USB)
  if (
    norm.includes('charging') ||
    norm.includes('charge') ||
    /\bport\b/.test(norm) ||
    /\busb\b/.test(norm) ||
    /\bpin\b/.test(norm) ||
    norm.includes('type-c') ||
    norm.includes('socket')
  ) {
    return {
      icon: Zap,
      name: 'Charging Port & Pin',
      bgClass: 'bg-indigo-50 dark:bg-indigo-950/60',
      textClass: 'text-indigo-700 dark:text-indigo-300',
      badgeClass: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200/80 dark:border-indigo-800/70',
      iconClass: 'text-indigo-600 dark:text-indigo-400',
      gradientClass: 'from-indigo-500/10 to-indigo-500/5',
      cardHover: 'hover:border-indigo-400 hover:shadow-indigo-100/40',
    };
  }

  // 10. Camera Module & Lens
  if (
    norm.includes('camera') ||
    norm.includes('lens') ||
    norm.includes('sensor') ||
    /\bcam\b/.test(norm) ||
    norm.includes('webcam') ||
    norm.includes('visor')
  ) {
    return {
      icon: Camera,
      name: 'Camera & Lens',
      bgClass: 'bg-purple-50 dark:bg-purple-950/60',
      textClass: 'text-purple-700 dark:text-purple-300',
      badgeClass: 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border-purple-200/80 dark:border-purple-800/70',
      iconClass: 'text-purple-600 dark:text-purple-400',
      gradientClass: 'from-purple-500/10 to-purple-500/5',
      cardHover: 'hover:border-purple-400 hover:shadow-purple-100/40',
    };
  }

  // 11. Motherboard & IC Micro-Soldering (CPU, Short circuit, Power IC)
  if (
    /\bic\b/.test(norm) ||
    norm.includes('motherboard') ||
    /\bboard\b/.test(norm) ||
    /\bchip\b/.test(norm) ||
    norm.includes('soldering') ||
    /\bcpu\b/.test(norm) ||
    /\blogic\b/.test(norm) ||
    /\bshort\b/.test(norm)
  ) {
    return {
      icon: Cpu,
      name: 'Motherboard & IC',
      bgClass: 'bg-violet-50 dark:bg-violet-950/60',
      textClass: 'text-violet-700 dark:text-violet-300',
      badgeClass: 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300 border-violet-200/80 dark:border-violet-800/70',
      iconClass: 'text-violet-600 dark:text-violet-400',
      gradientClass: 'from-violet-500/10 to-violet-500/5',
      cardHover: 'hover:border-violet-400 hover:shadow-violet-100/40',
    };
  }

  // 12. Back Glass & Panel (Rear housing, door, back cover)
  if (
    norm.includes('back glass') ||
    norm.includes('backglass') ||
    norm.includes('rear glass') ||
    norm.includes('back cover') ||
    norm.includes('back panel') ||
    /\b(back|panel|housing|body|cover|glyph)\b/.test(norm)
  ) {
    return {
      icon: BackGlassIcon,
      name: 'Back Glass & Panel',
      bgClass: 'bg-slate-100 dark:bg-slate-800/80',
      textClass: 'text-slate-700 dark:text-slate-300',
      badgeClass: 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/80',
      iconClass: 'text-slate-600 dark:text-slate-300',
      gradientClass: 'from-slate-500/10 to-slate-500/5',
      cardHover: 'hover:border-slate-400 hover:shadow-slate-100/40',
    };
  }

  // 13. Water Damage Revival (Ultrasonic deoxidation)
  if (
    norm.includes('water') ||
    norm.includes('liquid') ||
    norm.includes('corrosion') ||
    norm.includes('moisture') ||
    /\bwet\b/.test(norm) ||
    norm.includes('ultrasonic')
  ) {
    return {
      icon: Droplets,
      name: 'Water Damage Revival',
      bgClass: 'bg-sky-50 dark:bg-sky-950/60',
      textClass: 'text-sky-700 dark:text-sky-300',
      badgeClass: 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200/80 dark:border-sky-800/70',
      iconClass: 'text-sky-600 dark:text-sky-400',
      gradientClass: 'from-sky-500/10 to-sky-500/5',
      cardHover: 'hover:border-sky-400 hover:shadow-sky-100/40',
    };
  }

  // 14. Flashlight / Torch
  if (norm.includes('flashlight') || norm.includes('torch') || norm.includes('flash led')) {
    return {
      icon: Flashlight,
      name: 'Flashlight & Torch',
      bgClass: 'bg-amber-50 dark:bg-amber-950/60',
      textClass: 'text-amber-700 dark:text-amber-300',
      badgeClass: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/70',
      iconClass: 'text-amber-600 dark:text-amber-400',
      gradientClass: 'from-amber-500/10 to-amber-500/5',
      cardHover: 'hover:border-amber-400 hover:shadow-amber-100/40',
    };
  }

  // 15. Software & Firmware (Flashing, Bootloop, Unlock, OS)
  if (
    norm.includes('software') ||
    norm.includes('unlock') ||
    norm.includes('flash') ||
    norm.includes('bootloop') ||
    /\blogo\b/.test(norm) ||
    norm.includes('firmware') ||
    /\bios\b/.test(norm) ||
    norm.includes('android')
  ) {
    return {
      icon: SquareTerminal,
      name: 'Software & Flash',
      bgClass: 'bg-cyan-50 dark:bg-cyan-950/60',
      textClass: 'text-cyan-700 dark:text-cyan-300',
      badgeClass: 'bg-cyan-50 dark:bg-cyan-950/60 text-cyan-700 dark:text-cyan-300 border-cyan-200/80 dark:border-cyan-800/70',
      iconClass: 'text-cyan-600 dark:text-cyan-400',
      gradientClass: 'from-cyan-500/10 to-cyan-500/5',
      cardHover: 'hover:border-cyan-400 hover:shadow-cyan-100/40',
    };
  }

  // 16. Face ID / Fingerprint / Touch ID / Biometrics
  if (
    norm.includes('face id') ||
    norm.includes('fingerprint') ||
    norm.includes('touch id') ||
    norm.includes('biometric') ||
    norm.includes('truedepth')
  ) {
    return {
      icon: Fingerprint,
      name: 'Biometrics & Face ID',
      bgClass: 'bg-fuchsia-50 dark:bg-fuchsia-950/60',
      textClass: 'text-fuchsia-700 dark:text-fuchsia-300',
      badgeClass: 'bg-fuchsia-50 dark:bg-fuchsia-950/60 text-fuchsia-700 dark:text-fuchsia-300 border-fuchsia-200/80 dark:border-fuchsia-800/70',
      iconClass: 'text-fuchsia-600 dark:text-fuchsia-400',
      gradientClass: 'from-fuchsia-500/10 to-fuchsia-500/5',
      cardHover: 'hover:border-fuchsia-400 hover:shadow-fuchsia-100/40',
    };
  }

  // 17. Network & Signal
  if (
    norm.includes('network') ||
    norm.includes('signal') ||
    norm.includes('wifi') ||
    /\bsim\b/.test(norm) ||
    norm.includes('baseband') ||
    norm.includes('antenna') ||
    norm.includes('bluetooth')
  ) {
    return {
      icon: Wifi,
      name: 'Network & Signal',
      bgClass: 'bg-lime-50 dark:bg-lime-950/60',
      textClass: 'text-lime-700 dark:text-lime-300',
      badgeClass: 'bg-lime-50 dark:bg-lime-950/60 text-lime-700 dark:text-lime-300 border-lime-200/80 dark:border-lime-800/70',
      iconClass: 'text-lime-600 dark:text-lime-400',
      gradientClass: 'from-lime-500/10 to-lime-500/5',
      cardHover: 'hover:border-lime-400 hover:shadow-lime-100/40',
    };
  }

  // 18. Button & Keys
  if (
    norm.includes('button') ||
    norm.includes('power key') ||
    norm.includes('volume button') ||
    norm.includes('switch') ||
    /\bkey\b/.test(norm)
  ) {
    return {
      icon: Power,
      name: 'Button & Switch',
      bgClass: 'bg-yellow-50 dark:bg-yellow-950/60',
      textClass: 'text-yellow-700 dark:text-yellow-300',
      badgeClass: 'bg-yellow-50 dark:bg-yellow-950/60 text-yellow-700 dark:text-yellow-300 border-yellow-200/80 dark:border-yellow-800/70',
      iconClass: 'text-yellow-600 dark:text-yellow-400',
      gradientClass: 'from-yellow-500/10 to-yellow-500/5',
      cardHover: 'hover:border-yellow-400 hover:shadow-yellow-100/40',
    };
  }

  // 19. Vibration Motor / Taptic Engine
  if (
    norm.includes('vibrat') ||
    norm.includes('taptic') ||
    norm.includes('haptic') ||
    norm.includes('motor')
  ) {
    return {
      icon: Vibrate,
      name: 'Vibration Engine',
      bgClass: 'bg-emerald-50 dark:bg-emerald-950/60',
      textClass: 'text-emerald-700 dark:text-emerald-300',
      badgeClass: 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/80 dark:border-emerald-800/70',
      iconClass: 'text-emerald-600 dark:text-emerald-400',
      gradientClass: 'from-emerald-500/10 to-emerald-500/5',
      cardHover: 'hover:border-emerald-400 hover:shadow-emerald-100/40',
    };
  }

  // 20. Fallback LED indicator
  if (norm.includes('led')) {
    return {
      icon: Flashlight,
      name: 'Flashlight & Torch',
      bgClass: 'bg-amber-50 dark:bg-amber-950/60',
      textClass: 'text-amber-700 dark:text-amber-300',
      badgeClass: 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200/80 dark:border-amber-800/70',
      iconClass: 'text-amber-600 dark:text-amber-400',
      gradientClass: 'from-amber-500/10 to-amber-500/5',
      cardHover: 'hover:border-amber-400 hover:shadow-amber-100/40',
    };
  }

  // Safe Default Smartphone Hardware Service
  return {
    icon: Smartphone,
    name: categoryName || 'Smartphone Service',
    bgClass: 'bg-slate-50 dark:bg-slate-800/80',
    textClass: 'text-slate-700 dark:text-slate-300',
    badgeClass: 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300 border-slate-200/80 dark:border-slate-700/80',
    iconClass: 'text-slate-600 dark:text-slate-300',
    gradientClass: 'from-slate-500/10 to-slate-500/5',
    cardHover: 'hover:border-slate-300 dark:hover:border-slate-600 hover:shadow-slate-100/40',
  };
}

/**
 * Exact price badge presentation used by Services.tsx cards.
 */
export function renderServicePriceBadge(
  item: Pick<RepairPriceItem, 'price' | 'priceType' | 'originalPrice'>
): React.ReactNode {
  const hasDiscount = Boolean(
    item.originalPrice && item.originalPrice > item.price && item.price > 0
  );
  const discountPercent = hasDiscount
    ? Math.round(((item.originalPrice! - item.price) / item.originalPrice!) * 100)
    : 0;

  if (item.priceType === 'ON_INSPECTION') {
    return (
      <div className="flex flex-col min-w-0">
        <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-none mb-1">
          Estimate
        </span>
        <span className="text-xs sm:text-sm md:text-base font-extrabold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border border-amber-200/80 dark:border-amber-800/80 px-2 sm:px-2.5 py-0.5 rounded-lg inline-block w-fit whitespace-nowrap">
          On Inspection
        </span>
      </div>
    );
  }

  if (item.priceType === 'CONTACT_FOR_PRICE' || (!item.price && item.priceType !== 'FIXED')) {
    return (
      <div className="flex flex-col min-w-0">
        <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-none mb-1">
          Quotation
        </span>
        <span className="text-xs sm:text-sm md:text-base font-extrabold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-2 sm:px-2.5 py-0.5 rounded-lg inline-block w-fit whitespace-nowrap">
          Contact
        </span>
      </div>
    );
  }

  if (item.priceType === 'STARTING_FROM') {
    return (
      <div className="flex flex-col min-w-0">
        <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-none mb-1">
          Starting From
        </span>
        <div className="flex items-baseline gap-1.5 flex-wrap">
          <span className="text-sm sm:text-base md:text-lg font-black text-slate-950 dark:text-white tracking-tight whitespace-nowrap">
            NPR {item.price.toLocaleString()}
          </span>
          {hasDiscount && (
            <>
              <span className="text-xs sm:text-sm font-semibold text-slate-400 dark:text-slate-500 line-through whitespace-nowrap">
                NPR {item.originalPrice!.toLocaleString()}
              </span>
              <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/80 px-1.5 py-0.5 rounded whitespace-nowrap">
                -{discountPercent}%
              </span>
            </>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col min-w-0">
      <span className="text-[10px] sm:text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-none mb-1">
        Price
      </span>
      <div className="flex items-baseline gap-1.5 flex-wrap">
        <span className="text-sm sm:text-base md:text-lg font-black text-slate-950 dark:text-white tracking-tight whitespace-nowrap">
          NPR {item.price.toLocaleString()}
        </span>
        {hasDiscount && (
          <>
            <span className="text-xs sm:text-sm font-semibold text-slate-400 dark:text-slate-500 line-through whitespace-nowrap">
              NPR {item.originalPrice!.toLocaleString()}
            </span>
            <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/80 px-1.5 py-0.5 rounded whitespace-nowrap">
              -{discountPercent}%
            </span>
          </>
        )}
      </div>
    </div>
  );
}

/**
 * Selects a curated, category-diverse set of active repair services (default 4)
 * for Recommended Services sections without duplicating identical device/category pairs.
 */
export function selectFeaturedServices<
  T extends Pick<
    RepairPriceItem,
    'id' | 'brand' | 'model' | 'category' | 'serviceName' | 'price' | 'priceType' | 'status' | 'rating'
  >
>(items: T[], limit = 4): T[] {
  const active = (items || []).filter((item) => !item.status || item.status === 'ACTIVE');
  if (active.length <= limit) return active;

  const scoreItem = (item: T): number => {
    let score = 0;
    const text = `${item.serviceName || ''} ${item.category || ''} ${item.model || ''}`.toLowerCase();
    if (item.price > 0) score += 20;
    if (text.includes('original') || text.includes('genuine')) score += 15;
    if (text.includes('copy') || text.includes('compatible')) score -= 12;
    if (item.rating && item.rating > 0) score += item.rating * 4;
    if (text.includes('display')) score += 8;
    if (text.includes('battery')) score += 6;
    if (text.includes('camera') || text.includes('back glass')) score += 5;
    if (text.includes('iphone 15') || text.includes('iphone 14') || text.includes('s23') || text.includes('s24')) score += 6;
    return score;
  };

  const ranked = [...active].sort((a, b) => scoreItem(b) - scoreItem(a));
  const selected: T[] = [];
  const usedIds = new Set<string>();
  const usedCategoryGroups = new Set<string>();
  const usedDeviceKeys = new Set<string>();

  // Pass 1: pick distinct category styles + distinct devices
  for (const item of ranked) {
    if (selected.length >= limit) break;
    const catKey = getCategoryInfo(item.category, item.serviceName).name;
    const devKey = `${item.brand} ${item.model}`.toLowerCase().trim();
    if (!usedCategoryGroups.has(catKey) && !usedDeviceKeys.has(devKey)) {
      selected.push(item);
      usedIds.add(item.id);
      usedCategoryGroups.add(catKey);
      usedDeviceKeys.add(devKey);
    }
  }

  // Pass 2: fill any remaining slots with distinct categories
  if (selected.length < limit) {
    for (const item of ranked) {
      if (selected.length >= limit) break;
      if (usedIds.has(item.id)) continue;
      const catKey = getCategoryInfo(item.category, item.serviceName).name;
      if (!usedCategoryGroups.has(catKey)) {
        selected.push(item);
        usedIds.add(item.id);
        usedCategoryGroups.add(catKey);
      }
    }
  }

  // Pass 3: fill remaining slots if catalog has few categories
  if (selected.length < limit) {
    for (const item of ranked) {
      if (selected.length >= limit) break;
      if (!usedIds.has(item.id)) {
        selected.push(item);
        usedIds.add(item.id);
      }
    }
  }

  return selected;
}
