import { NEPAL_TIMEZONE, NPT_OFFSET_MS } from '@/lib/nepalDate';

export type BannerLifecycleStatus =
  | 'DRAFT'
  | 'SCHEDULED'
  | 'ACTIVE'
  | 'EXPIRED'
  | 'INACTIVE';

export type BannerObjectFit = 'cover' | 'contain';

export type BannerObjectPosition =
  | 'center'
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'custom';

export type BannerAspectRatioPreset =
  | 'auto'
  | '16/5'
  | '21/9'
  | '16/9'
  | '2/1'
  | '4/3'
  | '3/4'
  | '4/5'
  | '9/16'
  | '1/1';

export type BannerTextAlignment = 'left' | 'center' | 'right';
export type BannerContentPosition = 'left' | 'center' | 'right';
export type BannerOverlayStrength = 'none' | 'subtle' | 'medium' | 'strong';
export type SlideshowTransitionStyle = 'fade' | 'slide' | 'none';

export interface BannerViewportImageConfig {
  width: string;
  height: string;
  aspectRatio: BannerAspectRatioPreset;
  maxWidth: string;
  maxHeight: string;
  objectFit: BannerObjectFit;
  objectPosition: BannerObjectPosition;
  focalX: number; // 0..100 (%)
  focalY: number; // 0..100 (%)
}

export interface BannerImageMeta {
  width?: number | null;
  height?: number | null;
  bytes?: number | null;
  format?: string | null;
  mimeType?: string | null;
  altText?: string | null;
  storageProvider?: 'CLOUDINARY' | 'LOCAL_STORAGE' | null;
  publicId?: string | null;
}

