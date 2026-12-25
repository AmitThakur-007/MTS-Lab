import React, { useEffect, useRef } from 'react';
import { useAppTheme } from '@/context/ThemeContext';
import { cn } from '@/lib/utils';

interface ChristmasSnowfallProps {
  /** Override active state (for isolated preview frames) */
  forceActive?: boolean;
  /** Override dark mode rendering (for isolated preview frames) */
  forceDarkMode?: boolean;
  /** Positioned inside parent container ('contained') or viewport ('fixed') */
  variant?: 'contained' | 'fixed';
  /** Maximum number of snow particles on large viewports */
  maxParticles?: number;
  className?: string;
}

interface Snowflake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftAmp: number;
  driftFreq: number;
  phase: number;
  opacity: number;
}

function getResponsiveFlakeBudget(width: number, cap: number): number {
  const base =
    width < 640
      ? Math.min(cap, 24)
      : width < 1024
        ? Math.min(cap, 36)
        : cap;

  if (typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number') {
    if (navigator.hardwareConcurrency <= 2) {
      return Math.max(12, Math.round(base * 0.55));
    }
  }
  return base;
}

function createFlake(width: number, height: number, randomY: boolean): Snowflake {
  const radius = 1.2 + Math.random() * 2.4;
  return {
    x: Math.random() * Math.max(1, width),
    y: randomY ? Math.random() * Math.max(1, height) : -radius * 2 - Math.random() * 20,
    radius,
    speedY: 16 + (radius / 3.6) * 24 + Math.random() * 8,
    driftAmp: 8 + Math.random() * 14,
    driftFreq: 0.45 + Math.random() * 0.65,
    phase: Math.random() * Math.PI * 2,
    opacity: 0.28 + Math.random() * 0.42,
  };
}

/**
 * Lightweight, non-interactive animated snowfall canvas for the Christmas Festival theme.
 * - Renders ONLY when Christmas Festival is active
 * - Positioned behind dashboard content (`pointer-events: none`, `z-[1]`)
 * - Zero React re-renders per frame
 * - Respects `prefers-reduced-motion: reduce` and adapts particle count for mobile/low-power devices
 */
export const ChristmasSnowfall: React.FC<ChristmasSnowfallProps> = ({
  forceActive,
  forceDarkMode,
  variant = 'contained',
  maxParticles = 52,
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
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let prefersReducedMotion = reducedMotionQuery.matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let flakes: Snowflake[] = [];
    let rafId: number | null = null;
    let lastTimestamp = 0;
    let elapsedSeconds = 0;

    const syncDimensionsAndFlakes = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.floor(rect.width || window.innerWidth));
      height = Math.max(1, Math.floor(rect.height || window.innerHeight));
      dpr = Math.min(window.devicePixelRatio || 1, 2);

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const targetCount = prefersReducedMotion
        ? Math.min(18, getResponsiveFlakeBudget(width, maxParticles))
        : getResponsiveFlakeBudget(width, maxParticles);

      if (flakes.length === 0) {
        flakes = Array.from({ length: targetCount }, () => createFlake(width, height, true));
      } else if (flakes.length < targetCount) {
        const extra = targetCount - flakes.length;
        for (let i = 0; i < extra; i++) {
          flakes.push(createFlake(width, height, true));
        }
      } else if (flakes.length > targetCount) {
        flakes = flakes.slice(0, targetCount);
      }
    };

    const drawFrame = (dt: number) => {
      ctx.clearRect(0, 0, width, height);
      const dark = darkRef.current;
      elapsedSeconds += dt;

      for (let i = 0; i < flakes.length; i++) {
        const f = flakes[i];
        if (!prefersReducedMotion && dt > 0) {
          f.y += f.speedY * dt;
          const sway = Math.sin(elapsedSeconds * f.driftFreq + f.phase) * f.driftAmp * dt;
          f.x += sway;

          if (f.y - f.radius > height) {
            f.y = -f.radius * 2;
            f.x = Math.random() * width;
          }
          if (f.x < -f.radius * 2) {
            f.x = width + f.radius;
          } else if (f.x > width + f.radius * 2) {
            f.x = -f.radius;
          }
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);

        if (dark) {
          ctx.fillStyle = `rgba(255, 255, 255, ${f.opacity.toFixed(3)})`;
          ctx.fill();
        } else {
          // Soft frost-mint/white particle so snow remains gently visible on #F7F9F7 light canvas
          const lightAlpha = Math.min(0.72, f.opacity + 0.14);
          ctx.fillStyle = `rgba(148, 178, 160, ${(lightAlpha * 0.68).toFixed(3)})`;
          ctx.fill();
          if (f.radius >= 1.9) {
            ctx.beginPath();
            ctx.arc(f.x, f.y, f.radius * 0.52, 0, Math.PI * 2);
            ctx.fillStyle = `rgba(255, 255, 255, ${lightAlpha.toFixed(3)})`;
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
      if (document.visibilityState === 'hidden' || prefersReducedMotion) {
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
      if (prefersReducedMotion) {
        drawFrame(0);
      } else if (document.visibilityState !== 'hidden') {
        rafId = requestAnimationFrame(tick);
      }
    };

    syncDimensionsAndFlakes();
    startOrDrawStatic();

    const handleMotionChange = (e: MediaQueryListEvent) => {
      prefersReducedMotion = e.matches;
      syncDimensionsAndFlakes();
      startOrDrawStatic();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        stopLoop();
      } else {
        startOrDrawStatic();
      }
    };

    let resizeObserver: ResizeObserver | null = null;
    const handleResize = () => {
      syncDimensionsAndFlakes();
      if (prefersReducedMotion) {
        drawFrame(0);
      }
    };

    if (typeof ResizeObserver !== 'undefined' && canvas.parentElement) {
      resizeObserver = new ResizeObserver(handleResize);
      resizeObserver.observe(canvas.parentElement);
    }
    window.addEventListener('resize', handleResize);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    reducedMotionQuery.addEventListener('change', handleMotionChange);

    return () => {
      stopLoop();
      resizeObserver?.disconnect();
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      reducedMotionQuery.removeEventListener('change', handleMotionChange);
      ctx.clearRect(0, 0, width, height);
      flakes = [];
    };
  }, [isActive, maxParticles]);

  if (!isActive) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      data-testid="christmas-snowfall"
      className={cn(
        variant === 'fixed' ? 'fixed inset-0' : 'absolute inset-0',
        'w-full h-full pointer-events-none select-none z-[1]',
        className
      )}
    />
  );
};

export default ChristmasSnowfall;
