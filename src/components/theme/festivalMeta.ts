import {
  Trees,
  Sun,
  Flame,
  Palette,
  Calendar,
  PartyPopper,
  MoonStar,
  CalendarHeart,
  Sunrise,
  type LucideIcon,
} from 'lucide-react';
import type { FestivalType } from '@/context/ThemeContext';

export interface FestivalBadgeMeta {
  label: string;
  icon: LucideIcon;
  badgeClassName: string;
}

const DEFAULT_FESTIVAL_META: FestivalBadgeMeta = {
  label: 'Festival Mode',
  icon: CalendarHeart,
  badgeClassName: 'bg-[var(--brand-soft)] text-[var(--brand)] border-transparent',
};

/**
 * Centralized festival icon, label, and semantic badge-token registry.
 * Shared across every user role dashboard header and festival indicator
 * using meaningful festival iconography instead of generic star/wand icons.
 */
export const FESTIVAL_BADGE_META: Record<FestivalType, FestivalBadgeMeta> = {
  christmas: {
    label: 'Christmas Festival',
    icon: Trees,
    badgeClassName: 'bg-[var(--ok-soft)] text-[var(--ok)] border-transparent',
  },
  dashain: {
    label: 'Dashain Festival',
    icon: Sun,
    badgeClassName: 'bg-[var(--warn-soft)] text-[var(--warn)] border-transparent',
  },
  tihar: {
    label: 'Tihar Festival',
    icon: Flame,
    badgeClassName: 'bg-[var(--warn-soft)] text-[var(--warn)] border-transparent',
  },
  holi: {
    label: 'Holi Festival',
    icon: Palette,
    badgeClassName: 'bg-[var(--brand-soft)] text-[var(--brand)] border-transparent',
  },
  'nepali-new-year': {
    label: 'Nepali New Year',
    icon: Calendar,
    badgeClassName: 'bg-[var(--ok-soft)] text-[var(--ok)] border-transparent',
  },
  'international-new-year': {
    label: 'New Year',
    icon: PartyPopper,
    badgeClassName: 'bg-[var(--brand-soft)] text-[var(--brand)] border-transparent',
  },
  chhath: {
    label: 'Chhath Puja',
    icon: Sunrise,
    badgeClassName: 'bg-[var(--warn-soft)] text-[var(--warn)] border-transparent',
  },
};

const EXTENDED_FESTIVAL_ICONS: Record<string, FestivalBadgeMeta> = {
  diwali: {
    label: 'Diwali Festival',
    icon: Flame,
    badgeClassName: 'bg-[var(--warn-soft)] text-[var(--warn)] border-transparent',
  },
  eid: {
    label: 'Eid Festival',
    icon: MoonStar,
    badgeClassName: 'bg-[var(--ok-soft)] text-[var(--ok)] border-transparent',
  },
};

/**
 * Resolves the centralized badge icon, label, and semantic color classes for any festival key.
 * Gracefully handles known aliases (`diwali`, `eid`, `new-year`, etc.) and unknown future festivals.
 */
export function getFestivalBadgeMeta(festivalId?: string | null): FestivalBadgeMeta {
  const key = (festivalId || '').trim().toLowerCase();
  if (!key) return DEFAULT_FESTIVAL_META;

  if (key in FESTIVAL_BADGE_META) {
    return FESTIVAL_BADGE_META[key as FestivalType];
  }
  if (key in EXTENDED_FESTIVAL_ICONS) {
    return EXTENDED_FESTIVAL_ICONS[key];
  }
  if (key.includes('christmas') || key.includes('xmas')) {
    return FESTIVAL_BADGE_META.christmas;
  }
  if (key.includes('tihar') || key.includes('diwali') || key.includes('deepawali')) {
    return EXTENDED_FESTIVAL_ICONS.diwali;
  }
  if (key.includes('dashain')) {
    return FESTIVAL_BADGE_META.dashain;
  }
  if (key.includes('holi')) {
    return FESTIVAL_BADGE_META.holi;
  }
  if (key.includes('eid')) {
    return EXTENDED_FESTIVAL_ICONS.eid;
  }
  if (key.includes('nepali') && key.includes('year')) {
    return FESTIVAL_BADGE_META['nepali-new-year'];
  }
  if (key.includes('new-year') || key.includes('new year')) {
    return FESTIVAL_BADGE_META['international-new-year'];
  }
  if (key.includes('chhath')) {
    return FESTIVAL_BADGE_META.chhath;
  }

  return {
    ...DEFAULT_FESTIVAL_META,
    label: `${key.replace(/-/g, ' ')} Festival`,
  };
}

export function getFestivalIcon(festivalId?: string | null): LucideIcon {
  return getFestivalBadgeMeta(festivalId).icon;
}
