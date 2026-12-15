import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export type CacheStatus = 'HIT' | 'MISS' | 'STALE' | 'BYPASS';

export interface RequestTelemetryContext {
  requestId: string;
  startTimeNs: bigint;
  authMs: number;
  dbMs: number;
  dbQueries: number;
  cacheStatus: CacheStatus;
}

export interface RequestMetricRecord {
  requestId: string;
  method: string;
  route: string;
  status: number;
  durationMs: number;
  dbMs: number;
  dbQueries: number;
  authMs: number;
  cacheStatus: CacheStatus;
  timestamp: string;
}

export type WebVitalMetricName = 'LCP' | 'INP' | 'CLS' | 'FCP' | 'TTFB';

export interface WebVitalEntry {
  name: WebVitalMetricName;
  value: number;
  rating: 'good' | 'needs-improvement' | 'poor';
  route: string;
  deviceType: 'mobile' | 'tablet' | 'desktop';
  connectionType: string;
  timestamp: string;
}

const MAX_REQUEST_METRICS = 500;
const MAX_SLOW_METRICS = 100;
const MAX_WEB_VITALS = 500;
export const SLOW_REQUEST_THRESHOLD_MS = 500;

const telemetryStorage = new AsyncLocalStorage<RequestTelemetryContext>();

const requestMetrics: RequestMetricRecord[] = [];
const slowRequests: RequestMetricRecord[] = [];
const webVitalsMetrics: WebVitalEntry[] = [];

function pushBounded<T>(arr: T[], item: T, max: number) {
  arr.push(item);
  if (arr.length > max) {
    arr.splice(0, arr.length - max);
  }
}

export function getTelemetryContext(): RequestTelemetryContext | undefined {
  return telemetryStorage.getStore();
}

export function getRequestId(): string | undefined {
  return telemetryStorage.getStore()?.requestId;
}

export function recordDbQueryTelemetry(durationMs: number): void {
  const store = telemetryStorage.getStore();
  if (!store || !Number.isFinite(durationMs) || durationMs < 0) return;
  store.dbMs += durationMs;
  store.dbQueries += 1;
}

export function setTelemetryAuthMs(durationMs: number): void {
  const store = telemetryStorage.getStore();
  if (!store || !Number.isFinite(durationMs) || durationMs < 0) return;
  store.authMs += durationMs;
}

export function setTelemetryCacheStatus(status: CacheStatus): void {
  const store = telemetryStorage.getStore();
  if (!store) return;
  store.cacheStatus = status;
}

export function normalizeRouteTemplate(rawPath: string): string {
  const clean = String(rawPath || '/').split('?')[0].split('#')[0];
  return clean
    .replace(/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi, '/:id')
    .replace(/\/\d+(?=\/|$)/g, '/:num')
    .replace(/\/MTS-\d{4}-\d+/gi, '/:repairNumber')
    .replace(/\/BW-\d{4}-\d+/gi, '/:warrantyNumber')
    .slice(0, 120) || '/';
}

function sanitizeIncomingRequestId(raw: unknown): string {
  if (typeof raw !== 'string') return crypto.randomUUID();
  const trimmed = raw.trim();
  if (/^[a-zA-Z0-9._-]{8,64}$/.test(trimmed)) {
    return trimmed;
  }
  return crypto.randomUUID();
}

function formatServerTimingHeader(ctx: RequestTelemetryContext, totalMs: number): string {
  const parts = [
    `total;dur=${totalMs.toFixed(1)}`,
    `db;dur=${ctx.dbMs.toFixed(1)};desc="${ctx.dbQueries}q"`,
  ];
  if (ctx.authMs > 0) {
    parts.push(`auth;dur=${ctx.authMs.toFixed(1)}`);
  }
  parts.push(`cache;desc="${ctx.cacheStatus}"`);
  return parts.join(', ');
}

