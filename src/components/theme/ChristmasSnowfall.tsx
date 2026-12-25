import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Snowflake } from 'lucide-react';
import { useAppTheme } from '@/context/ThemeContext';
import { cn } from '@/lib/utils';

export const SNOW_PREFERENCE_STORAGE_KEY = 'mtslab-public-snow-enabled';
export const WHATSAPP_POSITION_STORAGE_KEY = 'mtslab-whatsapp-position';
export const WHATSAPP_POSITION_CHANGE_EVENT = 'mts-whatsapp-position-change';

const MAX_DPR = 2;
const HARD_PARTICLE_CAP = 60;
const SPARKLE_RATIO = 0.14;

export interface ChristmasSnowfallProps {
  /** Override active state (for isolated preview frames or toggle gating) */
  forceActive?: boolean;
  /** Override dark mode rendering (for isolated preview frames) */
  forceDarkMode?: boolean;
  /** Positioned inside parent container ('contained') or viewport ('fixed') */
  variant?: 'contained' | 'fixed';
  /** Maximum number of snow particles on large viewports / TVs */
  maxParticles?: number;
  className?: string;
}

export interface SnowParticle {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  baseDriftX: number;
  driftAmp: number;
  driftFreq: number;
  phase: number;
  opacity: number;
  isSparkle: boolean;
  twinkleFreq: number;
  twinklePhase: number;
}

export interface DeviceBudgetOptions {
  hardwareConcurrency?: number;
  deviceMemory?: number;
  isSaveData?: boolean;
  reducedMotion?: boolean;
}

/**
 * Normalizes a route pathname and returns true only for public pages
 * (including auth, status, and 404 routes), strictly excluding dashboards,
 * technician workspaces, and direct repair deep links.
 */
export function isPublicSnowfallRoute(pathname: string): boolean {
  const raw = (pathname || '/').trim().toLowerCase();
  const normalized = raw.replace(/\/+$/, '') || '/';

  if (
    normalized === '/dashboard' ||
    normalized.startsWith('/dashboard/') ||
    normalized === '/technician' ||
    normalized.startsWith('/technician/') ||
    normalized === '/repairs' ||
    normalized.startsWith('/repairs/')
  ) {
    return false;
  }

  return true;
}

/**
 * Determines whether the public snowfall canvas should be active.
 */
export function shouldShowPublicSnowfall(params: {
  effectiveTheme: string;
  pathname: string;
  snowEnabled?: boolean;
}): boolean {
  const { effectiveTheme, pathname, snowEnabled = true } = params;
  if (!snowEnabled) return false;
  if (effectiveTheme !== 'christmas') return false;
  return isPublicSnowfallRoute(pathname);
}

/**
 * Safely reads the visitor's persisted snowfall preference from localStorage.
 * Defaults to true when unset, invalid, or storage is unavailable.
 */
export function readSnowPreference(storage?: Pick<Storage, 'getItem'> | null): boolean {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) return true;
    const raw = target.getItem(SNOW_PREFERENCE_STORAGE_KEY);
    if (raw === 'false') return false;
    if (raw === 'true') return true;
  } catch {
    // Ignore storage access errors in restricted browsing modes
  }
  return true;
}

/**
 * Safely persists the visitor's snowfall preference to localStorage.
 */
export function writeSnowPreference(
  enabled: boolean,
  storage?: Pick<Storage, 'setItem'> | null
): void {
  try {
    const target =
      storage !== undefined
        ? storage
        : typeof window !== 'undefined'
          ? window.localStorage
          : null;
    if (!target) return;
    target.setItem(SNOW_PREFERENCE_STORAGE_KEY, String(Boolean(enabled)));
  } catch {
    // Ignore storage access errors in restricted browsing modes
  }
}

/**
 * Places the small Snow on/off control on the bottom-left by default,
 * shifting to bottom-right if the visitor moved the WhatsApp widget to bottom-left.
 */
