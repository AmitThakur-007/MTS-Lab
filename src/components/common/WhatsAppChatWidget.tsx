import React, { useState, useRef, useEffect, useId, useCallback } from 'react';
import { flushSync } from 'react-dom';
import { useLocation } from 'react-router-dom';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import {
  X,
  MessageSquare,
  AlertCircle,
  ArrowUpRight,
  Check,
  SlidersHorizontal,
  RotateCcw,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import { useAppTheme } from '@/context/ThemeContext';
import { getMtsLabOpenStatus, OPERATING_HOURS } from '@/lib/businessHours';
import { Tooltip } from '@/components/ui/tooltip';
import {
  BOTTOM_NAV_HEIGHT_EVENT,
  DEFAULT_BOTTOM_NAV_HEIGHT_PX,
  type BottomNavVisibilityDetail,
} from '@/components/common/MobileBottomNav';

export const MTS_WHATSAPP_PHONE = '9779869276668';
export const MTS_WHATSAPP_DISPLAY = '+977 9869276668';
export const MTS_WHATSAPP_BASE_URL = `https://wa.me/${MTS_WHATSAPP_PHONE}`;
export const WHATSAPP_POSITION_STORAGE_KEY = 'mtslab-whatsapp-position';

export type FloatingPosition =
  | 'top-left'
  | 'top-right'
  | 'middle-left'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-right';

export const DEFAULT_FLOATING_POSITION: FloatingPosition = 'bottom-right';

export const FLOATING_POSITION_OPTIONS: Array<{
  id: FloatingPosition;
  label: string;
  shortLabel: string;
}> = [
  { id: 'top-left', label: 'Top Left', shortLabel: 'Top Left' },
  { id: 'top-right', label: 'Top Right', shortLabel: 'Top Right' },
  { id: 'middle-left', label: 'Middle Left', shortLabel: 'Mid Left' },
  { id: 'middle-right', label: 'Middle Right', shortLabel: 'Mid Right' },
  { id: 'bottom-left', label: 'Bottom Left', shortLabel: 'Bot Left' },
  { id: 'bottom-right', label: 'Bottom Right', shortLabel: 'Bot Right' },
];

export const WELCOME_MESSAGE =
  'Namaste! Welcome to MTS LAB. Need help with your smartphone repair? Send us a message and our team will assist you.';

export interface QuickInquiry {
  id: string;
  label: string;
  template: string;
}

export const QUICK_INQUIRIES: QuickInquiry[] = [
  {
    id: 'iphone',
    label: 'iPhone Repair',
    template: 'Namaste MTS LAB, I need help with iPhone repair. Please provide details.',
  },
  {
    id: 'samsung',
    label: 'Samsung Repair',
    template: 'Namaste MTS LAB, I need help with Samsung smartphone repair. Please provide details.',
  },
  {
    id: 'display',
    label: 'Display Replacement',
    template: 'Namaste MTS LAB, I need a display replacement. Please share the available options and price.',
  },
  {
    id: 'battery',
    label: 'Battery Replacement',
    template: 'Namaste MTS LAB, I need a smartphone battery replacement. Please provide details.',
  },
  {
    id: 'back-panel',
    label: 'Back Panel Replacement',
    template: 'Namaste MTS LAB, I need a back panel replacement. Please provide details.',
  },
  {
    id: 'repair-status',
    label: 'Repair Status',
    template: 'Namaste MTS LAB, I would like to check my repair status. My repair number is: ',
  },
  {
    id: 'other',
    label: 'Other Inquiry',
    template: 'Namaste MTS LAB, I have an inquiry: ',
  },
];

/**
 * Determines whether a given route is an authenticated internal dashboard or technician workspace route.
 * Floating public communication widgets (like WhatsApp Live Chat) must never render on these routes.
 */
export function isInternalDashboardRoute(pathname: string): boolean {
  if (!pathname) return false;
  const normalized = pathname.toLowerCase();
  return (
    normalized.startsWith('/dashboard') ||
    normalized.startsWith('/technician') ||
    normalized.startsWith('/repairs/') ||
    normalized.startsWith('/pending-approval') ||
    normalized.startsWith('/rejected-access')
  );
}

/**
 * Determines whether a given route is an authentication screen where floating chat widgets must stay hidden.
 */
export function isAuthScreenRoute(pathname: string): boolean {
  if (!pathname) return false;
  const normalized = pathname.toLowerCase();
  return (
    normalized === '/login' ||
    normalized.startsWith('/login/') ||
    normalized === '/forgot-password' ||
    normalized.startsWith('/forgot-password/') ||
    normalized === '/reset-password' ||
    normalized.startsWith('/reset-password/')
  );
}

export const MAX_MESSAGE_LENGTH = 500;

export function countMessageChars(text: string): number {
  return Array.from(text).length;
}

export function clampMessageChars(text: string, maxLength = MAX_MESSAGE_LENGTH): string {
  const chars = Array.from(text);
  return chars.length <= maxLength ? text : chars.slice(0, maxLength).join('');
}

export function composeInquiryMessage(
  currentMessage: string,
  selectedInquiryId: string | null,
  inquiry: QuickInquiry
): string {
  const isBlank = currentMessage.trim().length === 0;
  const matchesAnyTemplate = QUICK_INQUIRIES.some((q) => q.template === currentMessage);

  if (isBlank || matchesAnyTemplate) {
    return clampMessageChars(inquiry.template);
  }

  if (selectedInquiryId === inquiry.id || currentMessage.includes(inquiry.template.trim())) {
    return clampMessageChars(currentMessage);
  }

  const previousInquiry = QUICK_INQUIRIES.find((q) => q.id === selectedInquiryId);
  if (previousInquiry && currentMessage.startsWith(previousInquiry.template)) {
    const customDetails = currentMessage.slice(previousInquiry.template.length);
    return clampMessageChars(`${inquiry.template}${customDetails}`);
  }

  const separator = inquiry.template.endsWith(' ') ? '' : ' ';
  return clampMessageChars(`${inquiry.template}${separator}${currentMessage.trim()}`);
}

export function isValidFloatingPosition(value: unknown): value is FloatingPosition {
  return (
    value === 'top-left' ||
    value === 'top-right' ||
    value === 'middle-left' ||
    value === 'middle-right' ||
    value === 'bottom-left' ||
    value === 'bottom-right'
  );
}

export function readStoredFloatingPosition(): FloatingPosition {
  if (typeof window === 'undefined') return DEFAULT_FLOATING_POSITION;
  try {
    const raw = window.localStorage.getItem(WHATSAPP_POSITION_STORAGE_KEY);
    if (isValidFloatingPosition(raw)) {
      return raw;
    }
  } catch {
    // Ignore storage read errors in restricted browsing modes
  }
  return DEFAULT_FLOATING_POSITION;
}

export function writeStoredFloatingPosition(position: FloatingPosition): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(WHATSAPP_POSITION_STORAGE_KEY, position);
  } catch {
    // Ignore storage write errors in restricted browsing modes
  }
}