export function telemetryMiddleware(req: Request, res: Response, next: NextFunction): void {
  const requestId = sanitizeIncomingRequestId(req.headers['x-request-id']);
  const ctx: RequestTelemetryContext = {
    requestId,
    startTimeNs: process.hrtime.bigint(),
    authMs: 0,
    dbMs: 0,
    dbQueries: 0,
    cacheStatus: 'BYPASS',
  };

  res.setHeader('x-request-id', requestId);

  const originalWriteHead = res.writeHead.bind(res);
  let headerInjected = false;
  (res as any).writeHead = function (statusCode: number, ...rest: any[]) {
    if (!headerInjected && !res.headersSent && process.env.NODE_ENV !== 'production') {
      headerInjected = true;
      const elapsedMs = Number(process.hrtime.bigint() - ctx.startTimeNs) / 1_000_000;
      try {
        res.setHeader('Server-Timing', formatServerTimingHeader(ctx, elapsedMs));
      } catch {
        // Ignore if headers are already locked
      }
    }
    return (originalWriteHead as any)(statusCode, ...rest);
  };

  res.on('finish', () => {
    const durationMs = Number((Number(process.hrtime.bigint() - ctx.startTimeNs) / 1_000_000).toFixed(2));
    const matchedRoute =
      req.route?.path && typeof req.route.path === 'string'
        ? `${req.baseUrl || ''}${req.route.path}`
        : normalizeRouteTemplate(req.originalUrl || req.url || req.path);

    const record: RequestMetricRecord = {
      requestId,
      method: req.method,
      route: matchedRoute,
      status: res.statusCode,
      durationMs,
      dbMs: Number(ctx.dbMs.toFixed(2)),
      dbQueries: ctx.dbQueries,
      authMs: Number(ctx.authMs.toFixed(2)),
      cacheStatus: ctx.cacheStatus,
      timestamp: new Date().toISOString(),
    };

    pushBounded(requestMetrics, record, MAX_REQUEST_METRICS);
    if (durationMs >= SLOW_REQUEST_THRESHOLD_MS) {
      pushBounded(slowRequests, record, MAX_SLOW_METRICS);
    }
  });

  telemetryStorage.run(ctx, () => next());
}

const VALID_VITALS = new Set<WebVitalMetricName>(['LCP', 'INP', 'CLS', 'FCP', 'TTFB']);
const VALID_RATINGS = new Set(['good', 'needs-improvement', 'poor']);
const VALID_DEVICES = new Set(['mobile', 'tablet', 'desktop']);

function computeRating(name: WebVitalMetricName, value: number): 'good' | 'needs-improvement' | 'poor' {
  switch (name) {
    case 'LCP':
      return value <= 2500 ? 'good' : value <= 4000 ? 'needs-improvement' : 'poor';
    case 'INP':
      return value <= 200 ? 'good' : value <= 500 ? 'needs-improvement' : 'poor';
    case 'CLS':
      return value <= 0.1 ? 'good' : value <= 0.25 ? 'needs-improvement' : 'poor';
    case 'FCP':
      return value <= 1800 ? 'good' : value <= 3000 ? 'needs-improvement' : 'poor';
    case 'TTFB':
      return value <= 800 ? 'good' : value <= 1800 ? 'needs-improvement' : 'poor';
  }
}

export function recordWebVital(raw: Record<string, unknown>): WebVitalEntry | null {
  const nameRaw = String(raw?.name || '').toUpperCase().trim() as WebVitalMetricName;
  if (!VALID_VITALS.has(nameRaw)) return null;

  const valueNum = Number(raw?.value);
  if (!Number.isFinite(valueNum) || valueNum < 0 || valueNum > 120_000) return null;

  const deviceRaw = String(raw?.deviceType || 'desktop').toLowerCase().trim();
  const deviceType = (VALID_DEVICES.has(deviceRaw) ? deviceRaw : 'desktop') as 'mobile' | 'tablet' | 'desktop';

  const ratingRaw = String(raw?.rating || '').toLowerCase().trim();
  const rating = (VALID_RATINGS.has(ratingRaw) ? ratingRaw : computeRating(nameRaw, valueNum)) as WebVitalEntry['rating'];

  const connRaw = String(raw?.connectionType || 'unknown')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')
    .slice(0, 24) || 'unknown';

  const entry: WebVitalEntry = {
    name: nameRaw,
    value: nameRaw === 'CLS' ? Number(valueNum.toFixed(4)) : Number(valueNum.toFixed(2)),
    rating,
    route: normalizeRouteTemplate(String(raw?.route || '/')),
    deviceType,
    connectionType: connRaw,
    timestamp: new Date().toISOString(),
  };

  pushBounded(webVitalsMetrics, entry, MAX_WEB_VITALS);
  return entry;
}

export function computePercentile(sortedValues: number[], percentile: number): number {
  if (sortedValues.length === 0) return 0;
  const idx = Math.min(
    sortedValues.length - 1,
    Math.max(0, Math.ceil((percentile / 100) * sortedValues.length) - 1)
  );
  return Number(sortedValues[idx].toFixed(2));
}