export function getSnowToggleCorner(whatsappPosition: string | null | undefined): 'left' | 'right' {
  return whatsappPosition === 'bottom-left' ? 'right' : 'left';
}

function readStoredWhatsAppPosition(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(WHATSAPP_POSITION_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Caps canvas device pixel ratio to avoid excessive GPU fill-rate on 3x phones and 4K TVs.
 */
export function getCappedDevicePixelRatio(rawDpr?: number): number {
  const candidate =
    typeof rawDpr === 'number'
      ? rawDpr
      : typeof window !== 'undefined'
        ? window.devicePixelRatio || 1
        : 1;
  if (!Number.isFinite(candidate) || candidate <= 0) return 1;
  return Math.min(candidate, MAX_DPR);
}

/**
 * Computes a calm, responsive particle budget tuned for phones, tablets,
 * laptops, desktops, TVs, low-power devices, and reduced motion.
 */
export function getResponsiveFlakeBudget(
  width: number,
  cap = 56,
  options?: DeviceBudgetOptions
): number {
  const safeCap = Math.max(8, Math.min(HARD_PARTICLE_CAP, Math.round(cap)));
  const safeWidth = Number.isFinite(width) && width > 0 ? width : 1024;

  let base: number;
  if (safeWidth < 640) {
    base = Math.min(safeCap, 22);
  } else if (safeWidth < 1024) {
    base = Math.min(safeCap, 34);
  } else if (safeWidth < 1600) {
    base = Math.min(safeCap, 46);
  } else {
    base = safeCap;
  }

  let hwConcurrency = options?.hardwareConcurrency;
  let deviceMemory = options?.deviceMemory;
  let isSaveData = options?.isSaveData;

  if (typeof navigator !== 'undefined') {
    if (hwConcurrency === undefined && typeof navigator.hardwareConcurrency === 'number') {
      hwConcurrency = navigator.hardwareConcurrency;
    }
    const navAny = navigator as Navigator & {
      deviceMemory?: number;
      connection?: { saveData?: boolean };
    };
    if (deviceMemory === undefined && typeof navAny.deviceMemory === 'number') {
      deviceMemory = navAny.deviceMemory;
    }
    if (isSaveData === undefined && typeof navAny.connection?.saveData === 'boolean') {
      isSaveData = navAny.connection.saveData;
    }
  }

  let scale = 1;
  if (typeof hwConcurrency === 'number' && hwConcurrency > 0) {
    if (hwConcurrency <= 2) {
      scale = Math.min(scale, 0.55);
    } else if (hwConcurrency <= 4) {
      scale = Math.min(scale, 0.8);
    }
  }
  if (typeof deviceMemory === 'number' && deviceMemory > 0 && deviceMemory <= 2) {
    scale = Math.min(scale, 0.6);
  }
  if (isSaveData) {
    scale = Math.min(scale, 0.5);
  }

  const adjusted = Math.max(8, Math.round(base * scale));
  if (options?.reducedMotion) {
    return Math.min(14, adjusted);
  }
  return adjusted;
}

/**
 * Creates a small, soft snowflake or a subtle gentle sparkle particle.
 */
export function createSnowParticle(
  width: number,
  height: number,
  randomY: boolean,
  isSparkle?: boolean,
  rng: () => number = Math.random
): SnowParticle {
  const safeW = Math.max(1, width);
  const safeH = Math.max(1, height);
  const sparkle = isSparkle ?? rng() < SPARKLE_RATIO;
  const radius = sparkle ? 1.4 + rng() * 1.4 : 0.9 + rng() * 1.7;

  return {
    x: rng() * safeW,
    y: randomY ? rng() * safeH : -radius * 3 - rng() * 24,
    radius,
    speedY: sparkle ? 7 + rng() * 9 : 10 + (radius / 2.6) * 14 + rng() * 6,
    baseDriftX: (rng() - 0.5) * 4,
    driftAmp: 5 + rng() * 9,
    driftFreq: 0.32 + rng() * 0.48,
    phase: rng() * Math.PI * 2,
    opacity: sparkle ? 0.24 + rng() * 0.24 : 0.22 + rng() * 0.34,
    isSparkle: sparkle,
    twinkleFreq: 0.35 + rng() * 0.35, // Calm ~9–18s full cycle, never flashing
    twinklePhase: rng() * Math.PI * 2,
  };
}

/**
 * Advances a particle by dt seconds. Strictly no-op when reducedMotion is true or dt <= 0.
 */
export function stepSnowParticle(
  p: SnowParticle,
  width: number,
  height: number,
  dt: number,
  elapsedSeconds: number,
  reducedMotion: boolean,
  rng: () => number = Math.random
): void {
  if (reducedMotion || dt <= 0) return;

  p.y += p.speedY * dt;
  const sway = Math.sin(elapsedSeconds * p.driftFreq + p.phase) * p.driftAmp * dt;
  p.x += p.baseDriftX * dt + sway;

  if (p.y - p.radius * 2 > height) {
    p.y = -p.radius * 3;
    p.x = rng() * Math.max(1, width);
  }
  if (p.x < -p.radius * 3) {
    p.x = width + p.radius * 2;
  } else if (p.x > width + p.radius * 3) {
    p.x = -p.radius * 2;
  }
}

/**
 * Returns the instantaneous opacity for a sparkle particle.
 * Under prefers-reduced-motion, opacity is completely static (no twinkling).
 */
export function getSparkleOpacity(
  p: SnowParticle,
  elapsedSeconds: number,
  reducedMotion: boolean
): number {
  if (reducedMotion) {
    return p.opacity * 0.72;
  }
  const wave = 0.5 + 0.5 * Math.sin(elapsedSeconds * p.twinkleFreq + p.twinklePhase);
  // Gentle calm pulse between 35% and 100% of the particle's subtle base opacity
  return p.opacity * (0.35 + 0.65 * wave);
}

function drawFourPointSparkle(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  outerR: number,
  innerR: number
): void {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / 4;
    const px = x + Math.cos(angle) * r;
    const py = y + Math.sin(angle) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
  ctx.fill();
}

function subscribeMediaQuery(
  query: MediaQueryList,
  listener: (e: MediaQueryListEvent) => void
): () => void {
  if (typeof query.addEventListener === 'function') {
    query.addEventListener('change', listener);
    return () => query.removeEventListener('change', listener);
  }
  const legacy = query as MediaQueryList & {
    addListener?: (cb: (e: MediaQueryListEvent) => void) => void;
    removeListener?: (cb: (e: MediaQueryListEvent) => void) => void;
  };
  if (typeof legacy.addListener === 'function') {
    legacy.addListener(listener);
    return () => legacy.removeListener?.(listener);
  }
  return () => {};
}

/**
 * Lightweight, non-interactive animated snowfall canvas for the Christmas Festival theme.
 * - Single shared canvas (`pointer-events-none`, `aria-hidden="true"`, hidden on print)
 * - Soft small snowflakes at varied size/speed/drift plus a few gentle slow sparkles
 * - Visible on both light and dark/night backgrounds
 * - Zero React re-renders per frame
 * - Pauses when tab is hidden, respects `prefers-reduced-motion: reduce`, cleans up all listeners/RAF
 */
export const ChristmasSnowfall: React.FC<ChristmasSnowfallProps> = ({
  forceActive,
  forceDarkMode,
  variant = 'contained',
  maxParticles = 56,
  className,
}) => {
  const { effectiveTheme, isDarkMode } = useAppTheme();
  const isActive = forceActive ?? effectiveTheme === 'christmas';
  const resolvedDark = forceDarkMode ?? isDarkMode;

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const darkRef = useRef(resolvedDark);
  darkRef.current = resolvedDark;

  useEffect(() => {
    if (!isActive || typeof window === 'undefined') return;

    const canvas = canvasRef.current;
    if (!ctxAvailable(canvas)) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const printQuery = window.matchMedia('print');
    let prefersReducedMotion = reducedMotionQuery.matches;
    let isPrinting = printQuery.matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let particles: SnowParticle[] = [];
    let rafId: number | null = null;
    let lastTimestamp = 0;
    let elapsedSeconds = 0;

    const syncDimensionsAndParticles = () => {
      if (variant === 'fixed') {
        width = Math.max(1, Math.floor(window.innerWidth || document.documentElement.clientWidth || 1));
        height = Math.max(1, Math.floor(window.innerHeight || document.documentElement.clientHeight || 1));
      } else {
        const rect = canvas.getBoundingClientRect();
        width = Math.max(1, Math.floor(rect.width || window.innerWidth));
        height = Math.max(1, Math.floor(rect.height || window.innerHeight));
      }

      dpr = getCappedDevicePixelRatio(window.devicePixelRatio || 1);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = getResponsiveFlakeBudget(width, maxParticles, {
        reducedMotion: prefersReducedMotion,
      });

      if (particles.length === 0) {
        const sparkleCount = Math.max(2, Math.round(targetCount * SPARKLE_RATIO));
        particles = Array.from({ length: targetCount }, (_, i) =>
          createSnowParticle(width, height, true, i < sparkleCount)
        );
      } else if (particles.length < targetCount) {
        const extra = targetCount - particles.length;
        for (let i = 0; i < extra; i++) {
          particles.push(createSnowParticle(width, height, true));
        }
      } else if (particles.length > targetCount) {
        particles = particles.slice(0, targetCount);
      }
    };

    const drawFrame = (dt: number) => {
      ctx.clearRect(0, 0, width, height);
      if (isPrinting) return;

      const dark = darkRef.current;
      if (!prefersReducedMotion && dt > 0) {
        elapsedSeconds += dt;
      }

      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        stepSnowParticle(p, width, height, dt, elapsedSeconds, prefersReducedMotion);

        if (p.isSparkle) {
          const alpha = getSparkleOpacity(p, elapsedSeconds, prefersReducedMotion);
          if (alpha <= 0.01) continue;
          const outerR = p.radius * 1.9;
          const innerR = outerR * 0.28;

          if (dark) {
            // Soft warm champagne-gold / ice glint on dark & night surfaces
            const isWarm = i % 2 === 0;
            ctx.fillStyle = isWarm
              ? `rgba(240, 212, 138, ${Math.min(0.55, alpha).toFixed(3)})`
              : `rgba(255, 255, 255, ${Math.min(0.52, alpha).toFixed(3)})`;
          } else {
            // Restrained warm champagne-gold glint readable on light/white surfaces
            ctx.fillStyle = `rgba(180, 142, 54, ${Math.min(0.42, alpha * 0.92).toFixed(3)})`;
          }
          drawFourPointSparkle(ctx, p.x, p.y, outerR, innerR);
          continue;
        }

        if (dark) {
          // Delicate soft halo on slightly larger flakes
          if (p.radius >= 1.8) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius * 1.85, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(240, 246, 255, ${(p.opacity * 0.16).toFixed(3)})`;
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(248, 251, 255, ${Math.min(0.58, p.opacity).toFixed(3)})`;
          ctx.fill();
        } else {
          // Soft frost-slate halo + tiny white core so snow stays subtle & visible on light/white backgrounds
          const outerAlpha = Math.min(0.42, p.opacity * 0.72);
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.radius * 1.12, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(108, 142, 136, ${outerAlpha.toFixed(3)})`;
          ctx.fill();

          if (p.radius >= 1.5) {
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.radius * 0.56, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255, 255, 255, ${Math.min(0.75, p.opacity + 0.22).toFixed(3)})`;
            ctx.fill();
          }
        }
      }
    };

    const stopLoop = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const tick = (now: number) => {
      if (document.visibilityState === 'hidden' || prefersReducedMotion || isPrinting) {
        rafId = null;
        return;
      }
      const rawDt = lastTimestamp ? (now - lastTimestamp) / 1000 : 0.016;
      const dt = Math.min(Math.max(rawDt, 0), 0.05);
      lastTimestamp = now;

      drawFrame(dt);
      rafId = requestAnimationFrame(tick);
    };

    const startOrDrawStatic = () => {
      stopLoop();
      lastTimestamp = 0;
      if (isPrinting) {
        ctx.clearRect(0, 0, width, height);
        return;
      }
      if (prefersReducedMotion) {
        drawFrame(0);
      } else if (document.visibilityState !== 'hidden') {
        rafId = requestAnimationFrame(tick);
      }
    };

    syncDimensionsAndParticles();
    startOrDrawStatic();

    const handleMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
      syncDimensionsAndParticles();
      startOrDrawStatic();
    };

    const handlePrintChange = (e: MediaQueryListEvent) => {
      isPrinting = e.matches;
      startOrDrawStatic();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stopLoop();
      } else {
        startOrDrawStatic();
      }
    };

    const handleResize = () => {
      syncDimensionsAndParticles();
      if (prefersReducedMotion && !isPrinting) {
        drawFrame(0);
      }
    };

    let resizeObserver: ResizeObserver | null = null;
    if (variant === 'contained' && typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(canvas.parentElement);
    }

    window.addEventListener('resize', handleResize, { passive: true });
    window.addEventListener('orientationchange', handleResize, { passive: true });
    document.addEventListener('visibilitychange', handleVisibilityChange);
    const unsubMotion = subscribeMediaQuery(reducedMotionQuery, handleMotionChange);
    const unsubPrint = subscribeMediaQuery(printQuery, handlePrintChange);

    return () => {
      stopLoop();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      unsubMotion();
      unsubPrint();
      ctx.clearRect(0, 0, width, height);
      particles = [];
    };
  }, [isActive, maxParticles, variant]);

  if (!isActive) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="christmas-snowfall"
      className={cn(
        variant === 'fixed'
          ? 'fixed inset-0 z-20'
          : 'absolute inset-0 z-[1]',
        'w-full h-full pointer-events-none select-none print:hidden',
        className
      )}
    />
  );
};

