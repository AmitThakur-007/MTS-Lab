import { registerSessionResetHandler, useAuthStore } from '@/store/authStore';
import { getDeviceIdentifier } from '@/lib/device';

const API_BASE = '/api';

// Global callback to trigger InactivityGuard logout flow from api.ts (set by InactivityGuard on mount)
let _onInactivityExpired: (() => void) | null = null;
export function registerInactivityExpiredHandler(handler: () => void) {
  _onInactivityExpired = handler;
}

export function isJwtExpired(token: string | null | undefined, bufferMs = 5000): boolean {
  if (!token || typeof token !== 'string') return false;
  const parts = token.split('.');
  if (parts.length !== 3) return false;
  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const jsonPayload = decodeURIComponent(
      atob(padded)
        .split('')
        .map((c) => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2))
        .join('')
    );
    const payload = JSON.parse(jsonPayload);
    if (typeof payload?.exp === 'number') {
      return payload.exp * 1000 <= Date.now() + bufferMs;
    }
    return false;
  } catch {
    return false;
  }
}

export type RefreshFailureReason = 'ok' | 'expired' | 'inactivity' | 'network';

let refreshPromise: Promise<string | null> | null = null;
let lastRefreshFailureReason: RefreshFailureReason = 'ok';

async function doRefreshToken(): Promise<string | null> {
  if (refreshPromise) {
    return refreshPromise;
  }

  refreshPromise = (async () => {
    try {
      const { token, refreshToken, setToken, setRefreshToken, updateUser, logout } = useAuthStore.getState();
      const deviceId = getDeviceIdentifier();

      const refreshHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(refreshToken ? { 'x-refresh-token': refreshToken } : {}),
        ...(deviceId ? { 'x-device-identifier': deviceId } : {}),
      };

      const refreshRes = await fetch(`${API_BASE}/auth/refresh`, {
        method: 'POST',
        headers: refreshHeaders,
        body: JSON.stringify(refreshToken ? { refreshToken } : {}),
        credentials: 'include'
      });

      if (refreshRes.ok) {
        let refreshData: any = {};
        const refreshText = await refreshRes.text();
        try {
          refreshData = refreshText ? JSON.parse(refreshText) : {};
        } catch {
          console.warn("[REFRESH PARSE] Non-JSON session refresh response:", refreshText);
          lastRefreshFailureReason = 'network';
          return null;
        }

        const { token: newToken, refreshToken: newRefreshToken, user: updatedUser } = refreshData;
        if (newToken) {
          setToken(newToken);
          if (newRefreshToken) {
            setRefreshToken(newRefreshToken);
          }
          if (updatedUser) {
            updateUser(updatedUser);
          }
          lastRefreshFailureReason = 'ok';
          return newToken;
        }

        lastRefreshFailureReason = 'expired';
        logout();
        return null;
      }

      if (refreshRes.status === 401 || refreshRes.status === 403) {
        // Check if this is specifically an inactivity expiry vs. other auth failure
        try {
          const errData = await refreshRes.json().catch(() => ({})) as any;
          if (errData?.error === 'InactivityExpired') {
            lastRefreshFailureReason = 'inactivity';
            // 2-hour inactivity: fire global handler (shows warning then redirects to /login?reason=inactivity)
            if (_onInactivityExpired) {
              _onInactivityExpired();
            } else {
              logout();
              window.location.href = '/login?reason=inactivity';
            }
            return null;
          }
        } catch {
          // ignore
        }
        // Refresh token is revoked or expired on server
        lastRefreshFailureReason = 'expired';
        logout();
        return null;
      }

      lastRefreshFailureReason = 'network';
      return null;
    } catch (err) {
      console.warn("[REFRESH RESILIENCE NOTICE] Network interruption during session refresh; preserving session.");
      lastRefreshFailureReason = 'network';
      return null;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function refreshAuthSession(): Promise<{ token: string | null; reason: RefreshFailureReason }> {
  const token = await doRefreshToken();
  return {
    token,
    reason: token ? 'ok' : lastRefreshFailureReason,
  };
}


async function request<T = any>(endpoint: string, options: any = {}): Promise<T> {
  let { token } = useAuthStore.getState();
  const deviceId = getDeviceIdentifier();

  if (
    token &&
    isJwtExpired(token, 30_000) &&
    !endpoint.includes('/auth/refresh') &&
    !endpoint.includes('/auth/login') &&
    !endpoint.includes('/auth/logout')
  ) {
    const refreshed = await doRefreshToken();
    if (refreshed) {
      token = refreshed;
    } else if (lastRefreshFailureReason === 'expired' || lastRefreshFailureReason === 'inactivity') {
      const errObj = new Error('Session expired. Please login again.') as any;
      errObj.status = 401;
      errObj.code = 401;
      errObj.isSessionExpired = true;
      throw errObj;
    }
  }

  const headers = {
    'X-Requested-With': 'XMLHttpRequest',
    ...options.headers,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(deviceId ? { 'x-device-identifier': deviceId } : {}),
  };

  const fetchOptions = {
    ...options,
    headers,
    credentials: 'include' as RequestCredentials,
  };

  let res: Response;
  try {
    res = await fetch(`${API_BASE}${endpoint}`, fetchOptions);
  } catch (netErr: any) {
    if (netErr?.name === 'AbortError') {
      const abortErr = new Error('Request timed out. Please check your connection and try again.') as any;
      abortErr.name = 'AbortError';
      abortErr.errorCode = 'TIMEOUT';
      throw abortErr;
    }
    // If request is GET or idempotent and fails due to temporary connection reset or server restart, retry once after 350ms
    const isRetryable = !options.method || options.method === 'GET' || options.method === 'HEAD';
    if (isRetryable && !options.signal?.aborted) {
      await new Promise((resolve) => setTimeout(resolve, 350));
      try {
        res = await fetch(`${API_BASE}${endpoint}`, fetchOptions);
      } catch (retryErr: any) {
        if (retryErr?.name === 'AbortError') {
          const abortErr = new Error('Request timed out. Please check your connection and try again.') as any;
          abortErr.name = 'AbortError';
          abortErr.errorCode = 'TIMEOUT';
          throw abortErr;
        }
        console.warn("[NETWORK NOTICE] Request to", endpoint, "failed after retry:", retryErr?.message || retryErr);
        const connErr = new Error("Unable to connect to the API server. Please check your internet connection or verify the server is online.") as any;
        connErr.errorCode = 'NETWORK_ERROR';
        throw connErr;
      }
    } else {
      console.warn("[NETWORK NOTICE] Request to", endpoint, "failed:", netErr?.message || netErr);
      const connErr = new Error("Unable to connect to the API server. Please check your internet connection or verify the server is online.") as any;
      connErr.errorCode = 'NETWORK_ERROR';
      throw connErr;
    }
  }

  // Handle 401 - try synchronized refresh if session exists and endpoint is not auth/refresh or auth/login
  if (res.status === 401 && (token || useAuthStore.getState().user) && !endpoint.includes('/auth/refresh') && !endpoint.includes('/auth/login')) {
    // Peek at the error body to detect InactivityExpired — if so, skip refresh and logout immediately
    const errClone = res.clone();
    try {
      const errData = await errClone.json() as any;
      if (errData?.error === 'InactivityExpired') {
        const { logout } = useAuthStore.getState();
        if (_onInactivityExpired) {
          _onInactivityExpired();
        } else {
          logout();
          window.location.href = '/login?reason=inactivity';
        }
        const errObj = new Error(errData.message || 'Session expired due to inactivity.') as any;
        errObj.status = 401;
        errObj.code = 401;
        throw errObj;
      }
    } catch (peekErr: any) {
      // If the error has already been thrown (InactivityExpired), re-throw it
      if (peekErr?.status === 401 && peekErr?.code === 401 && peekErr?.message?.includes('inactivity')) {
        throw peekErr;
      }
      // Otherwise parse failure is OK — proceed to refresh
    }

    const newToken = await doRefreshToken();
    if (newToken) {
      // Retry original request with fresh token
      const retryHeaders = {
        ...options.headers,
        Authorization: `Bearer ${newToken}`,
        ...(deviceId ? { 'x-device-identifier': deviceId } : {}),
      };
      try {
        res = await fetch(`${API_BASE}${endpoint}`, {
          ...options,
          headers: retryHeaders,
          credentials: 'include'
        });
      } catch {
        throw new Error("Unable to connect to the API server on request retry.");
      }
    } else {
      if (lastRefreshFailureReason === 'network') {
        throw new Error("Unable to connect to the API server. Please check your internet connection or verify the server is online.");
      }
      const { token: currentToken, logout } = useAuthStore.getState();
      if (currentToken) {
        logout();
      }
      const errObj = new Error('Session expired. Please login again.') as any;
      errObj.status = 401;
      errObj.code = 401;
      errObj.isSessionExpired = true;
      throw errObj;
    }
  }

  if (!res.ok) {
    let errorData: any = {};
    const rawText = await res.text();
    try {
      errorData = rawText ? JSON.parse(rawText) : {};
    } catch {
      const looksLikeInternalOrHtml =
        /FUNCTION_INVOCATION_FAILED|ERR_MODULE_NOT_FOUND|<!doctype|<html|bom1::|iad1::|sfo1::|ECONNREFUSED|ETIMEDOUT|PGRST/i.test(
          rawText
        );
      errorData = {
        message: looksLikeInternalOrHtml
          ? res.status >= 500
            ? 'Service temporarily unavailable. Please try again shortly.'
            : `Request failed with status ${res.status}.`
          : rawText && rawText.length < 300
          ? rawText
          : `Server returned status ${res.status}: ${res.statusText}`,
      };
    }

    let errorMessage = errorData.message || errorData.error || `Request failed with status ${res.status}`;
    if (
      /FUNCTION_INVOCATION_FAILED|ERR_MODULE_NOT_FOUND|<!doctype|<html|bom1::|PGRST\d/i.test(
        String(errorMessage)
      )
    ) {
      errorMessage = 'Service temporarily unavailable. Please try again shortly.';
    }
    if (res.status === 429 || (typeof errorMessage === 'string' && errorMessage.toLowerCase().includes('rate'))) {
      errorMessage = 'Rate limit exceeded. Please wait a moment before trying again.';
    }

    const errObj = new Error(errorMessage) as any;
    errObj.status = errorData.status || res.status;
    errObj.errorCode = errorData.code;
    errObj.requestCount = errorData.requestCount;
    errObj.requestLimitReached = errorData.requestLimitReached;
    errObj.code = res.status;

    if (res.status === 401 && !endpoint.includes('/auth/login') && !endpoint.includes('/auth/refresh')) {
      errObj.isSessionExpired = true;
      const { token: currentToken, logout } = useAuthStore.getState();
      if (currentToken) {
        logout();
      }
    }

    throw errObj;
  }

  const rawSuccessText = await res.text();
  if (!rawSuccessText || !rawSuccessText.trim()) {
    return null as T;
  }
  try {
    return JSON.parse(rawSuccessText);
  } catch {
    return rawSuccessText as unknown as T;
  }
}

// ============================================================================
// Smart Client Query Cache & In-Flight Request Deduplication Layer
// ============================================================================
interface CacheEntry {
  data: any;
  timestamp: number;
}

const queryCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<any>>();
const DEFAULT_API_TTL_MS = 15 * 1000; // 15 seconds SWR memory window for GET requests

export interface ApiGetOptions {
  params?: Record<string, any>;
  ttl?: number;
  forceFresh?: boolean;
  signal?: AbortSignal;
}

function invalidateMatchingCache(pattern?: string | RegExp) {
  if (!pattern) {
    queryCache.clear();
    return;
  }
  for (const key of queryCache.keys()) {
    if (typeof pattern === 'string') {
      if (key.includes(pattern)) {
        queryCache.delete(key);
      }
    } else if (pattern.test(key)) {
      queryCache.delete(key);
    }
  }
}

const BADGE_AFFECTING_PREFIXES = [
  '/notifications',
  '/access-requests',
  '/security',
  '/attendance',
  '/repair-transfers',
  '/technician-manager',
  '/repairs',
  '/repair',
  '/users',
  '/staff',
  '/admin',
];

function emitBadgeRefresh(endpoint: string) {
  if (typeof window === 'undefined') return;
  const lower = endpoint.toLowerCase();
  if (BADGE_AFFECTING_PREFIXES.some((prefix) => lower.includes(prefix))) {
    window.dispatchEvent(new CustomEvent('mts-badges-refresh', { detail: { endpoint } }));
  }
}

function autoInvalidateForMutation(endpoint: string) {
  const lower = endpoint.toLowerCase();
  if (lower.includes('/couriers') || lower.includes('/courier')) {
    invalidateMatchingCache('/couriers');
    invalidateMatchingCache('/courier');
    invalidateMatchingCache('/repairs');
    invalidateMatchingCache('/repair');
    invalidateMatchingCache('/customers');
    invalidateMatchingCache('/dashboard');
  } else if (lower.includes('/repair-transfers') || lower.includes('/technician-manager')) {
    invalidateMatchingCache('/repair-transfers');
    invalidateMatchingCache('/technician-manager');
    invalidateMatchingCache('/repairs');
    invalidateMatchingCache('/repair');
    invalidateMatchingCache('/couriers');
    invalidateMatchingCache('/dashboard');
  } else if (lower.includes('/repairs') || lower.includes('/repair')) {
    invalidateMatchingCache('/repairs');
    invalidateMatchingCache('/repair');
    invalidateMatchingCache('/couriers');
    invalidateMatchingCache('/technician-manager');
    invalidateMatchingCache('/repair-transfers');
    invalidateMatchingCache('/dashboard');
    invalidateMatchingCache('/customers');
  } else if (lower.includes('/access-requests') || lower.includes('/security')) {
    invalidateMatchingCache('/access-requests');
    invalidateMatchingCache('/security');
    invalidateMatchingCache('/users');
    invalidateMatchingCache('/dashboard');
  } else if (lower.includes('/notifications')) {
    invalidateMatchingCache('/notifications');
    invalidateMatchingCache('/dashboard');
  } else if (lower.includes('/customer')) {
    invalidateMatchingCache('/customers');
    invalidateMatchingCache('/customer');
    invalidateMatchingCache('/dashboard');
  } else if (lower.includes('/attendance')) {
    invalidateMatchingCache('/attendance');
    invalidateMatchingCache('/dashboard');
  } else if (lower.includes('/shop')) {
    invalidateMatchingCache('/shop');
    invalidateMatchingCache('/public/shop');
    invalidateMatchingCache('/products');
    invalidateMatchingCache('/public/products');
    invalidateMatchingCache('/dashboard');
  } else if (lower.includes('/inventory') || lower.includes('/products')) {
    invalidateMatchingCache('/inventory');
    invalidateMatchingCache('/products');
    invalidateMatchingCache('/shop');
    invalidateMatchingCache('/public/shop');
    invalidateMatchingCache('/dashboard');
  } else if (lower.includes('/sms')) {
    invalidateMatchingCache('/sms');
    invalidateMatchingCache('/dashboard');
  } else if (lower.includes('/slides-cms') || lower.includes('/promotional-banners')) {
    invalidateMatchingCache('/slides-cms');
    invalidateMatchingCache('/admin/slides-cms');
    invalidateMatchingCache('/public/promotional-banners');
  } else if (lower.includes('/system-theme')) {
    invalidateMatchingCache('/system-theme');
    invalidateMatchingCache('/public/system-theme');
    invalidateMatchingCache('/admin/system-theme');
  } else if (lower.includes('/users') || lower.includes('/staff') || lower.includes('/admin')) {
    invalidateMatchingCache('/users');
    invalidateMatchingCache('/staff');
    invalidateMatchingCache('/admin');
    invalidateMatchingCache('/security');
    invalidateMatchingCache('/attendance');
    invalidateMatchingCache('/dashboard');
  } else {
    invalidateMatchingCache('/dashboard');
  }

  emitBadgeRefresh(endpoint);
}

function buildScopedCacheKey(url: string): string {
  const isPublic = url.startsWith('/public/') || url === '/public' || url === '/health';
  if (isPublic) return `pub:${url}`;
  const uid = useAuthStore.getState().user?.id || 'anon';
  return `u:${uid}:${url}`;
}

export const api = {
  get: <T = any>(endpoint: string, options?: ApiGetOptions): Promise<T> => {
    let url = endpoint;
    if (options?.params) {
      const searchParams = new URLSearchParams();
      Object.entries(options.params).forEach(([key, val]) => {
        if (val !== undefined && val !== null && val !== '') {
          searchParams.append(key, String(val));
        }
      });
      const qs = searchParams.toString();
      if (qs) {
        url += (url.includes('?') ? '&' : '?') + qs;
      }
    }

    const ttl = options?.ttl ?? DEFAULT_API_TTL_MS;
    const forceFresh = Boolean(options?.forceFresh);
    const cacheKey = buildScopedCacheKey(url);

    // 1. Check in-memory query cache if not forcing fresh fetch
    if (!forceFresh) {
      const cached = queryCache.get(cacheKey);
      if (cached && Date.now() - cached.timestamp < ttl) {
        return Promise.resolve(cached.data as T);
      }
    }

    // 2. In-flight request deduplication: reuse running promise when no custom AbortSignal is supplied
    if (!options?.signal && inFlightRequests.has(cacheKey)) {
      return inFlightRequests.get(cacheKey)!;
    }

    const promise = request<T>(url, options?.signal ? { signal: options.signal } : {})
      .then((data) => {
        if (data !== null && data !== undefined) {
          queryCache.set(cacheKey, { data, timestamp: Date.now() });
        }
        return data;
      })
      .finally(() => {
        if (!options?.signal) {
          inFlightRequests.delete(cacheKey);
        }
      });

    if (!options?.signal) {
      inFlightRequests.set(cacheKey, promise);
    }
    return promise;
  },

  invalidate: (pattern?: string | RegExp) => {
    invalidateMatchingCache(pattern);
  },

  clearCache: () => {
    queryCache.clear();
    inFlightRequests.clear();
  },

  getBlob: async (endpoint: string, options: any = {}) => {
    const { token } = useAuthStore.getState();
    const deviceId = getDeviceIdentifier();
    const headers = {
      'X-Requested-With': 'XMLHttpRequest',
      ...options.headers,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(deviceId ? { 'x-device-identifier': deviceId } : {}),
    };
    let res = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      headers,
      credentials: 'include'
    });
    if (res.status === 401 && (token || useAuthStore.getState().user) && !endpoint.includes('/auth/refresh')) {
      const newToken = await doRefreshToken();
      if (newToken) {
        res = await fetch(`${API_BASE}${endpoint}`, {
          ...options,
          headers: {
            'X-Requested-With': 'XMLHttpRequest',
            ...options.headers,
            Authorization: `Bearer ${newToken}`,
            ...(deviceId ? { 'x-device-identifier': deviceId } : {}),
          },
          credentials: 'include'
        });
      }
    }
    if (!res.ok) {
      let errText = await res.text().catch(() => '');
      let errMsg = 'Failed to download file';
      try {
        const errJson = JSON.parse(errText);
        errMsg = errJson.error || errJson.message || errMsg;
      } catch {
        errMsg = errText || errMsg;
      }
      throw new Error(errMsg);
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      throw new Error('Downloaded file was empty.');
    }
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
      const text = new TextDecoder().decode(arrayBuffer);
      let errMsg = 'Server returned an unexpected response instead of a downloadable file.';
      try {
        const parsed = JSON.parse(text);
        errMsg = parsed.error || parsed.message || errMsg;
      } catch {
        // non-JSON HTML fallback page
      }
      throw new Error(errMsg);
    }

    return new Blob([arrayBuffer], {
      type: contentType || 'application/octet-stream',
    });
  },

  download: async (endpoint: string, fallbackFilename?: string) => {
    const { token } = useAuthStore.getState();
    const deviceId = getDeviceIdentifier();
    const headers: Record<string, string> = {
      'X-Requested-With': 'XMLHttpRequest',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(deviceId ? { 'x-device-identifier': deviceId } : {}),
    };
    let res = await fetch(`${API_BASE}${endpoint}`, {
      method: 'GET',
      headers,
      credentials: 'include'
    });
    if (res.status === 401 && (token || useAuthStore.getState().user) && !endpoint.includes('/auth/refresh')) {
      const newToken = await doRefreshToken();
      if (newToken) {
        res = await fetch(`${API_BASE}${endpoint}`, {
          method: 'GET',
          headers: {
            'X-Requested-With': 'XMLHttpRequest',
            Authorization: `Bearer ${newToken}`,
            ...(deviceId ? { 'x-device-identifier': deviceId } : {}),
          },
          credentials: 'include'
        });
      }
    }
    if (!res.ok) {
      let errText = await res.text().catch(() => '');
      let errMsg = 'Failed to download file';
      try {
        const errJson = JSON.parse(errText);
        errMsg = errJson.error || errJson.message || errMsg;
      } catch {
        errMsg = errText || errMsg;
      }
      throw new Error(errMsg);
    }

    const disposition = res.headers.get('content-disposition');
    let filename = fallbackFilename || 'download.xlsx';
    if (disposition && disposition.includes('filename=')) {
      const match = disposition.match(/filename="?([^";]+)"?/i);
      if (match && match[1]) {
        filename = match[1].trim();
      }
    }

    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength === 0) {
      throw new Error('Downloaded file was empty.');
    }

    if (contentType.includes('text/html') || contentType.includes('application/json')) {
      const text = new TextDecoder().decode(arrayBuffer);
      let errMsg = 'Server returned an invalid document response instead of the requested file.';
      try {
        const parsed = JSON.parse(text);
        errMsg = parsed.error || parsed.message || errMsg;
      } catch {
        // HTML response (e.g. proxy fallback)
      }
      throw new Error(errMsg);
    }

    const lowerName = filename.toLowerCase();
    const bytes = new Uint8Array(arrayBuffer);
    if (
      lowerName.endsWith('.xlsx') &&
      (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b)
    ) {
      throw new Error('Downloaded Excel workbook is invalid or corrupted.');
    }

    const resolvedMimeType = lowerName.endsWith('.xlsx')
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : lowerName.endsWith('.csv')
        ? 'text/csv;charset=utf-8'
        : contentType || 'application/octet-stream';

    const blob = new Blob([arrayBuffer], { type: resolvedMimeType });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.style.display = 'none';
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    window.setTimeout(() => {
      window.URL.revokeObjectURL(url);
      a.remove();
    }, 1500);
  },

  post: async <T = any>(endpoint: string, data?: any, options: any = {}): Promise<T> => {
    const isFormData = data instanceof FormData;
    const res = await request<T>(endpoint, {
      method: 'POST',
      headers: isFormData ? {} : { 'Content-Type': 'application/json', ...options.headers },
      body: isFormData ? data : data !== undefined ? JSON.stringify(data) : undefined,
      ...options
    });
    autoInvalidateForMutation(endpoint);
    return res;
  },

  put: async <T = any>(endpoint: string, data?: any): Promise<T> => {
    const res = await request<T>(endpoint, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: data !== undefined ? JSON.stringify(data) : undefined,
    });
    autoInvalidateForMutation(endpoint);
    return res;
  },

  patch: async <T = any>(endpoint: string, data?: any): Promise<T> => {
    const res = await request<T>(endpoint, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: data !== undefined ? JSON.stringify(data) : undefined,
    });
    autoInvalidateForMutation(endpoint);
    return res;
  },

  delete: async <T = any>(endpoint: string, data?: any): Promise<T> => {
    const res = await request<T>(endpoint, {
      method: 'DELETE',
      headers: data ? { 'Content-Type': 'application/json' } : {},
      body: data ? JSON.stringify(data) : undefined
    });
    autoInvalidateForMutation(endpoint);
    return res;
  },
};

registerSessionResetHandler(() => {
  api.clearCache();
});