export function getPerformanceSummary() {
  const durations = requestMetrics.map((m) => m.durationMs).sort((a, b) => a - b);
  const totalRequests = requestMetrics.length;
  const errorCount = requestMetrics.filter((m) => m.status >= 500).length;
  const clientErrorCount = requestMetrics.filter((m) => m.status >= 400 && m.status < 500).length;
  const avgDbMs =
    totalRequests > 0
      ? Number((requestMetrics.reduce((s, m) => s + m.dbMs, 0) / totalRequests).toFixed(2))
      : 0;
  const avgAuthMs =
    totalRequests > 0
      ? Number((requestMetrics.reduce((s, m) => s + m.authMs, 0) / totalRequests).toFixed(2))
      : 0;

  let cacheHits = 0;
  let cacheMisses = 0;
  let cacheStale = 0;
  for (const m of requestMetrics) {
    if (m.cacheStatus === 'HIT') cacheHits += 1;
    else if (m.cacheStatus === 'MISS') cacheMisses += 1;
    else if (m.cacheStatus === 'STALE') cacheStale += 1;
  }
  const cacheTotal = cacheHits + cacheMisses + cacheStale;

  const byRouteMap = new Map<string, RequestMetricRecord[]>();
  for (const m of requestMetrics) {
    const key = `${m.method} ${m.route}`;
    const list = byRouteMap.get(key) || [];
    list.push(m);
    byRouteMap.set(key, list);
  }

  const byRoute = Array.from(byRouteMap.entries())
    .map(([routeKey, list]) => {
      const sorted = list.map((x) => x.durationMs).sort((a, b) => a - b);
      const errCount = list.filter((x) => x.status >= 500).length;
      const routeAvgDb = list.reduce((s, x) => s + x.dbMs, 0) / list.length;
      return {
        route: routeKey,
        count: list.length,
        p50Ms: computePercentile(sorted, 50),
        p75Ms: computePercentile(sorted, 75),
        p95Ms: computePercentile(sorted, 95),
        avgDbMs: Number(routeAvgDb.toFixed(2)),
        errorRate: Number(((errCount / list.length) * 100).toFixed(2)),
      };
    })
    .sort((a, b) => b.count - a.count || b.p95Ms - a.p95Ms)
    .slice(0, 25);

  const summarizeVitals = (entries: WebVitalEntry[]) => {
    const names: WebVitalMetricName[] = ['LCP', 'INP', 'CLS', 'FCP', 'TTFB'];
    const result: Record<string, { count: number; p50: number; p75: number; p95: number; goodRate: number }> = {};
    for (const n of names) {
      const subset = entries.filter((e) => e.name === n);
      const vals = subset.map((e) => e.value).sort((a, b) => a - b);
      const good = subset.filter((e) => e.rating === 'good').length;
      result[n] = {
        count: subset.length,
        p50: computePercentile(vals, 50),
        p75: computePercentile(vals, 75),
        p95: computePercentile(vals, 95),
        goodRate: subset.length > 0 ? Number(((good / subset.length) * 100).toFixed(1)) : 0,
      };
    }
    return result;
  };

  return {
    generatedAt: new Date().toISOString(),
    slowThresholdMs: SLOW_REQUEST_THRESHOLD_MS,
    summary: {
      totalRequests,
      errorCount,
      clientErrorCount,
      errorRate: totalRequests > 0 ? Number(((errorCount / totalRequests) * 100).toFixed(2)) : 0,
      p50Ms: computePercentile(durations, 50),
      p75Ms: computePercentile(durations, 75),
      p95Ms: computePercentile(durations, 95),
      avgDbMs,
      avgAuthMs,
      slowRequestsCount: slowRequests.length,
      cacheHits,
      cacheMisses,
      cacheStale,
      cacheHitRatio: cacheTotal > 0 ? Number((((cacheHits + cacheStale) / cacheTotal) * 100).toFixed(1)) : 0,
    },
    byRoute,
    slowRequests: [...slowRequests].reverse().slice(0, 30),
    webVitals: {
      totalSamples: webVitalsMetrics.length,
      overall: summarizeVitals(webVitalsMetrics),
      byDevice: {
        mobile: summarizeVitals(webVitalsMetrics.filter((e) => e.deviceType === 'mobile')),
        tablet: summarizeVitals(webVitalsMetrics.filter((e) => e.deviceType === 'tablet')),
        desktop: summarizeVitals(webVitalsMetrics.filter((e) => e.deviceType === 'desktop')),
      },
    },
  };
}

export function resetTelemetryForTesting(): void {
  requestMetrics.length = 0;
  slowRequests.length = 0;
  webVitalsMetrics.length = 0;
}