function ctxAvailable(canvas: HTMLCanvasElement | null): canvas is HTMLCanvasElement {
  return Boolean(canvas && typeof canvas.getContext === 'function');
}

export interface ChristmasSnowToggleProps {
  enabled: boolean;
  onToggle: () => void;
  corner?: 'left' | 'right';
  extraBottomPx?: number;
  className?: string;
}

/**
 * Compact, accessible "Snow on/off" control shown on public pages during Christmas.
 * Sits cleanly clear of MobileBottomNav and the floating WhatsApp widget, and hides in print views.
 */
export const ChristmasSnowToggle: React.FC<ChristmasSnowToggleProps> = ({
  enabled,
  onToggle,
  corner = 'left',
  extraBottomPx = 0,
  className,
}) => {
  const baseBottom = 'max(var(--bottom-nav-reserved, 0px), max(1rem, env(safe-area-inset-bottom, 0px)))';
  const bottomOffsetStyle: React.CSSProperties = {
    bottom: extraBottomPx > 0 ? `calc(${baseBottom} + ${extraBottomPx}px)` : baseBottom,
  };

  return (
    <button
      type="button"
      data-testid="christmas-snow-toggle"
      aria-pressed={enabled}
      aria-label={enabled ? 'Turn snowfall off' : 'Turn snowfall on'}
      onClick={onToggle}
      style={bottomOffsetStyle}
      className={cn(
        'fixed z-30 print:hidden inline-flex items-center gap-1.5 h-9 px-3 rounded-full border text-xs font-medium tracking-tight shadow-sm backdrop-blur-md transition-colors cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] focus-visible:ring-offset-1',
        'bg-[var(--surface)]/85 text-[var(--ink)] border-[var(--line)] hover:bg-[var(--surface)] hover:border-[var(--line-strong)]',
        corner === 'right'
          ? 'right-3 sm:right-5'
          : 'left-3 sm:left-5',
        className
      )}
    >
      <Snowflake
        className={cn(
          'w-3.5 h-3.5 shrink-0 transition-opacity',
          enabled ? 'text-[var(--brand)] opacity-100' : 'text-[var(--ink-2)] opacity-55'
        )}
        strokeWidth={2}
        aria-hidden="true"
      />
      <span>{enabled ? 'Snow on' : 'Snow off'}</span>
    </button>
  );
};