export function snapPositionFromPoint(
  clientX: number,
  clientY: number,
  viewportWidth: number,
  viewportHeight: number
): FloatingPosition {
  const horizontal = clientX < viewportWidth / 2 ? 'left' : 'right';
  const ratioY = viewportHeight > 0 ? clientY / viewportHeight : 0.8;
  const vertical = ratioY < 0.33 ? 'top' : ratioY > 0.67 ? 'bottom' : 'middle';
  return `${vertical}-${horizontal}` as FloatingPosition;
}

export function getTriggerAnchorStyle(
  position: FloatingPosition,
  options?: { extraBottomPx?: number; bottomNavVisible?: boolean }
): React.CSSProperties {
  const isLeft = position.endsWith('-left');
  const horizontalStyle: React.CSSProperties = isLeft
    ? { left: 'max(14px, env(safe-area-inset-left, 14px))' }
    : { right: 'max(14px, env(safe-area-inset-right, 14px))' };

  if (position.startsWith('top-')) {
    return {
      ...horizontalStyle,
      top: 'calc(76px + env(safe-area-inset-top, 0px))',
    };
  }
  if (position.startsWith('middle-')) {
    return {
      ...horizontalStyle,
      top: '50%',
      transform: 'translateY(-50%)',
    };
  }
  const extraBottom = Math.max(0, Number(options?.extraBottomPx || 0));
  if (options?.bottomNavVisible && extraBottom > 0) {
    return {
      ...horizontalStyle,
      bottom: `calc(var(--bottom-nav-height, 68px) + ${extraBottom + 8}px + env(safe-area-inset-bottom, 0px))`,
    };
  }
  if (options?.bottomNavVisible && extraBottom === 0) {
    return {
      ...horizontalStyle,
      bottom: 'calc(var(--bottom-nav-height, 68px) + 16px + env(safe-area-inset-bottom, 0px))',
    };
  }
  const baseBottom = 16 + extraBottom;
  return {
    ...horizontalStyle,
    bottom: `calc(${baseBottom}px + env(safe-area-inset-bottom, 0px))`,
  };
}

export function getPanelWrapperAnchorStyle(
  position: FloatingPosition,
  viewportState: MobileViewportState,
  options?: { extraBottomPx?: number; bottomNavVisible?: boolean }
): React.CSSProperties {
  const isLeft = position.endsWith('-left');
  const horizontalStyle: React.CSSProperties = isLeft
    ? { left: 'max(12px, env(safe-area-inset-left, 12px))' }
    : { right: 'max(12px, env(safe-area-inset-right, 12px))' };

  // When mobile virtual keyboard is open, always anchor above the keyboard so controls stay visible
  if (viewportState.isMobile && viewportState.isKeyboardOpen && viewportState.bottomOffsetPx !== null) {
    return {
      ...horizontalStyle,
      bottom: `${viewportState.bottomOffsetPx}px`,
    };
  }

  if (position.startsWith('top-')) {
    return {
      ...horizontalStyle,
      top: 'calc(76px + env(safe-area-inset-top, 0px))',
    };
  }
  if (position.startsWith('middle-')) {
    return {
      ...horizontalStyle,
      top: '50%',
      transform: 'translateY(-50%)',
    };
  }
  const extraBottom = Math.max(0, Number(options?.extraBottomPx || 0));
  if (options?.bottomNavVisible && extraBottom > 0) {
    return {
      ...horizontalStyle,
      bottom: `calc(var(--bottom-nav-height, 68px) + ${extraBottom + 6}px + env(safe-area-inset-bottom, 0px))`,
    };
  }
  if (options?.bottomNavVisible && extraBottom === 0) {
    return {
      ...horizontalStyle,
      bottom: 'calc(var(--bottom-nav-height, 68px) + 14px + env(safe-area-inset-bottom, 0px))',
    };
  }
  const baseBottom = 14 + extraBottom;
  return {
    ...horizontalStyle,
    bottom: `calc(${baseBottom}px + env(safe-area-inset-bottom, 0px))`,
  };
}

export interface ViewportMetricsInput {
  innerWidth: number;
  innerHeight: number;
  clientHeight?: number;
  vvHeight?: number | null;
  vvOffsetTop?: number | null;
  baselineHeight: number;
  isInputFocused?: boolean;
}

