export type WebVitalMetricName = 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';

export interface WebVitalSample {
  name: WebVitalMetricName;
  value: number;
  route: string;
  deviceType: 'mobile' | 'tablet' | 'desktop';
  connectionType: string;
}

const ENDPOINT = '/api/public/vitals';
let initialized = false;
let clsValue = 0;
let lcpValue = 0;
let inpValue = 0;
let fcpValue = 0;
let ttfbValue = 0;
let flushedOnce = false;

function normalizeClientRoute(pathname: string): string {
  const clean = String(pathname || '/').split('?')[0].split('#')[0];
  return (
    clean
      .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi, '/:id')
      .replace(/\/\d+(?=\/|$)/g, '/:num')
      .replace(/\/MTS-\d{4}-\d+/gi, '/:repairNumber')
      .replace(/\/BW-\d{4}-\d+/gi, '/:warrantyNumber')
      .slice(0, 120) || '/'
  );
}

function getDeviceType(): 'mobile' | 'tablet' | 'desktop' {
  if (typeof window === 'undefined') return 'desktop';
  const w = window.innerWidth;
  if (w < 768) return 'mobile';
  if (w < 1024) return 'tablet';
  return 'desktop';
}

function getConnectionType(): string {
  if (typeof navigator === 'undefined') return 'unknown';
  const conn = (navigator as any).connection || (navigator as any).mozConnection || (navigator as any).webkitConnection;
  return String(conn?.effectiveType || 'unknown').slice(0, 24);
}

function sendSamples(samples: WebVitalSample[]): void {
  if (samples.length === 0 || typeof window === 'undefined') return;
  const payload = JSON.stringify({ metrics: samples });

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.sendBeacon === 'function') {
      const blob = new Blob([payload], { type: 'application/json' });
      const ok = navigator.sendBeacon(ENDPOINT, blob);
      if (ok) return;
    }
  } catch {
    // Fallback to keepalive fetch
  }

  try {
    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  } catch {
    // Never impact UX
  }
}

function flushVitals(): void {
  if (flushedOnce) return;
  flushedOnce = true;

  const route = normalizeClientRoute(typeof window !== 'undefined' ? window.location.pathname : '/');
  const deviceType = getDeviceType();
  const connectionType = getConnectionType();

  const batch: WebVitalSample[] = [];
  if (ttfbValue > 0) batch.push({ name: 'TTFB', value: Number(ttfbValue.toFixed(1)), route, deviceType, connectionType });
  if (fcpValue > 0) batch.push({ name: 'FCP', value: Number(fcpValue.toFixed(1)), route, deviceType, connectionType });
  if (lcpValue > 0) batch.push({ name: 'LCP', value: Number(lcpValue.toFixed(1)), route, deviceType, connectionType });
  if (clsValue >= 0 && lcpValue > 0) batch.push({ name: 'CLS', value: Number(clsValue.toFixed(4)), route, deviceType, connectionType });
  if (inpValue > 0) batch.push({ name: 'INP', value: Number(inpValue.toFixed(1)), route, deviceType, connectionType });

  sendSamples(batch);
}

/**
 * Lightweight zero-dependency Web Vitals collector (LCP, INP, CLS, FCP, TTFB).
 * Reports anonymous route-template timings via sendBeacon without affecting rendering.
 */
export function initWebVitalsTelemetry(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  try {
    const navEntries = performance.getEntriesByType?.('navigation') as PerformanceNavigationTiming[] | undefined;
    const nav = navEntries?.[0];
    if (nav && nav.responseStart > 0) {
      ttfbValue = Math.max(0, nav.responseStart - nav.requestStart);
    }
  } catch {
    // Ignore
  }

  if (typeof PerformanceObserver === 'undefined') return;

  const observeType = (type: string, cb: (entries: PerformanceEntry[]) => void) => {
    try {
      if (
        Array.isArray((PerformanceObserver as any).supportedEntryTypes) &&
        !(PerformanceObserver as any).supportedEntryTypes.includes(type)
      ) {
        return;
      }
      const po = new PerformanceObserver((list) => cb(list.getEntries()));
      po.observe({ type, buffered: true } as PerformanceObserverInit);
    } catch {
      // Browser doesn't support this entry type
    }
  };

  observeType('paint', (entries) => {
    for (const entry of entries) {
      if (entry.name === 'first-contentful-paint') {
        fcpValue = entry.startTime;
      }
    }
  });

  observeType('largest-contentful-paint', (entries) => {
    const last = entries[entries.length - 1];
    if (last) {
      lcpValue = last.startTime;
    }
  });

  observeType('layout-shift', (entries) => {
    for (const entry of entries as Array<PerformanceEntry & { hadRecentInput?: boolean; value?: number }>) {
      if (!entry.hadRecentInput && typeof entry.value === 'number') {
        clsValue += entry.value;
      }
    }
  });

  observeType('event', (entries) => {
    for (const entry of entries as Array<PerformanceEntry & { interactionId?: number; duration?: number }>) {
      if (entry.interactionId && typeof entry.duration === 'number' && entry.duration > inpValue) {
        inpValue = entry.duration;
      }
    }
  });

  const handleVisibility = () => {
    if (document.visibilityState === 'hidden') {
      flushVitals();
    }
  };

  document.addEventListener('visibilitychange', handleVisibility);
  window.addEventListener('pagehide', flushVitals);
}