/**
 * Single shared mount for public-page Christmas snowfall and its visitor toggle.
 * Strictly active ONLY when the effective global theme is Christmas AND the route is public.
 * Never renders on dashboards, technician workspaces, repair deep links, print views, or other themes.
 */
export const PublicChristmasSnowfall: React.FC = () => {
  const { effectiveTheme, isDarkMode } = useAppTheme();
  const location = useLocation();
  const [snowEnabled, setSnowEnabled] = useState<boolean>(() => readSnowPreference());
  const [whatsappPosition, setWhatsappPosition] = useState<string | null>(() =>
    readStoredWhatsAppPosition()
  );
  const [isBelowMd, setIsBelowMd] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(max-width: 767px)').matches;
  });

  const isEligible =
    effectiveTheme === 'christmas' && isPublicSnowfallRoute(location.pathname);

  useEffect(() => {
    if (!isEligible || typeof window === 'undefined') return;

    setWhatsappPosition(readStoredWhatsAppPosition());

    const handleStorage = (e: StorageEvent) => {
      if (e.key === SNOW_PREFERENCE_STORAGE_KEY) {
        setSnowEnabled(readSnowPreference());
      } else if (e.key === WHATSAPP_POSITION_STORAGE_KEY) {
        setWhatsappPosition(e.newValue);
      }
    };

    const handleWhatsAppMove = (e: Event) => {
      const detail = (e as CustomEvent<{ position?: string }>).detail;
      if (detail && typeof detail.position === 'string') {
        setWhatsappPosition(detail.position);
      } else {
        setWhatsappPosition(readStoredWhatsAppPosition());
      }
    };

    const mdQuery = window.matchMedia('(max-width: 767px)');
    setIsBelowMd(mdQuery.matches);
    const unsubMd = subscribeMediaQuery(mdQuery, (e) => setIsBelowMd(e.matches));

    window.addEventListener('storage', handleStorage);
    window.addEventListener(WHATSAPP_POSITION_CHANGE_EVENT, handleWhatsAppMove);

    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(WHATSAPP_POSITION_CHANGE_EVENT, handleWhatsAppMove);
      unsubMd();
    };
  }, [isEligible]);

  const handleToggle = useCallback(() => {
    setSnowEnabled((prev) => {
      const next = !prev;
      writeSnowPreference(next);
      return next;
    });
  }, []);

  if (!isEligible) {
    return null;
  }

  const corner = getSnowToggleCorner(whatsappPosition);
  const isShopPdpWithStickyBar =
    isBelowMd && /^\/shop\/[^/]+$/i.test(location.pathname || '');
  const extraBottomPx = isShopPdpWithStickyBar ? 76 : 0;

  return (
    <>
      <ChristmasSnowfall
        forceActive={snowEnabled}
        forceDarkMode={isDarkMode}
        variant="fixed"
        maxParticles={56}
      />
      <ChristmasSnowToggle
        enabled={snowEnabled}
        onToggle={handleToggle}
        corner={corner}
        extraBottomPx={extraBottomPx}
      />
    </>
  );
};

export default ChristmasSnowfall;