export interface MobileViewportState {
  isMobile: boolean;
  isKeyboardOpen: boolean;
  maxHeightPx: number | null;
  bottomOffsetPx: number | null;
}

const DEFAULT_VIEWPORT_STATE: MobileViewportState = {
  isMobile: false,
  isKeyboardOpen: false,
  maxHeightPx: null,
  bottomOffsetPx: null,
};

export function isCompactMobileViewport(innerWidth: number, innerHeight: number): boolean {
  return innerWidth <= 767 || (innerHeight > 0 && innerHeight <= 500 && innerWidth <= 1024);
}

/**
 * Computes mobile keyboard state and safe visible-viewport bounds across:
 * - iOS Safari (layoutHeight stays tall while visualViewport.height shrinks)
 * - Android Chrome 108+ resizes-visual (visualViewport.height shrinks & visualViewport.offsetTop may pan)
 * - Android browsers/WebViews using resizes-content (both window.innerHeight and visualViewport.height shrink)
 * - Browsers without window.visualViewport support (fallback via baselineHeight drop)
 */
export function computeMobileViewportState({
  innerWidth,
  innerHeight,
  clientHeight = 0,
  vvHeight = null,
  vvOffsetTop = null,
  baselineHeight,
  isInputFocused = false,
}: ViewportMetricsInput): MobileViewportState {
  const layoutHeight = Math.max(0, innerHeight || clientHeight || 0);
  const visibleHeight = vvHeight !== null && vvHeight > 0 ? vvHeight : layoutHeight;
  const offsetTop = vvOffsetTop !== null && Number.isFinite(vvOffsetTop) ? Math.max(0, vvOffsetTop) : 0;
  const refBaseline = Math.max(baselineHeight || 0, layoutHeight, visibleHeight);

  const isMobile = isCompactMobileViewport(innerWidth, Math.min(layoutHeight || visibleHeight, visibleHeight || layoutHeight));
  if (!isMobile || visibleHeight <= 0) {
    return DEFAULT_VIEWPORT_STATE;
  }

  const layoutVsVvDiff = Math.max(0, layoutHeight - visibleHeight);
  const keyboardInset = Math.max(0, layoutHeight - (visibleHeight + offsetTop));
  const baselineDrop = Math.max(0, refBaseline - visibleHeight);
  const dropThreshold = isInputFocused ? 95 : 110;

  const isKeyboardOpen =
    layoutVsVvDiff > dropThreshold ||
    keyboardInset > dropThreshold ||
    baselineDrop > dropThreshold;

  if (!isKeyboardOpen) {
    return {
      isMobile: true,
      isKeyboardOpen: false,
      maxHeightPx: null,
      bottomOffsetPx: null,
    };
  }

  const edgeMargin = visibleHeight < 300 ? 6 : 10;
  const rawMaxHeight = Math.floor(visibleHeight - edgeMargin * 2);
  const maxHeightPx = Math.max(120, Math.min(rawMaxHeight, Math.floor(visibleHeight - 8)));
  const bottomOffsetPx = Math.max(edgeMargin, Math.round(keyboardInset + edgeMargin));

  return {
    isMobile: true,
    isKeyboardOpen: true,
    maxHeightPx,
    bottomOffsetPx,
  };
}

