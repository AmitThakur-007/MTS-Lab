import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useAppTheme } from '@/context/ThemeContext';
import { useAuthStore } from '@/store/authStore';
import { useIdleFlyby, IDLE_FLYBY_DURATION_MS } from '@/hooks/useIdleFlyby';
import {
  buildFlightTrajectory,
  pickNextFlightPattern,
  subscribeSantaTestFlyby,
  type FlightTrajectory,
  type SantaFlightPatternId,
} from './santaFlightPaths';
import { SantaReindeerArtwork } from './SantaReindeerArtwork';

/**
 * Full-Viewport Christmas Santa & Reindeer Flyby Overlay.
 *
 * - Rendered via React portal directly into `document.body`, escaping every dashboard card,
 *   banner, sidebar wrapper, CSS Grid/Flex container, and `overflow: hidden` boundary.
 * - Fixed across `100vw × 100dvh` (`100vh` fallback) with `pointer-events: none` and `z-30`
 *   (visually glides across sidebar, header, and workspace while staying strictly below
 *   mobile backdrop `z-40`, sidebar drawer `z-50`, dropdowns, dialogs, and modals `z-50`).
 * - Idle-only: automatically launches once after 3 minutes (180,000 ms) of inactivity.
 * - Supports immediate one-shot `Test Flyby` from Theme Controller via typed event bus
 *   without altering global theme state or timestamps.
 * - Zero continuous React re-renders: animates directly via `requestAnimationFrame`
 *   and GPU-composited `translate3d() scaleX() rotate() scale()` transforms.
 */
