import { useCallback, useEffect, useRef, useState } from 'react';

/** Mandatory idle period before automatic Santa flight launches (3 minutes = 180,000 ms) */
export const IDLE_FLYBY_DURATION_MS = 180_000;

/** Minimum interval between pointermove activity resets to avoid excessive timer churn */
const POINTER_MOVE_THROTTLE_MS = 500;

export type FlybyTriggerSource = 'idle' | 'manual' | null;

export interface UseIdleFlybyOptions {
  /** Whether automatic 3-minute idle flights are enabled */
  enabled: boolean;
  /** Idle threshold in milliseconds (defaults to 180,000 ms / 3 minutes) */
  idleMs?: number;
  /** Optional callback fired whenever an idle or manual flight begins */
  onFlightStart?: (source: 'idle' | 'manual') => void;
  /** Optional callback fired when a running flight must stop immediately (activity, hidden tab, disable) */
  onFlightCancel?: (reason: 'activity' | 'hidden' | 'disabled') => void;
}

export interface UseIdleFlybyReturn {
  isFlying: boolean;
  triggerSource: FlybyTriggerSource;
  prefersReducedMotion: boolean;
  startManualFlight: () => boolean;
  notifyFlightComplete: () => void;
  cancelFlight: (reason?: 'activity' | 'hidden' | 'disabled') => void;
}

/**
 * Pure idle-timer state machine used by `useIdleFlyby` and unit tests.
 * Guarantees:
 * - No automatic trigger before full `idleMs` (180,000 ms)
 * - Activity resets countdown and prevents stale triggers
 * - No overlapping simultaneous flights
 * - Hidden tabs pause countdown and restart a fresh interval upon returning
 */
export class IdleFlybyScheduler {
  private readonly idleMs: number;
  private timerId: ReturnType<typeof setTimeout> | null = null;
  private isFlying = false;
  private isHidden = false;
  private isEnabled = false;
  private isReducedMotion = false;
  private triggerSource: FlybyTriggerSource = null;
  private lastPointerMoveAt = 0;

  private readonly onTrigger: (source: 'idle' | 'manual') => void;
  private readonly onCancel: (reason: 'activity' | 'hidden' | 'disabled') => void;

  constructor(params: {
    idleMs?: number;
    onTrigger: (source: 'idle' | 'manual') => void;
    onCancel: (reason: 'activity' | 'hidden' | 'disabled') => void;
  }) {
    this.idleMs = params.idleMs ?? IDLE_FLYBY_DURATION_MS;
    this.onTrigger = params.onTrigger;
    this.onCancel = params.onCancel;
  }

  private clearTimer() {
    if (this.timerId !== null) {
      clearTimeout(this.timerId);
      this.timerId = null;
    }
  }

  private scheduleFreshTimer() {
    this.clearTimer();
    if (!this.isEnabled || this.isReducedMotion || this.isHidden || this.isFlying) {
      return;
    }
    this.timerId = setTimeout(() => {
      this.timerId = null;
      if (!this.isEnabled || this.isReducedMotion || this.isHidden || this.isFlying) {
        return;
      }
      this.isFlying = true;
      this.triggerSource = 'idle';
      this.onTrigger('idle');
    }, this.idleMs);
  }

  public configure(next: { enabled: boolean; reducedMotion: boolean; hidden: boolean }) {
    const wasEnabled = this.isEnabled;
    const wasHidden = this.isHidden;
    const wasReduced = this.isReducedMotion;

    this.isEnabled = next.enabled;
    this.isReducedMotion = next.reducedMotion;
    this.isHidden = next.hidden;

    if (this.isHidden) {
      this.clearTimer();
      if (this.isFlying) {
        this.isFlying = false;
        this.triggerSource = null;
        this.onCancel('hidden');
      }
      return;
    }

    if (!this.isEnabled) {
      this.clearTimer();
      if (this.isFlying && this.triggerSource === 'idle') {
        this.isFlying = false;
        this.triggerSource = null;
        this.onCancel('disabled');
      }
      return;
    }

    if (this.isReducedMotion) {
      this.clearTimer();
      if (this.isFlying && this.triggerSource === 'idle') {
        this.isFlying = false;
        this.triggerSource = null;
        this.onCancel('disabled');
      }
      return;
    }

    // Returning from hidden tab, re-enabling, or disabling reduced-motion starts a FRESH interval
    if (wasHidden || !wasEnabled || wasReduced || this.timerId === null) {
      this.scheduleFreshTimer();
    }
  }