export default function WhatsAppChatWidget() {
  const location = useLocation();
  const prefersReducedMotion = useReducedMotion();
  const { effectiveTheme } = useAppTheme();
  const isDarkMode = effectiveTheme === 'dark' || effectiveTheme === 'night' || effectiveTheme === 'tihar';

  // State
  const [isOpen, setIsOpen] = useState(false);
  const [isPositionMenuOpen, setIsPositionMenuOpen] = useState(false);
  const [position, setPosition] = useState<FloatingPosition>(() => readStoredFloatingPosition());
  const [message, setMessage] = useState('');
  const [selectedInquiryId, setSelectedInquiryId] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [hasUnreadNotice, setHasUnreadNotice] = useState(true);
  const [viewportState, setViewportState] = useState<MobileViewportState>(DEFAULT_VIEWPORT_STATE);
  const [dragOffset, setDragOffset] = useState<{ dx: number; dy: number } | null>(null);
  const [bottomNavState, setBottomNavState] = useState<BottomNavVisibilityDetail>(() => {
    if (typeof document === 'undefined') {
      return { visible: false, heightPx: 0 };
    }
    const isVis = document.documentElement.dataset.mobileBottomNavVisible === 'true';
    return { visible: isVis, heightPx: isVis ? DEFAULT_BOTTOM_NAV_HEIGHT_PX : 0 };
  });
  const [isBelowMdViewport, setIsBelowMdViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(max-width: 767px)').matches;
  });

  // Genuine operating status from businessHours schedule
  const [openStatus, setOpenStatus] = useState(getMtsLabOpenStatus());

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dragSessionRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const suppressNextClickRef = useRef(false);
  const baselineViewportRef = useRef<{ width: number; height: number }>({ width: 0, height: 0 });
  const settleTimersRef = useRef<number[]>([]);

  const errorId = useId();
  const positionMenuId = useId();

  const charCount = countMessageChars(message);
  const isLeftAligned = position.endsWith('-left');

  const clearSettleTimers = useCallback(() => {
    for (const timerId of settleTimersRef.current) {
      window.clearTimeout(timerId);
    }
    settleTimersRef.current = [];
  }, []);

  const syncBaselineViewport = useCallback((isTextareaFocused: boolean) => {
    if (typeof window === 'undefined') return 0;
    const width = window.innerWidth || 0;
    const layoutHeight = window.innerHeight || document.documentElement.clientHeight || 0;
    const vvHeight = window.visualViewport?.height || layoutHeight;
    const maxObserved = Math.max(layoutHeight, vvHeight);

    const prev = baselineViewportRef.current;
    if (prev.width === 0 || Math.abs(width - prev.width) > 40) {
      baselineViewportRef.current = { width, height: maxObserved };
    } else if (!isTextareaFocused || maxObserved > prev.height) {
      baselineViewportRef.current = { width, height: Math.max(prev.height, maxObserved) };
    }
    return baselineViewportRef.current.height;
  }, []);

  const updateViewportMetrics = useCallback(() => {
    if (typeof window === 'undefined') return;
    const isTextareaFocused = document.activeElement === textareaRef.current;
    const baselineHeight = syncBaselineViewport(isTextareaFocused);

    if (!isOpen) {
      setViewportState((prev) =>
        !prev.isMobile && !prev.isKeyboardOpen && prev.maxHeightPx === null && prev.bottomOffsetPx === null
          ? prev
          : DEFAULT_VIEWPORT_STATE
      );
      return;
    }

    const vv = window.visualViewport;
    const next = computeMobileViewportState({
      innerWidth: window.innerWidth || 0,
      innerHeight: window.innerHeight || 0,
      clientHeight: document.documentElement.clientHeight || 0,
      vvHeight: vv ? vv.height : null,
      vvOffsetTop: vv ? vv.offsetTop : null,
      baselineHeight,
      isInputFocused: isTextareaFocused,
    });

    setViewportState((prev) => {
      if (
        prev.isMobile === next.isMobile &&
        prev.isKeyboardOpen === next.isKeyboardOpen &&
        prev.maxHeightPx === next.maxHeightPx &&
        prev.bottomOffsetPx === next.bottomOffsetPx
      ) {
        return prev;
      }
      return next;
    });
  }, [isOpen, syncBaselineViewport]);

  const focusTextareaAtEnd = useCallback((el: HTMLTextAreaElement | null) => {
    if (!el) return;
    try {
      el.focus({ preventScroll: true });
    } catch {
      el.focus();
    }
    const len = el.value.length;
    try {
      el.setSelectionRange(len, len);
    } catch {
      // Ignore selection range errors on unsupported inputs
    }
  }, []);

  const handleOpenWidget = useCallback(() => {
    if (suppressNextClickRef.current) {
      suppressNextClickRef.current = false;
      return;
    }
    syncBaselineViewport(false);
    flushSync(() => {
      setHasUnreadNotice(false);
      setIsOpen(true);
    });
    focusTextareaAtEnd(textareaRef.current);
  }, [focusTextareaAtEnd, syncBaselineViewport]);

  const handleCloseWidget = useCallback((restoreFocus = true) => {
    flushSync(() => {
      setIsOpen(false);
      setIsPositionMenuOpen(false);
    });
    if (restoreFocus) {
      triggerRef.current?.focus();
    }
  }, []);

  const handlePositionChange = useCallback((nextPos: FloatingPosition) => {
    setPosition(nextPos);
    writeStoredFloatingPosition(nextPos);
  }, []);

  const handleResetPosition = useCallback(() => {
    handlePositionChange(DEFAULT_FLOATING_POSITION);
  }, [handlePositionChange]);

  // Pointer drag-and-snap support for the floating button (mouse + touch)
  const handleTriggerPointerDown = useCallback((e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    dragSessionRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
  }, []);

  useEffect(() => {
    if (isOpen) return;

    const handlePointerMove = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || e.pointerId !== session.pointerId) return;

      const dx = e.clientX - session.startX;
      const dy = e.clientY - session.startY;
      if (!session.moved && Math.hypot(dx, dy) > 8) {
        session.moved = true;
      }

      if (session.moved) {
        const clampedDx = Math.max(-window.innerWidth + 80, Math.min(window.innerWidth - 80, dx));
        const clampedDy = Math.max(-window.innerHeight + 80, Math.min(window.innerHeight - 80, dy));
        setDragOffset({ dx: clampedDx, dy: clampedDy });
      }
    };

    const handlePointerEnd = (e: PointerEvent) => {
      const session = dragSessionRef.current;
      if (!session || e.pointerId !== session.pointerId) return;

      if (session.moved) {
        suppressNextClickRef.current = true;
        const snapped = snapPositionFromPoint(e.clientX, e.clientY, window.innerWidth, window.innerHeight);
        handlePositionChange(snapped);
        setTimeout(() => {
          suppressNextClickRef.current = false;
        }, 50);
      }

      dragSessionRef.current = null;
      setDragOffset(null);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);

    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
    };
  }, [isOpen, handlePositionChange]);

  // Periodically refresh open status every 60 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      setOpenStatus(getMtsLabOpenStatus());
    }, 60000);
    return () => clearInterval(interval);
  }, []);

  // Track mobile visualViewport for virtual keyboard adaptation (iOS Safari + Android browsers)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    updateViewportMetrics();

    const vv = window.visualViewport;
    const handleOrientationChange = () => {
      clearSettleTimers();
      const id = window.setTimeout(() => updateViewportMetrics(), 160);
      settleTimersRef.current.push(id);
      updateViewportMetrics();
    };

    window.addEventListener('resize', updateViewportMetrics, { passive: true });
    window.addEventListener('orientationchange', handleOrientationChange);

    if (isOpen && vv) {
      vv.addEventListener('resize', updateViewportMetrics);
      vv.addEventListener('scroll', updateViewportMetrics);
    }

    return () => {
      clearSettleTimers();
      window.removeEventListener('resize', updateViewportMetrics);
      window.removeEventListener('orientationchange', handleOrientationChange);
      if (vv) {
        vv.removeEventListener('resize', updateViewportMetrics);
        vv.removeEventListener('scroll', updateViewportMetrics);
      }
    };
  }, [isOpen, updateViewportMetrics, clearSettleTimers]);

  // Keyboard navigation: Close on Escape key
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        handleCloseWidget(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, handleCloseWidget]);

  // Outside click / tap closes popup without blocking underlying page interactions
  useEffect(() => {
    if (!isOpen) return;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (!target) return;
      if (panelRef.current?.contains(target)) return;
      if (triggerRef.current?.contains(target)) return;
      handleCloseWidget(false);
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown, true);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown, true);
  }, [isOpen, handleCloseWidget]);

  // Automatically reset and close widget state if navigating to any internal workspace or auth route
  useEffect(() => {
    if (isInternalDashboardRoute(location.pathname) || isAuthScreenRoute(location.pathname)) {
      setIsOpen(false);
      setIsPositionMenuOpen(false);
    }
  }, [location.pathname]);

  // Listen to MobileBottomNav visibility changes and track < 768px PDP sticky bar clearance
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleBottomNavEvent = (e: Event) => {
      const custom = e as CustomEvent<BottomNavVisibilityDetail>;
      if (custom.detail) {
        setBottomNavState({
          visible: Boolean(custom.detail.visible),
          heightPx: Number(custom.detail.heightPx || 0),
        });
      }
    };
    window.addEventListener(BOTTOM_NAV_HEIGHT_EVENT, handleBottomNavEvent);

    let cleanupMq: (() => void) | undefined;
    if (typeof window.matchMedia === 'function') {
      const mq = window.matchMedia('(max-width: 767px)');
      const updateMd = () => setIsBelowMdViewport(mq.matches);
      updateMd();
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', updateMd);
        cleanupMq = () => mq.removeEventListener('change', updateMd);
      } else {
        mq.addListener(updateMd);
        cleanupMq = () => mq.removeListener(updateMd);
      }
    }

    return () => {
      window.removeEventListener(BOTTOM_NAV_HEIGHT_EVENT, handleBottomNavEvent);
      cleanupMq?.();
    };
  }, []);

  // Exclude widget strictly from dashboard, technician workspace, and authentication routes
  if (
    location.pathname.startsWith('/dashboard') ||
    location.pathname.startsWith('/technician') ||
    isInternalDashboardRoute(location.pathname) ||
    isAuthScreenRoute(location.pathname)
  ) {
    return null;
  }

  // Handle selecting a predefined quick inquiry option synchronously from user gesture
  const handleSelectInquiry = (inquiry: QuickInquiry) => {
    const nextMessage = composeInquiryMessage(message, selectedInquiryId, inquiry);

    flushSync(() => {
      setSelectedInquiryId(inquiry.id);
      setMessage(nextMessage);
      if (validationError) setValidationError(null);
    });

    focusTextareaAtEnd(textareaRef.current);
  };

  // Handle text input and paste changes cleanly with 500-char limit
  const handleMessageChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const clamped = clampMessageChars(e.target.value, MAX_MESSAGE_LENGTH);
    setMessage(clamped);
    if (validationError) setValidationError(null);
  };

  const scrollTextareaIntoBody = useCallback(() => {
    if (!bodyRef.current || document.activeElement !== textareaRef.current) return;
    requestAnimationFrame(() => {
      if (bodyRef.current && document.activeElement === textareaRef.current) {
        bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
      }
    });
  }, []);

  const handleTextareaFocus = () => {
    if (
      typeof window !== 'undefined' &&
      isCompactMobileViewport(window.innerWidth, window.innerHeight) &&
      isPositionMenuOpen
    ) {
      setIsPositionMenuOpen(false);
    }

    updateViewportMetrics();
    scrollTextareaIntoBody();

    // Android OEM keyboards often animate over 100-450ms after focus before reporting final viewport bounds
    clearSettleTimers();
    for (const delay of [100, 260, 450]) {
      const id = window.setTimeout(() => {
        updateViewportMetrics();
        scrollTextareaIntoBody();
      }, delay);
      settleTimersRef.current.push(id);
    }
  };

  const handleTextareaBlur = () => {
    clearSettleTimers();
    updateViewportMetrics();
    for (const delay of [100, 280]) {
      const id = window.setTimeout(() => {
        updateViewportMetrics();
      }, delay);
      settleTimersRef.current.push(id);
    }
  };

  // Validate and dispatch WhatsApp Click-to-Chat
  const handleSendToWhatsApp = (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const cleanMessage = message.trim();

    if (!cleanMessage) {
      setValidationError('Please type your message or select an inquiry option above.');
      focusTextareaAtEnd(textareaRef.current);
      return;
    }

    if (countMessageChars(cleanMessage) > MAX_MESSAGE_LENGTH) {
      setValidationError(`Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`);
      focusTextareaAtEnd(textareaRef.current);
      return;
    }

    setValidationError(null);

    // Construct official WhatsApp Click-to-Chat URL
    const whatsappUrl = `${MTS_WHATSAPP_BASE_URL}?text=${encodeURIComponent(cleanMessage)}`;

    // Open WhatsApp in a new tab/window from user gesture
    const popup = window.open(whatsappUrl, '_blank', 'noopener,noreferrer');
    if (!popup) {
      const link = document.createElement('a');
      link.href = whatsappUrl;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  // On mobile (< 768px) inside /shop/:slug product detail pages, lift above the stacked sticky mobile enquiry bar.
  // On MobileBottomNav routes (< 1024px) when the bottom nav is visible, shift above --bottom-nav-height + 16px.
  const isShopPdpWithStickyBar =
    (isBelowMdViewport || viewportState.isMobile) &&
    /^\/shop\/[^/]+$/i.test(location.pathname || '');
  const bottomClearancePx = isShopPdpWithStickyBar ? 76 : 0;
  const isBottomNavVisible = bottomNavState.visible;

  const triggerWrapperStyle: React.CSSProperties = {
    ...getTriggerAnchorStyle(position, {
      extraBottomPx: bottomClearancePx,
      bottomNavVisible: isBottomNavVisible,
    }),
    ...(dragOffset
      ? {
          transform: `${
            position.startsWith('middle-') ? 'translateY(-50%) ' : ''
          }translate3d(${dragOffset.dx}px, ${dragOffset.dy}px, 0)`,
        }
      : {}),
  };

  const panelWrapperStyle = getPanelWrapperAnchorStyle(position, viewportState, {
    extraBottomPx: bottomClearancePx,
    bottomNavVisible: isBottomNavVisible,
  });

  const panelInlineStyle: React.CSSProperties =
    viewportState.isMobile && viewportState.maxHeightPx !== null
      ? { maxHeight: `${viewportState.maxHeightPx}px` }
      : isBottomNavVisible && !viewportState.isKeyboardOpen
        ? {
            maxHeight: isShopPdpWithStickyBar
              ? 'calc(100dvh - var(--bottom-nav-height, 68px) - 156px - env(safe-area-inset-bottom, 0px))'
              : 'calc(100dvh - var(--bottom-nav-height, 68px) - 88px - env(safe-area-inset-bottom, 0px))',
          }
        : {};

  const motionDuration = prefersReducedMotion ? 0.01 : 0.22;

  return (
    <>
      {/* =========================================================================
          1. FLOATING TRIGGER BUTTON (Fixed at user-selected safe screen position)
          Smoothly hidden/scaled down when the panel is open to prevent overlapping
         ========================================================================= */}
      <AnimatePresence>
        {!isOpen && (
          <div
            className={`fixed z-50 pointer-events-auto ${
              !dragOffset && !prefersReducedMotion
                ? 'transition-[bottom] duration-300 ease-out'
                : ''
            }`}
            style={triggerWrapperStyle}
            data-position={position}
            data-bottom-nav-clearance={isBottomNavVisible ? 'active' : 'default'}
          >
            <motion.div
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.8, y: 12 }}
              animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.8, y: 12 }}
              transition={{ duration: motionDuration, ease: 'easeOut' }}
              className="mts-wa-trigger"
            >
              <div className="relative group">
                {/* Floating Tooltip positioned safely inward from screen edge */}
                <div
                  role="tooltip"
                  className={`hidden sm:block absolute top-1/2 -translate-y-1/2 px-3 py-1.5 rounded-xl bg-slate-900/95 dark:bg-slate-950/95 text-white text-xs font-semibold tracking-wide whitespace-nowrap shadow-xl border border-slate-700/80 pointer-events-none opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-all duration-200 ${
                    isLeftAligned
                      ? 'left-full ml-3 -translate-x-1 group-hover:translate-x-0'
                      : 'right-full mr-3 translate-x-1 group-hover:translate-x-0'
                  }`}
                >
                  <span>Chat with MTS LAB</span>
                  {/* Tooltip arrow */}
                  <div
                    className={`absolute top-1/2 -translate-y-1/2 border-4 border-transparent ${
                      isLeftAligned
                        ? 'right-full border-r-slate-900 dark:border-r-slate-950'
                        : 'left-full border-l-slate-900 dark:border-l-slate-950'
                    }`}
                  />
                </div>

                {/* Unread Ping Badge */}
                {hasUnreadNotice && (
                  <span className="absolute -top-1 -right-1 flex h-4 w-4 z-10 pointer-events-none" aria-label="1 unread message">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-4 w-4 bg-emerald-500 text-[10px] font-black text-white items-center justify-center shadow-xs">
                      1
                    </span>
                  </span>
                )}

                {/* Main Circular WhatsApp Trigger (supports click + optional drag-and-snap) */}
                <button
                  ref={triggerRef}
                  type="button"
                  onPointerDown={handleTriggerPointerDown}
                  onClick={handleOpenWidget}
                  aria-label="Open MTS LAB WhatsApp chat support"
                  aria-haspopup="dialog"
                  aria-expanded={isOpen}
                  aria-controls="mts-whatsapp-chat-panel"
                  className={`w-14 h-14 sm:w-15 sm:h-15 rounded-full bg-[#25D366] hover:bg-[#20ba59] active:scale-95 text-white flex items-center justify-center shadow-lg shadow-emerald-600/35 hover:shadow-xl hover:shadow-emerald-600/45 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 transition-all duration-200 touch-none ${
                    dragOffset ? 'cursor-grabbing scale-105' : 'cursor-pointer'
                  }`}
                >
                  {/* Official WhatsApp Vector Icon */}
                  <svg
                    className="w-7 h-7 sm:w-8 sm:h-8 fill-current drop-shadow-xs"
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                  </svg>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* =========================================================================
          2. EXPANDED WHATSAPP LIVE CHAT PANEL
          Positioned cleanly relative to user-selected edge; flex-column, internal scroll
         ========================================================================= */}
      <AnimatePresence>
        {isOpen && (
          <div
            className="fixed z-50 pointer-events-none"
            style={panelWrapperStyle}
          >
            <motion.div
              id="mts-whatsapp-chat-panel"
              ref={panelRef}
              role="dialog"
              aria-modal="false"
              aria-label="MTS LAB WhatsApp Chat Support"
              data-theme-mode={isDarkMode ? 'dark' : 'light'}
              data-keyboard-open={viewportState.isKeyboardOpen ? 'true' : 'false'}
              data-position={position}
              initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 12 }}
              animate={prefersReducedMotion ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
              exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.94, y: 12 }}
              transition={{ duration: motionDuration, ease: 'easeOut' }}
              className={`mts-wa-panel pointer-events-auto flex flex-col min-h-0 overflow-hidden shadow-2xl transition-colors
                /* Desktop, Tablet & TV Targets (>= 768px preserved; fluid clamp on ultrawide/TV) */
                sm:w-[380px] md:w-[clamp(360px,28vw,420px)] md:max-w-[calc(100vw-48px)] md:max-h-[min(620px,calc(100dvh-40px))] md:rounded-3xl
                /* Mobile Targets (respects safe areas, compact 52-58dvh via CSS) */
                w-[min(380px,calc(100vw-24px))] max-h-[min(560px,calc(100dvh-80px))] rounded-2xl
                /* Colors & Border */
                bg-white/98 dark:bg-[#0c1322]/98 text-slate-900 dark:text-slate-100 border border-slate-200/90 dark:border-slate-800 backdrop-blur-xl
              `}
              style={panelInlineStyle}
            >
              {/* -------------------------------------------------------------------
                  SECTION A: COMPACT HEADER (Flex-none, always pinned)
                 ------------------------------------------------------------------- */}
              <div className="mts-wa-header flex-none bg-slate-950 text-white px-4 py-3 md:px-4.5 md:py-3.5 border-b border-slate-800 relative select-none">
                <div className="flex items-center justify-between gap-2">
                  {/* Brand & Title */}
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="relative shrink-0">
                      <BrandLogo
                        variant="icon"
                        size="sm"
                        theme="dark"
                        imgClassName="w-7 h-7 md:w-8 md:h-8 rounded-xl ring-1 ring-slate-700"
                      />
                      {/* Official WhatsApp Mini Indicator */}
                      <span className="absolute -bottom-1 -right-1 w-3.5 h-3.5 md:w-4 md:h-4 rounded-full bg-[#25D366] ring-2 ring-slate-950 flex items-center justify-center">
                        <svg className="w-2 h-2 md:w-2.5 md:h-2.5 fill-white" viewBox="0 0 24 24" aria-hidden="true">
                          <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                        </svg>
                      </span>
                    </div>

                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-extrabold text-[13px] md:text-sm tracking-tight text-white truncate">
                          Welcome to MTS LAB!
                        </span>
                      </div>
                      <p className="text-[10.5px] md:text-[11px] text-slate-300 dark:text-slate-400 truncate">
                        How can we help you today?
                      </p>
                    </div>
                  </div>

                  {/* Header Controls: Position Settings + Close Button */}
                  <div className="flex items-center gap-1 shrink-0">
                    <Tooltip content="Customize position" side="top">
                      <button
                        type="button"
                        onClick={() => setIsPositionMenuOpen((prev) => !prev)}
                        aria-label="Customize widget screen position"
                        aria-expanded={isPositionMenuOpen}
                        aria-controls={positionMenuId}
                        className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CBD5E1] shrink-0 cursor-pointer ${
                          isPositionMenuOpen
                            ? 'bg-slate-800 text-white ring-1 ring-slate-600'
                            : 'text-slate-300 hover:text-white hover:bg-slate-800/80'
                        }`}
                      >
                        <SlidersHorizontal className="w-3.5 h-3.5" />
                      </button>
                    </Tooltip>

                    <Tooltip content="Close WhatsApp chat" side="top">
                      <button
                        type="button"
                        onClick={() => handleCloseWidget(true)}
                        aria-label="Close WhatsApp chat"
                        className="w-8 h-8 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/80 active:scale-95 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#CBD5E1] shrink-0 cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </Tooltip>
                  </div>
                </div>

                {/* Genuine Live Business Hours Status Bar */}
                <div className="mts-wa-status mt-2.5 pt-2 border-t border-slate-800/80 flex items-center justify-between text-[10px]">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        openStatus.isOpen
                          ? 'bg-emerald-400 animate-pulse'
                          : openStatus.isSaturday
                          ? 'bg-amber-400'
                          : 'bg-slate-400'
                      }`}
                    />
                    <span className="font-semibold text-slate-300 truncate">
                      {openStatus.isOpen ? 'Technician Desk Online' : openStatus.statusLabel}
                    </span>
                    <span className="text-slate-500 hidden md:inline">•</span>
                    <span className="text-slate-400 truncate hidden md:inline">{OPERATING_HOURS.regularDays}</span>
                  </div>

                  <span className="text-slate-300 font-mono text-[9.5px] shrink-0 font-medium ml-1">
                    New Road, KTM
                  </span>
                </div>
              </div>

              {/* -------------------------------------------------------------------
                  POSITION CUSTOMIZER DRAWER (Toggled from header control)
                 ------------------------------------------------------------------- */}
              {isPositionMenuOpen && (
                <div
                  id={positionMenuId}
                  role="region"
                  aria-label="Floating button position settings"
                  className="flex-none px-3 py-2.5 md:px-4 bg-slate-100 dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                      Floating Button Position
                    </span>
                    <button
                      type="button"
                      onClick={handleResetPosition}
                      disabled={position === DEFAULT_FLOATING_POSITION}
                      className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded-md border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1]"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      <span>Reset to Default</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Choose floating icon position">
                    {FLOATING_POSITION_OPTIONS.map((opt) => {
                      const isActivePos = position === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={isActivePos}
                          onClick={() => handlePositionChange(opt.id)}
                          className={`text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border text-left flex items-center justify-between gap-1.5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1] ${
                            isActivePos
                              ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                              : 'bg-white dark:bg-slate-800/90 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:border-emerald-500/60'
                          }`}
                        >
                          <span className="truncate">{opt.label}</span>
                          {isActivePos && <Check className="w-3 h-3 shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* -------------------------------------------------------------------
                  SECTION B: SCROLLABLE CHAT BODY (Flex-1, min-h-0, internal scroll)
                 ------------------------------------------------------------------- */}
              <div ref={bodyRef} className="mts-wa-body flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3.5 overscroll-contain">
                {/* Welcome Message Speech Bubble */}
                <div className="mts-wa-welcome-row flex items-start gap-2 md:gap-2.5">
                  <div className="w-6 h-6 md:w-7 md:h-7 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20 flex items-center justify-center shrink-0 mt-0.5">
                    <MessageSquare className="w-3 h-3 md:w-3.5 md:h-3.5" />
                  </div>
                  <div className="mts-wa-welcome flex-1 bg-slate-100 dark:bg-slate-800/70 border border-slate-200/80 dark:border-slate-700/60 rounded-2xl rounded-tl-xs p-3 text-xs leading-relaxed text-slate-800 dark:text-slate-200 shadow-2xs">
                    <p className="font-medium text-[11px] md:text-[12px]">{WELCOME_MESSAGE}</p>
                    <div className="hidden md:flex mt-1.5 items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                      <span>MTS Support Desk</span>
                      <span>Direct WhatsApp</span>
                    </div>
                  </div>
                </div>

                {/* Quick Inquiry Options */}
                <div className="space-y-1 md:space-y-1.5">
                  <div className="flex items-center justify-between text-[10.5px] md:text-[11px] font-semibold text-slate-600 dark:text-slate-400 px-0.5">
                    <span>Quick Inquiries (click to edit):</span>
                  </div>

                  {/* Single-row horizontal scroll on mobile, wrap pills on tablet/desktop */}
                  <div className="mts-wa-inquiries flex flex-wrap gap-1.5" role="group" aria-label="Quick inquiries">
                    {QUICK_INQUIRIES.map((inquiry) => {
                      const isSelected = selectedInquiryId === inquiry.id;
                      return (
                        <button
                          key={inquiry.id}
                          type="button"
                          onClick={() => handleSelectInquiry(inquiry)}
                          aria-pressed={isSelected}
                          className={`mts-wa-chip text-[11px] font-medium px-2.5 py-1.5 rounded-lg border transition-all duration-150 text-left active:scale-95 cursor-pointer flex items-center gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 ${
                            isSelected
                              ? 'bg-emerald-50 dark:bg-emerald-950/60 border-emerald-500 text-emerald-800 dark:text-emerald-200 ring-1 ring-emerald-500/30 font-semibold'
                              : 'bg-slate-100/90 hover:bg-slate-200/80 dark:bg-slate-800/80 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />}
                          <span>{inquiry.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Editable Textarea Input Area */}
                <div className="space-y-1 pt-0.5 md:pt-1">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700 dark:text-slate-300 px-0.5">
                    <label htmlFor="mts-whatsapp-message-input">Your Custom Message:</label>
                    <span
                      aria-live="polite"
                      className={`font-mono text-[10px] ${
                        charCount >= MAX_MESSAGE_LENGTH
                          ? 'text-rose-600 dark:text-rose-400 font-bold'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {charCount} / {MAX_MESSAGE_LENGTH}
                    </span>
                  </div>

                  <div className="relative">
                    <textarea
                      id="mts-whatsapp-message-input"
                      ref={textareaRef}
                      rows={3}
                      value={message}
                      onChange={handleMessageChange}
                      onFocus={handleTextareaFocus}
                      onBlur={handleTextareaBlur}
                      placeholder="Type your repair inquiry, phone model, or defect details..."
                      aria-invalid={!!validationError}
                      aria-describedby={validationError ? errorId : undefined}
                      className={`mts-wa-textarea w-full min-h-[72px] max-h-[130px] rounded-xl px-3 py-2 text-base md:text-xs font-medium leading-relaxed resize-none transition-all duration-150 outline-none ${
                        validationError
                          ? 'border border-rose-500 ring-2 ring-rose-500/20 bg-rose-50/20 dark:bg-rose-950/20 text-slate-900 dark:text-slate-100'
                          : 'border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:border-emerald-500 dark:focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/20'
                      }`}
                    />
                  </div>

                  {/* Inline Validation Alert */}
                  {validationError && (
                    <div
                      id={errorId}
                      role="alert"
                      className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-[11px] flex items-center gap-1.5 animate-fadeIn"
                    >
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 text-rose-600 dark:text-rose-400" />
                      <span>{validationError}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* -------------------------------------------------------------------
                  SECTION C: FIXED FOOTER (Flex-none, always pinned)
                 ------------------------------------------------------------------- */}
              <div className="mts-wa-footer flex-none p-3.5 md:p-4 bg-slate-50 dark:bg-slate-900/90 border-t border-slate-200 dark:border-slate-800 space-y-1.5 md:space-y-2">
                <button
                  type="button"
                  onClick={() => handleSendToWhatsApp()}
                  className="mts-wa-submit w-full h-11 rounded-xl bg-[#25D366] hover:bg-[#20ba59] active:scale-[0.98] text-white font-bold text-xs md:text-sm flex items-center justify-center gap-2 shadow-md shadow-emerald-600/25 transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                >
                  {/* WhatsApp Vector Icon */}
                  <svg className="w-4.5 h-4.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z" />
                  </svg>
                  <span>Chat on WhatsApp</span>
                  <ArrowUpRight className="w-4 h-4 opacity-80" />
                </button>

                <div className="mts-wa-footer-note flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400 px-1">
                  <span>Continued securely in WhatsApp</span>
                  <span className="text-slate-400 dark:text-slate-500">Press Send in app</span>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
