import crypto from 'node:crypto';
import type { Request, Response } from 'express';
import { setTelemetryCacheStatus, type CacheStatus } from './telemetryService';

interface CacheEntry<T = any> {
  value: T;
  freshUntil: number;
  staleUntil: number;
  namespace: string;
}

export interface SwrOptions {
  ttlMs: number;
  staleTtlMs?: number;
  namespace?: string;
}

const MAX_CACHE_ENTRIES = 250;

export class BoundedSwrCache {
  private readonly store = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<any>>();

  get size(): number {
    return this.store.size;
  }

  private evictIfNeeded(): void {
    const now = Date.now();
    for (const [k, entry] of this.store.entries()) {
      if (now > entry.staleUntil) {
        this.store.delete(k);
      }
    }
    while (this.store.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.store.keys().next().value;
      if (!oldestKey) break;
      this.store.delete(oldestKey);
    }
  }

  async getOrSet<T>(
    key: string,
    options: SwrOptions,
    fetcher: () => Promise<T>
  ): Promise<{ value: T; status: 'HIT' | 'MISS' | 'STALE' }> {
    const now = Date.now();
    const existing = this.store.get(key);
    const namespace = options.namespace || key.split(':')[0] || 'default';
    const staleWindow = options.staleTtlMs ?? options.ttlMs * 2;

    if (existing) {
      if (now <= existing.freshUntil) {
        // Touch for LRU ordering
        this.store.delete(key);
        this.store.set(key, existing);
        setTelemetryCacheStatus('HIT');
        return { value: existing.value as T, status: 'HIT' };
      }

      if (now <= existing.staleUntil) {
        // Trigger deduplicated background revalidation while returning stale value immediately
        if (!this.inFlight.has(key)) {
          const refreshPromise = Promise.resolve()
            .then(() => fetcher())
            .then((fresh) => {
              this.set(key, fresh, { ttlMs: options.ttlMs, staleTtlMs: staleWindow, namespace });
              return fresh;
            })
            .catch((err) => {
              console.warn(`[CACHE SWR REFRESH WARN: ${key}]`, err?.message || err);
            })
            .finally(() => {
              this.inFlight.delete(key);
            });
          this.inFlight.set(key, refreshPromise);
        }
        setTelemetryCacheStatus('STALE');
        return { value: existing.value as T, status: 'STALE' };
      }

      this.store.delete(key);
    }

    let pending = this.inFlight.get(key) as Promise<T> | undefined;
    if (!pending) {
      pending = Promise.resolve()
        .then(() => fetcher())
        .then((fresh) => {
          this.set(key, fresh, { ttlMs: options.ttlMs, staleTtlMs: staleWindow, namespace });
          return fresh;
        })
        .finally(() => {
          this.inFlight.delete(key);
        });
      this.inFlight.set(key, pending);
    }

    const value = await pending;
    setTelemetryCacheStatus('MISS');
    return { value, status: 'MISS' };
  }

  set<T>(key: string, value: T, options: SwrOptions): void {
    this.evictIfNeeded();
    const now = Date.now();
    const staleWindow = options.staleTtlMs ?? options.ttlMs * 2;
    this.store.delete(key);
    this.store.set(key, {
      value,
      freshUntil: now + Math.max(100, options.ttlMs),
      staleUntil: now + Math.max(100, options.ttlMs + staleWindow),
      namespace: options.namespace || key.split(':')[0] || 'default',
    });
  }

  invalidatePrefix(keyOrPrefix: string): number {
    let removed = 0;
    for (const k of this.store.keys()) {
      if (k === keyOrPrefix || k.startsWith(keyOrPrefix)) {
        this.store.delete(k);
        removed += 1;
      }
    }
    return removed;
  }

  invalidateNamespace(namespace: string): number {
    let removed = 0;
    for (const [k, entry] of this.store.entries()) {
      if (entry.namespace === namespace || k.startsWith(`${namespace}:`)) {
        this.store.delete(k);
        removed += 1;
      }
    }
    return removed;
  }

  clear(): void {
    this.store.clear();
    this.inFlight.clear();
  }
}

export const serverCache = new BoundedSwrCache();

export function computeWeakEtag(serializedJson: string): string {
  const hash = crypto.createHash('sha1').update(serializedJson).digest('base64url').slice(0, 16);
  return `W/"${hash}-${serializedJson.length}"`;
}

export function sendJsonWithEtag(
  req: Request,
  res: Response,
  payload: unknown,
  options: {
    cacheControl: string;
    statusCode?: number;
    cacheStatus?: CacheStatus;
  }
): Response {
  const serialized = JSON.stringify(payload);
  const etag = computeWeakEtag(serialized);

  res.setHeader('Cache-Control', options.cacheControl);
  res.setHeader('ETag', etag);
  res.setHeader('Vary', 'Accept-Encoding');
  if (options.cacheStatus) {
    res.setHeader('X-Cache', options.cacheStatus);
    setTelemetryCacheStatus(options.cacheStatus);
  }

  const ifNoneMatch = String(req.headers['if-none-match'] || '').trim();
  if (ifNoneMatch && (ifNoneMatch === etag || ifNoneMatch.split(',').map((s) => s.trim()).includes(etag))) {
    return res.status(304).end();
  }

  return res.status(options.statusCode || 200).type('application/json').send(serialized);
}