  public recordActivity(type: string, nowMs: number = Date.now()) {
    if (this.isHidden) return;
    if (type === 'pointermove') {
      if (nowMs - this.lastPointerMoveAt < POINTER_MOVE_THROTTLE_MS) {
        return;
      }
      this.lastPointerMoveAt = nowMs;
    }

    // Cancel an active idle-triggered flight when user interacts; let manual Test Flyby finish
    if (this.isFlying && this.triggerSource === 'idle') {
      this.isFlying = false;
      this.triggerSource = null;
      this.onCancel('activity');
    }

    this.scheduleFreshTimer();
  }

  public startManualFlight(): boolean {
    if (this.isHidden || this.isFlying) return false;
    this.clearTimer();
    this.isFlying = true;
    this.triggerSource = 'manual';
    this.onTrigger('manual');
    return true;
  }

  public notifyFlightComplete() {
    if (!this.isFlying) return;
    this.isFlying = false;
    this.triggerSource = null;
    this.scheduleFreshTimer();
  }

  public cancelFlight(reason: 'activity' | 'hidden' | 'disabled' = 'activity') {
    if (!this.isFlying) {
      this.scheduleFreshTimer();
      return;
    }
    this.isFlying = false;
    this.triggerSource = null;
    this.onCancel(reason);
    this.scheduleFreshTimer();
  }

  public getState() {
    return {
      isFlying: this.isFlying,
      triggerSource: this.triggerSource,
      hasPendingTimer: this.timerId !== null,
    };
  }

  public destroy() {
    this.clearTimer();
    this.isFlying = false;
    this.triggerSource = null;
  }
}

/**
 * Reusable React hook driving idle-only decorative animations (3-minute default).
 * Safely suspends on hidden tabs, respects `prefers-reduced-motion: reduce`,
 * throttles `pointermove`, and guarantees zero overlapping flybys.
 */
export function useIdleFlyby({
  enabled,
  idleMs = IDLE_FLYBY_DURATION_MS,
  onFlightStart,
  onFlightCancel,
}: UseIdleFlybyOptions): UseIdleFlybyReturn {
  const [isFlying, setIsFlying] = useState(false);
  const [triggerSource, setTriggerSource] = useState<FlybyTriggerSource>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const onStartRef = useRef(onFlightStart);
  const onCancelRef = useRef(onFlightCancel);
  onStartRef.current = onFlightStart;
  onCancelRef.current = onFlightCancel;

  const schedulerRef = useRef<IdleFlybyScheduler | null>(null);

  if (!schedulerRef.current) {
    schedulerRef.current = new IdleFlybyScheduler({
      idleMs,
      onTrigger: (source) => {
        setIsFlying(true);
        setTriggerSource(source);
        onStartRef.current?.(source);
      },
      onCancel: (reason) => {
        setIsFlying(false);
        setTriggerSource(null);
        onCancelRef.current?.(reason);
      },
    });
  }

  // Track prefers-reduced-motion media query live
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const handleChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // Configure scheduler & listen to activity/visibility events
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const scheduler = schedulerRef.current!;

    scheduler.configure({
      enabled,
      reducedMotion: prefersReducedMotion,
      hidden: document.hidden,
    });

    const handleActivity = (event: Event) => {
      scheduler.recordActivity(event.type);
    };

    const handleVisibilityChange = () => {
      scheduler.configure({
        enabled,
        reducedMotion: prefersReducedMotion,
        hidden: document.hidden,
      });
    };

    const activityEvents: ReadonlyArray<keyof WindowEventMap> = [
      'pointerdown',
      'pointermove',
      'keydown',
      'wheel',
      'touchstart',
      'scroll',
    ];

    for (const evt of activityEvents) {
      window.addEventListener(evt, handleActivity, { passive: true, capture: true });
    }
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      for (const evt of activityEvents) {
        window.removeEventListener(evt, handleActivity, { capture: true });
      }
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      scheduler.destroy();
    };
  }, [enabled, prefersReducedMotion, idleMs]);

  const startManualFlight = useCallback(() => {
    return schedulerRef.current?.startManualFlight() ?? false;
  }, []);

  const notifyFlightComplete = useCallback(() => {
    schedulerRef.current?.notifyFlightComplete();
    setIsFlying(false);
    setTriggerSource(null);
  }, []);

  const cancelFlight = useCallback((reason: 'activity' | 'hidden' | 'disabled' = 'activity') => {
    schedulerRef.current?.cancelFlight(reason);
    setIsFlying(false);
    setTriggerSource(null);
  }, []);

  return {
    isFlying,
    triggerSource,
    prefersReducedMotion,
    startManualFlight,
    notifyFlightComplete,
    cancelFlight,
  };
}
