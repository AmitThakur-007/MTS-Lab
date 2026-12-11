export class ExternalTimeoutError extends Error {
  public readonly timeoutMs: number;
  public readonly operation: string;

  constructor(operation: string, timeoutMs: number) {
    super(`${operation} timed out after ${timeoutMs}ms`);
    this.name = 'ExternalTimeoutError';
    this.operation = operation;
    this.timeoutMs = timeoutMs;
  }
}

const TRANSIENT_HTTP_STATUSES = new Set([408, 429, 502, 503, 504]);
const TRANSIENT_ERROR_CODES = new Set([
  'ECONNRESET',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
  'UND_ERR_CONNECT_TIMEOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_SOCKET',
]);

export function isTransientExternalError(err: unknown, httpStatus?: number): boolean {
  const errObj = err && typeof err === 'object' ? (err as Record<string, any>) : undefined;
  const resolvedStatus =
    typeof httpStatus === 'number'
      ? httpStatus
      : typeof errObj?.status === 'number'
        ? errObj.status
        : typeof errObj?.statusCode === 'number'
          ? errObj.statusCode
          : undefined;
  if (typeof resolvedStatus === 'number' && TRANSIENT_HTTP_STATUSES.has(resolvedStatus)) {
    return true;
  }
  if (!errObj) return false;
  const anyErr = errObj;
  if (anyErr.name === 'AbortError' || anyErr instanceof ExternalTimeoutError) {
    return true;
  }
  const code = String(anyErr.code || anyErr.cause?.code || '').toUpperCase();
  if (code && TRANSIENT_ERROR_CODES.has(code)) {
    return true;
  }
  const message = String(anyErr.message || '').toLowerCase();
  return (
    message.includes('fetch failed') ||
    message.includes('network error') ||
    message.includes('socket hang up') ||
    message.includes('timed out') ||
    message.includes('econnreset')
  );
}

export async function withTimeout<T>(
  operationOrPromise: Promise<T> | (() => Promise<T>),
  timeoutMs: number,
  label: string
): Promise<T> {
  const safeTimeout = Math.max(100, timeoutMs);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const promise = typeof operationOrPromise === 'function' ? operationOrPromise() : operationOrPromise;

  try {
    return await Promise.race<T>([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new ExternalTimeoutError(label, safeTimeout)), safeTimeout);
        if (typeof (timer as any).unref === 'function') {
          (timer as any).unref();
        }
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function sleepWithBackoff(attemptIndex: number, baseDelayMs: number = 150, maxDelayMs: number = 2500): Promise<void> {
  const exp = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attemptIndex));
  const jitter = Math.floor(Math.random() * Math.min(100, exp * 0.25 + 25));
  await new Promise<void>((resolve) => {
    const t = setTimeout(resolve, exp + jitter);
    if (typeof (t as any).unref === 'function') (t as any).unref();
  });
}

export interface ResilientFetchOptions extends RequestInit {
  timeoutMs?: number;
  retries?: number;
  retryDelayMs?: number;
  idempotent?: boolean;
  label?: string;
}

/**
 * Bounded fetch wrapper with AbortController timeouts and safe retries.
 * Strict rule: retries ONLY occur when `idempotent === true` or method is GET/HEAD.
 * Non-idempotent requests (POST/PUT/PATCH/DELETE without explicit `idempotent: true`)
 * fail fast after timeout to prevent duplicate writes, emails, SMS, or payments.
 */
export async function fetchWithResilience(
  input: RequestInfo | URL,
  options: ResilientFetchOptions = {}
): Promise<Response> {
  const {
    timeoutMs = 10_000,
    retries = 2,
    retryDelayMs = 180,
    idempotent,
    label = 'external-fetch',
    signal: callerSignal,
    ...fetchInit
  } = options;

  const method = String(fetchInit.method || 'GET').toUpperCase();
  const isSafeToRetry = idempotent === true || (idempotent !== false && (method === 'GET' || method === 'HEAD'));
  const maxAttempts = isSafeToRetry ? Math.max(1, retries + 1) : 1;

  let lastError: unknown;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const controller = new AbortController();
    let timedOut = false;

    const onCallerAbort = () => controller.abort((callerSignal as any)?.reason);
    if (callerSignal) {
      if (callerSignal.aborted) {
        throw callerSignal.reason || new DOMException('Aborted', 'AbortError');
      }
      callerSignal.addEventListener('abort', onCallerAbort, { once: true });
    }

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new ExternalTimeoutError(label, timeoutMs));
    }, Math.max(100, timeoutMs));
    if (typeof (timer as any).unref === 'function') {
      (timer as any).unref();
    }

    try {
      const response = await fetch(input, {
        ...fetchInit,
        signal: controller.signal,
      });

      if (!isSafeToRetry || attempt === maxAttempts - 1 || !isTransientExternalError(null, response.status)) {
        return response;
      }

      // Consume body to free socket before retry
      try {
        await response.arrayBuffer();
      } catch {
        // Ignore cleanup errors
      }
      lastError = new Error(`Transient HTTP ${response.status} from ${label}`);
    } catch (err) {
      if (callerSignal?.aborted && !timedOut) {
        throw err;
      }
      lastError = timedOut ? new ExternalTimeoutError(label, timeoutMs) : err;
      if (!isSafeToRetry || attempt === maxAttempts - 1 || !isTransientExternalError(lastError)) {
        throw lastError;
      }
    } finally {
      clearTimeout(timer);
      if (callerSignal) {
        callerSignal.removeEventListener('abort', onCallerAbort);
      }
    }

    await sleepWithBackoff(attempt, retryDelayMs);
  }

  throw lastError instanceof Error ? lastError : new Error(`${label} failed`);
}

export async function retryIdempotent<T>(
  operation: () => Promise<T>,
  options: { retries?: number; maxRetries?: number; baseDelayMs?: number; maxDelayMs?: number; timeoutMs?: number; label?: string } = {}
): Promise<T> {
  const retries = Math.max(0, options.retries ?? options.maxRetries ?? 2);
  const baseDelayMs = options.baseDelayMs ?? 180;
  const timeoutMs = options.timeoutMs ?? 10_000;
  const label = options.label ?? 'idempotent-operation';

  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await withTimeout(operation, timeoutMs, label);
    } catch (err) {
      lastError = err;
      if (attempt >= retries || !isTransientExternalError(err)) {
        throw err;
      }
      await sleepWithBackoff(attempt, baseDelayMs);
    }
  }
  throw lastError;
}