export const ChristmasSantaViewportOverlay: React.FC = () => {
  const { effectiveTheme, isDarkMode, previewTheme, showIdleSanta } = useAppTheme();
  const { user, hasHydrated } = useAuthStore();

  const isAuthenticatedOrPreview = Boolean((hasHydrated && user) || previewTheme === 'christmas');
  const isChristmasActive = effectiveTheme === 'christmas';
  const idleEnabled = isAuthenticatedOrPreview && isChristmasActive && showIdleSanta;

  const flyerRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const activeTrajectoryRef = useRef<FlightTrajectory | null>(null);
  const lastPatternRef = useRef<SantaFlightPatternId | null>(null);
  const pendingPatternRef = useRef<SantaFlightPatternId | undefined>(undefined);
  const startTimeRef = useRef<number>(0);

  const [mounted, setMounted] = useState(false);
  const [activeSize, setActiveSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    setMounted(true);
    return () => setMounted(false);
  }, []);

  const stopAnimationFrame = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    activeTrajectoryRef.current = null;
    const node = flyerRef.current;
    if (node) {
      node.style.opacity = '0';
      node.style.transform = 'translate3d(-9999px, -9999px, 0)';
    }
  }, []);

  const notifyCompleteRef = useRef<() => void>(() => {});

  const beginFlightAnimation = useCallback(
    (source: 'idle' | 'manual') => {
      if (typeof window === 'undefined') return;
      stopAnimationFrame();

      const vw = window.innerWidth || 1280;
      const vh = window.innerHeight || 720;

      const requestedPattern = source === 'manual' ? pendingPatternRef.current : undefined;
      pendingPatternRef.current = undefined;
      const patternId = requestedPattern ?? pickNextFlightPattern(lastPatternRef.current);
      lastPatternRef.current = patternId;

      const trajectory = buildFlightTrajectory(patternId, vw, vh, {
        targetOpacity: isDarkMode ? 0.94 : 0.9,
      });
      activeTrajectoryRef.current = trajectory;
      setActiveSize({ width: trajectory.artWidth, height: trajectory.artHeight });
      startTimeRef.current = performance.now();

      const step = (now: number) => {
        const currentTrajectory = activeTrajectoryRef.current;
        if (!currentTrajectory || document.hidden) {
          stopAnimationFrame();
          return;
        }

        const elapsed = now - startTimeRef.current;
        const progress = Math.min(1, Math.max(0, elapsed / currentTrajectory.durationMs));
        const frame = currentTrajectory.sample(progress);

        const node = flyerRef.current;
        if (node) {
          const halfW = currentTrajectory.artWidth / 2;
          const halfH = currentTrajectory.artHeight / 2;
          const flip = frame.flipX ? -1 : 1;
          node.style.width = `${currentTrajectory.artWidth}px`;
          node.style.height = `${currentTrajectory.artHeight}px`;
          node.style.opacity = frame.opacity.toFixed(3);
          node.style.transform = `translate3d(${(frame.x - halfW).toFixed(1)}px, ${(frame.y - halfH).toFixed(1)}px, 0) scaleX(${flip}) rotate(${frame.angleDeg.toFixed(2)}deg) scale(${frame.scale.toFixed(3)})`;
        }

        if (progress < 1) {
          rafRef.current = requestAnimationFrame(step);
        } else {
          stopAnimationFrame();
          setActiveSize(null);
          notifyCompleteRef.current();
        }
      };

      rafRef.current = requestAnimationFrame(step);
    },
    [isDarkMode, stopAnimationFrame]
  );

  const handleCancelFlight = useCallback(() => {
    stopAnimationFrame();
    setActiveSize(null);
  }, [stopAnimationFrame]);

  const { isFlying, prefersReducedMotion, startManualFlight, notifyFlightComplete, cancelFlight } =
    useIdleFlyby({
      enabled: idleEnabled,
      idleMs: IDLE_FLYBY_DURATION_MS,
      onFlightStart: beginFlightAnimation,
      onFlightCancel: handleCancelFlight,
    });

  notifyCompleteRef.current = notifyFlightComplete;

  // Listen for immediate one-shot "Test Flyby" requests from Theme Controller
  useEffect(() => {
    if (!isAuthenticatedOrPreview) return;
    return subscribeSantaTestFlyby((patternId) => {
      pendingPatternRef.current = patternId;
      // Allow testing the actual full-screen flight engine even if idle animation preference is off
      startManualFlight();
    });
  }, [isAuthenticatedOrPreview, startManualFlight]);

  // Cancel any active flight cleanly on viewport resize/orientation change to prevent clipped coordinates
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleViewportResize = () => {
      if (activeTrajectoryRef.current) {
        cancelFlight('activity');
      }
    };
    window.addEventListener('resize', handleViewportResize, { passive: true });
    window.addEventListener('orientationchange', handleViewportResize, { passive: true });
    return () => {
      window.removeEventListener('resize', handleViewportResize);
      window.removeEventListener('orientationchange', handleViewportResize);
    };
  }, [cancelFlight]);

  // Guarantee animation frame cleanup on unmount
  useEffect(() => stopAnimationFrame, [stopAnimationFrame]);

  if (!mounted || typeof document === 'undefined' || !isAuthenticatedOrPreview) {
    return null;
  }

  // Only keep the portal DOM attached when flying (or when Christmas is active for static reduced-motion badge)
  const shouldRenderStaticReducedMotion =
    isChristmasActive && showIdleSanta && prefersReducedMotion && !isFlying;

  if (!isFlying && !shouldRenderStaticReducedMotion) {
    return null;
  }

  return createPortal(
    <div
      aria-hidden="true"
      data-testid="christmas-santa-viewport-overlay"
      className="fixed inset-0 w-screen pointer-events-none select-none overflow-hidden z-30"
      style={{
        height: '100dvh',
        minHeight: '100vh',
      }}
    >
      {isFlying && (
        <div
          ref={flyerRef}
          data-testid="christmas-santa-flyer"
          className="absolute top-0 left-0 will-change-transform pointer-events-none select-none"
          style={{
            width: activeSize?.width ?? 280,
            height: activeSize?.height ?? 92,
            opacity: 0,
            transformOrigin: 'center center',
            transform: 'translate3d(-9999px, -9999px, 0)',
          }}
        >
          <SantaReindeerArtwork isDarkMode={isDarkMode} staticPose={prefersReducedMotion} />
        </div>
      )}

      {shouldRenderStaticReducedMotion && (
        <div
          data-testid="christmas-santa-static-reduced-motion"
          className="absolute bottom-3 right-3 sm:bottom-5 sm:right-5 pointer-events-none select-none opacity-80"
          style={{
            width: 'clamp(112px, 14vw, 176px)',
          }}
        >
          <SantaReindeerArtwork isDarkMode={isDarkMode} staticPose />
        </div>
      )}
    </div>,
    document.body
  );
};

export default ChristmasSantaViewportOverlay;