export interface BannerCategoryRecord {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string;
  isActive: boolean;
  displayOrder: number;
  bannerCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface SlideshowTimingSettings {
  autoplayEnabled: boolean;
  slideDurationSeconds: number;
  transitionStyle: SlideshowTransitionStyle;
  transitionDurationMs: number;
  pauseOnHover: boolean;
  pauseOnFocus: boolean;
  showControls: boolean;
  showIndicators: boolean;
  loop: boolean;
  updatedAt: string;
  updatedByName?: string | null;
}

export interface PromotionalBannerRecord {
  id: string;
  eyebrowLabel: string | null;
  title: string;
  subtitle: string | null;
  promotionalDescription: string | null;
  ctaText: string | null;
  ctaUrl: string | null;
  ctaOpenInNewTab: boolean;
  categoryId: string | null;
  categoryName: string;
  desktopImageUrl: string;
  desktopImageMeta: BannerImageMeta;
  mobileImageUrl: string | null;
  mobileImageMeta: BannerImageMeta;
  desktopConfig: BannerViewportImageConfig;
  mobileConfig: BannerViewportImageConfig;
  overlayStrength: BannerOverlayStrength;
  textAlign: BannerTextAlignment;
  contentPosition: BannerContentPosition;
  themeColor: string;
  featureTags: string[];
  displayOrder: number;
  isPublished: boolean;
  isActive: boolean;
  lifecycleStatus: BannerLifecycleStatus;
  scheduleStartAt: string | null;
  scheduleEndAt: string | null;
  createdById: string | null;
  createdByName: string | null;
  updatedById: string | null;
  updatedByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PromotionalBannerStats {
  total: number;
  active: number;
  scheduled: number;
  draft: number;
  expired: number;
  inactive: number;
}

export const RECOMMENDED_BANNER_DIMENSIONS = {
  desktop: {
    width: 1920,
    height: 600,
    label: '1920 × 600 px',
    aspectLabel: '16:5',
  },
  tablet: {
    width: 1024,
    height: 500,
    label: '1024 × 500 px',
    aspectLabel: '~2:1',
  },
  mobile: {
    width: 750,
    height: 1000,
    label: '750 × 1000 px',
    aspectLabel: '3:4',
  },
} as const;

export const MAX_BANNER_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB

export const SLIDESHOW_DURATION_PRESETS = [3, 5, 7, 10, 15] as const;

export const DEFAULT_DESKTOP_IMAGE_CONFIG: BannerViewportImageConfig = {
  width: '100%',
  height: '420px',
  aspectRatio: '16/5',
  maxWidth: '100%',
  maxHeight: '560px',
  objectFit: 'cover',
  objectPosition: 'center',
  focalX: 50,
  focalY: 50,
};

export const DEFAULT_MOBILE_IMAGE_CONFIG: BannerViewportImageConfig = {
  width: '100%',
  height: '440px',
  aspectRatio: '3/4',
  maxWidth: '100%',
  maxHeight: '540px',
  objectFit: 'cover',
  objectPosition: 'center',
  focalX: 50,
  focalY: 50,
};

export const DEFAULT_SLIDESHOW_TIMING_SETTINGS: SlideshowTimingSettings = {
  autoplayEnabled: true,
  slideDurationSeconds: 5,
  transitionStyle: 'fade',
  transitionDurationMs: 500,
  pauseOnHover: true,
  pauseOnFocus: true,
  showControls: true,
  showIndicators: true,
  loop: true,
  updatedAt: '2026-01-01T00:00:00.000Z',
  updatedByName: 'System',
};

export const DEFAULT_BANNER_CATEGORY_SEEDS: Array<{
  id: string;
  name: string;
  slug: string;
  description: string;
  color: string;
  displayOrder: number;
}> = [
  {
    id: 'cat-iphone-repair',
    name: 'iPhone Repair',
    slug: 'iphone-repair',
    description: 'Promotions for Apple iPhone screen, housing, and logic board services',
    color: '#6366F1',
    displayOrder: 1,
  },
  {
    id: 'cat-samsung-repair',
    name: 'Samsung Repair',
    slug: 'samsung-repair',
    description: 'Promotions for Samsung Galaxy OLED, Fold, and Ultra devices',
    color: '#2563EB',
    displayOrder: 2,
  },
  {
    id: 'cat-display-replacement',
    name: 'Display Replacement',
    slug: 'display-replacement',
    description: 'Factory-grade OLED, AMOLED, and front glass refurbishment campaigns',
    color: '#059669',
    displayOrder: 3,
  },
  {
    id: 'cat-back-panel-replacement',
    name: 'Back Panel Replacement',
    slug: 'back-panel-replacement',
    description: 'Laser-calibrated rear glass and frame restoration offers',
    color: '#0D9488',
    displayOrder: 4,
  },
  {
    id: 'cat-battery-replacement',
    name: 'Battery Replacement',
    slug: 'battery-replacement',
    description: 'High-capacity warranty-backed battery replacement campaigns',
    color: '#D97706',
    displayOrder: 5,
  },
  {
    id: 'cat-smartphone-accessories',
    name: 'Smartphone Accessories',
    slug: 'smartphone-accessories',
    description: 'Featured chargers, cables, cases, and tempered glass bundles',
    color: '#8B5CF6',
    displayOrder: 6,
  },
  {
    id: 'cat-special-promotions',
    name: 'Special Promotions',
    slug: 'special-promotions',
    description: 'Seasonal offers, festive campaigns, and limited-time repair discounts',
    color: '#E11D48',
    displayOrder: 7,
  },
  {
    id: 'cat-general-announcements',
    name: 'General Announcements',
    slug: 'general-announcements',
    description: 'Lab hours, turnaround updates, and customer service notices',
    color: '#475569',
    displayOrder: 8,
  },
];

export function sanitizeBannerText(value: unknown, maxLength = 2000): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeOptionalBannerText(value: unknown, maxLength = 2000): string | null {
  const cleaned = sanitizeBannerText(value, maxLength);
  return cleaned ? cleaned : null;
}

export function slugifyBannerCategory(value: string): string {
  return String(value || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

/**
 * Validates and sanitizes CTA destination URLs.
 * Allows relative application paths (starting with '/' but not '//') or HTTP/HTTPS URLs.
 * Rejects javascript:, data:, vbscript:, file:, etc.
 */
export function sanitizeBannerCtaUrl(rawUrl: unknown): string | null {
  if (rawUrl === null || rawUrl === undefined) return null;
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return null;
  if (trimmed.length > 1000) return null;

  // Reject control characters or whitespace inside scheme
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) return null;

  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isValidBannerImageUrl(url: unknown): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 1500) return false;
  if (
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/images/')
  ) {
    return !trimmed.includes('..');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function normalizeViewportImageConfig(
  raw: any,
  defaults: BannerViewportImageConfig
): BannerViewportImageConfig {
  const validFits = new Set<BannerObjectFit>(['cover', 'contain']);
  const validPositions = new Set<BannerObjectPosition>([
    'center',
    'top',
    'bottom',
    'left',
    'right',
    'custom',
  ]);
  const validAspects = new Set<BannerAspectRatioPreset>([
    'auto',
    '16/5',
    '21/9',
    '16/9',
    '2/1',
    '4/3',
    '3/4',
    '4/5',
    '9/16',
    '1/1',
  ]);

  const cleanCssDim = (val: unknown, fallback: string) => {
    const str = sanitizeBannerText(val, 24);
    if (!str) return fallback;
    if (/^(auto|100%|\d{1,4}(px|%|rem|vh|vw))$/i.test(str)) {
      return str;
    }
    return fallback;
  };

  const clampPct = (val: unknown, fallback: number) => {
    const n = Number(val);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(100, Math.max(0, Math.round(n)));
  };

  const fit = String(raw?.objectFit || '').toLowerCase() as BannerObjectFit;
  const pos = String(raw?.objectPosition || '').toLowerCase() as BannerObjectPosition;
  const aspect = String(raw?.aspectRatio || '') as BannerAspectRatioPreset;

  return {
    width: cleanCssDim(raw?.width, defaults.width),
    height: cleanCssDim(raw?.height, defaults.height),
    aspectRatio: validAspects.has(aspect) ? aspect : defaults.aspectRatio,
    maxWidth: cleanCssDim(raw?.maxWidth, defaults.maxWidth),
    maxHeight: cleanCssDim(raw?.maxHeight, defaults.maxHeight),
    objectFit: validFits.has(fit) ? fit : defaults.objectFit,
    objectPosition: validPositions.has(pos) ? pos : defaults.objectPosition,
    focalX: clampPct(raw?.focalX, defaults.focalX),
    focalY: clampPct(raw?.focalY, defaults.focalY),
  };
}

export function buildBannerObjectPositionCss(config: BannerViewportImageConfig): string {
  switch (config.objectPosition) {
    case 'top':
      return 'center top';
    case 'bottom':
      return 'center bottom';
    case 'left':
      return 'left center';
    case 'right':
      return 'right center';
    case 'custom':
      return `${config.focalX}% ${config.focalY}%`;
    case 'center':
    default:
      return 'center center';
  }
}

/**
 * Parses a Kathmandu (Asia/Kathmandu, UTC+05:45) date ("YYYY-MM-DD") and optional time ("HH:mm")
 * into a deterministic UTC ISO timestamp, regardless of host/browser timezone.
 */
export function parseKathmanduDateTimeToIso(
  dateStr?: string | null,
  timeStr?: string | null,
  defaultTime: '00:00' | '23:59' = '00:00'
): { iso: string | null; error?: string } {
  const cleanDate = sanitizeBannerText(dateStr, 20);
  if (!cleanDate) {
    return { iso: null };
  }

  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(cleanDate);
  if (!dateMatch) {
    return { iso: null, error: 'Date must be formatted as YYYY-MM-DD.' };
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return { iso: null, error: 'Calendar date is out of range.' };
  }

  // Validate real calendar date (e.g. reject Feb 30)
  const checkUtc = new Date(Date.UTC(year, month - 1, day));
  if (
    checkUtc.getUTCFullYear() !== year ||
    checkUtc.getUTCMonth() !== month - 1 ||
    checkUtc.getUTCDate() !== day
  ) {
    return { iso: null, error: 'Invalid calendar date.' };
  }

  const cleanTime = sanitizeBannerText(timeStr, 10) || defaultTime;
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(cleanTime);
  if (!timeMatch) {
    return { iso: null, error: 'Time must be formatted as HH:mm.' };
  }

  const hours = Number(timeMatch[1]);
  const minutes = Number(timeMatch[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) {
    return { iso: null, error: 'Time hours/minutes are out of range.' };
  }

  const seconds = cleanTime === '23:59' && defaultTime === '23:59' && !timeStr ? 59 : 0;
  const utcMs = Date.UTC(year, month - 1, day, hours, minutes, seconds, 0) - NPT_OFFSET_MS;
  return { iso: new Date(utcMs).toISOString() };
}

/**
 * Converts a UTC ISO timestamp to Asia/Kathmandu date ("YYYY-MM-DD") & time ("HH:mm") parts
 * suitable for controlled <input type="date"> and <input type="time"> fields.
 */
export function isoToKathmanduDateAndTime(iso?: string | null): {
  date: string;
  time: string;
} {
  if (!iso) return { date: '', time: '' };
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return { date: '', time: '' };

  const nptDate = new Date(parsed.getTime() + NPT_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, '0');
  const y = nptDate.getUTCFullYear();
  const m = pad(nptDate.getUTCMonth() + 1);
  const d = pad(nptDate.getUTCDate());
  const hh = pad(nptDate.getUTCHours());
  const mm = pad(nptDate.getUTCMinutes());

  return {
    date: `${y}-${m}-${d}`,
    time: `${hh}:${mm}`,
  };
}

export function formatKathmanduDateTimeLabel(iso?: string | null): string {
  if (!iso) return 'Always / No limit';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Invalid date';
  try {
    const formatted = new Intl.DateTimeFormat('en-US', {
      timeZone: NEPAL_TIMEZONE,
      month: 'short',
      day: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d);
    return `${formatted} NPT`;
  } catch {
    return d.toISOString();
  }
}

/**
 * Computes authoritative banner lifecycle status using UTC instant comparison
 * against Asia/Kathmandu-normalized schedule boundaries.
 */
export function computeBannerLifecycleStatus(
  banner: Pick<
    PromotionalBannerRecord,
    'isPublished' | 'isActive' | 'scheduleStartAt' | 'scheduleEndAt'
  >,
  refDate: Date = new Date()
): BannerLifecycleStatus {
  if (!banner.isPublished) {
    return 'DRAFT';
  }
  if (!banner.isActive) {
    return 'INACTIVE';
  }

  const nowMs = refDate.getTime();
  if (banner.scheduleEndAt) {
    const endMs = new Date(banner.scheduleEndAt).getTime();
    if (!Number.isNaN(endMs) && nowMs >= endMs) {
      return 'EXPIRED';
    }
  }
  if (banner.scheduleStartAt) {
    const startMs = new Date(banner.scheduleStartAt).getTime();
    if (!Number.isNaN(startMs) && nowMs < startMs) {
      return 'SCHEDULED';
    }
  }

  return 'ACTIVE';
}

export function isPromotionalBannerPublicEligible(
  banner: Pick<
    PromotionalBannerRecord,
    'isPublished' | 'isActive' | 'scheduleStartAt' | 'scheduleEndAt' | 'desktopImageUrl'
  >,
  refDate: Date = new Date()
): boolean {
  if (!isValidBannerImageUrl(banner.desktopImageUrl)) return false;
  return computeBannerLifecycleStatus(banner, refDate) === 'ACTIVE';
}

export function computeBannerStats(
  banners: PromotionalBannerRecord[],
  refDate: Date = new Date()
): PromotionalBannerStats {
  const stats: PromotionalBannerStats = {
    total: banners.length,
    active: 0,
    scheduled: 0,
    draft: 0,
    expired: 0,
    inactive: 0,
  };

  for (const banner of banners) {
    const status = computeBannerLifecycleStatus(banner, refDate);
    if (status === 'ACTIVE') stats.active += 1;
    else if (status === 'SCHEDULED') stats.scheduled += 1;
    else if (status === 'DRAFT') stats.draft += 1;
    else if (status === 'EXPIRED') stats.expired += 1;
    else stats.inactive += 1;
  }

  return stats;
}

export function buildViewportDimensionAdvisories(
  viewport: 'desktop' | 'mobile',
  width?: number | null,
  height?: number | null
): string[] {
  if (!width || !height || width <= 0 || height <= 0) return [];
  const advisories: string[] = [];
  const ratio = width / height;

  if (viewport === 'desktop') {
    if (width < 1200) {
      advisories.push(
        `Uploaded image width (${width}px) is below recommended 1920px desktop width; it may appear slightly soft on large screens.`
      );
    }
    if (ratio < 1.6) {
      advisories.push(
        `Desktop banner framing works best with wide landscape imagery (recommended ${RECOMMENDED_BANNER_DIMENSIONS.desktop.label}).`
      );
    }
  } else {
    if (width < 480) {
      advisories.push(
        `Uploaded mobile width (${width}px) is compact; recommended smartphone banner size is ${RECOMMENDED_BANNER_DIMENSIONS.mobile.label}.`
      );
    }
    if (ratio > 1.35) {
      advisories.push(
        `Wide landscape images can crop tightly on portrait smartphones. Vertical or 3:4 framing (${RECOMMENDED_BANNER_DIMENSIONS.mobile.label}) fits best.`
      );
    }
  }

  return advisories;
}
