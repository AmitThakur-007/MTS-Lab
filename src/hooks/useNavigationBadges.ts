import { useState, useEffect, useCallback, useRef } from 'react';
import { api } from '@/services/api';
import { useRealtimeSync } from '@/services/realtime';
import { normalizeBadgeCount } from '@/components/common/NavCountBadge';
import { toast } from 'sonner';
import { isSessionExpiredError, toLoadErrorState, type LoadErrorState } from '@/lib/loadError';
import {
  normalizeRole,
  isTechnicianRole as checkTechnicianRole,
  isManagementRole as checkManagementRole,
  hasAnyRole,
} from '@/lib/roles';

export interface NavigationBadgeCounts {
  unreadNotifications: number;
  attendance: number;
  transfers: number;
  technicianManager: number;
  securitySurveillance: number;
}

export type BadgeSyncStatus = 'idle' | 'loading' | 'ready' | 'error';

const ZERO_BADGE_COUNTS: NavigationBadgeCounts = {
  unreadNotifications: 0,
  attendance: 0,
  transfers: 0,
  technicianManager: 0,
  securitySurveillance: 0,
};

const ATTENDANCE_NAV_ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'MANAGER',
  'RECEPTIONIST',
  'ACCOUNTANT',
  'HEAD_TECHNICIAN',
  'LEAD_TECHNICIAN',
  'TECHNICIAN',
  'TECHNICAL_ASSISTANT',
];

function safePositiveOrZero(value: unknown): number {
  return normalizeBadgeCount(value) ?? 0;
}

/**
 * Resolves the authoritative badge count for a given navigation item and user role.
 */
export function resolveBadgeCountForNavItem(
  itemName: string,
  counts: NavigationBadgeCounts,
  role?: string | null
): number {
  const normalized = normalizeRole(role);
  switch (itemName) {
    case 'Security & Surveillance':
    case 'Access Requests':
      return hasAnyRole(normalized, ['SUPER_ADMIN', 'ADMIN'])
        ? safePositiveOrZero(counts.securitySurveillance)
        : 0;
    case 'Attendance':
      return hasAnyRole(normalized, ATTENDANCE_NAV_ROLES)
        ? safePositiveOrZero(counts.attendance)
        : 0;
    case 'Transfers':
      return checkTechnicianRole(normalized)
        ? safePositiveOrZero(counts.transfers)
        : 0;
    case 'Technician Manager':
      return checkManagementRole(normalized)
        ? safePositiveOrZero(counts.technicianManager)
        : 0;
    default:
      return 0;
  }
}

export interface UseNavigationBadgesUser {
  id?: string | null;
  role?: string | null;
}

const BADGE_REALTIME_ENTITIES = [
  'notification',
  'accessRequest',
  'repair',
  'user',
  'attendance',
  'repair_transfer',
];

export function useNavigationBadges(user?: UseNavigationBadgesUser | null) {
  const normalizedRole = normalizeRole(user?.role);
  const userId = user?.id || null;
  const userKey = userId ? `${userId}:${normalizedRole}` : '';

  const [counts, setCounts] = useState<NavigationBadgeCounts>(ZERO_BADGE_COUNTS);
  const [notifications, setNotifications] = useState<any[]>([]);
  const [status, setStatus] = useState<BadgeSyncStatus>('idle');
  const [notificationsLoading, setNotificationsLoading] = useState<boolean>(Boolean(userKey));
  const [notificationsLoaded, setNotificationsLoaded] = useState<boolean>(false);
  const [notificationsError, setNotificationsError] = useState<LoadErrorState | null>(null);
  const [badgesError, setBadgesError] = useState<LoadErrorState | null>(null);

  const requestSeqRef = useRef(0);
  const activeUserKeyRef = useRef(userKey);
  const hasValidatedCountsRef = useRef(false);
  const hasLoadedNotificationsRef = useRef(false);
  const localRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastVisibilityRefreshRef = useRef(0);
  const notificationsRef = useRef<any[]>([]);
  const countsRef = useRef<NavigationBadgeCounts>(ZERO_BADGE_COUNTS);
  const inFlightNotificationIdsRef = useRef<Set<string>>(new Set());
  const markingAllInFlightRef = useRef(false);

  notificationsRef.current = notifications;
  countsRef.current = counts;

  // Clear counts immediately when user changes or logs out to prevent cross-session leakage
  useEffect(() => {
    activeUserKeyRef.current = userKey;
    requestSeqRef.current += 1;
    hasValidatedCountsRef.current = false;
    hasLoadedNotificationsRef.current = false;
    setCounts(ZERO_BADGE_COUNTS);
    setNotifications([]);
    setStatus(userKey ? 'loading' : 'idle');
    setNotificationsLoading(Boolean(userKey));
    setNotificationsLoaded(false);
    setNotificationsError(null);
    setBadgesError(null);
  }, [userKey]);

  const refreshBadges = useCallback(async (opts?: { force?: boolean }) => {
    if (!userId) {
      setCounts(ZERO_BADGE_COUNTS);
      setNotifications([]);
      setStatus('idle');
      setNotificationsLoading(false);
      setNotificationsLoaded(false);
      setNotificationsError(null);
      setBadgesError(null);
      return;
    }

    const expectedUserKey = `${userId}:${normalizedRole}`;
    const seq = ++requestSeqRef.current;
    const force = Boolean(opts?.force);

    if (!hasValidatedCountsRef.current) {
      setStatus('loading');
    }
    if (!hasLoadedNotificationsRef.current) {
      setNotificationsLoading(true);
    }

    const fetchOptions = force ? { forceFresh: true, ttl: 0 } : { ttl: 4000 };
    const [badgesRes, notifRes] = await Promise.allSettled([
      api.get<Partial<NavigationBadgeCounts>>('/dashboard/nav-badges', fetchOptions),
      api.get<any>('/notifications', fetchOptions),
    ]);

    // Ignore stale responses from previous requests or previous user sessions
    if (seq !== requestSeqRef.current || activeUserKeyRef.current !== expectedUserKey) {
      return;
    }

    // Do not set error state when session expired (401 redirect handles it)
    if (
      (badgesRes.status === 'rejected' && isSessionExpiredError(badgesRes.reason)) ||
      (notifRes.status === 'rejected' && isSessionExpiredError(notifRes.reason))
    ) {
      setNotificationsLoading(false);
      return;
    }

    if (notifRes.status === 'fulfilled') {
      const rawNotifs = notifRes.value;
      const isValidList = Array.isArray(rawNotifs) || Array.isArray(rawNotifs?.notifications);
      if (isValidList) {
        const list = Array.isArray(rawNotifs) ? rawNotifs : rawNotifs.notifications;
        hasLoadedNotificationsRef.current = true;
        setNotifications(list);
        setNotificationsLoaded(true);
        setNotificationsError(null);
      } else {
        setNotificationsError(toLoadErrorState(rawNotifs));
      }
    } else {
      setNotificationsError(toLoadErrorState(notifRes.reason));
    }
    setNotificationsLoading(false);

    if (badgesRes.status === 'fulfilled' && badgesRes.value && typeof badgesRes.value === 'object') {
      const payload = badgesRes.value;
      hasValidatedCountsRef.current = true;
      setBadgesError(null);
      setCounts({
        unreadNotifications: safePositiveOrZero(payload.unreadNotifications),
        attendance: safePositiveOrZero(payload.attendance),
        transfers: safePositiveOrZero(payload.transfers),
        technicianManager: safePositiveOrZero(payload.technicianManager),
        securitySurveillance: safePositiveOrZero(payload.securitySurveillance),
      });
      setStatus('ready');
    } else {
      // Preserve last validated counts on transient network failure instead of resetting to 0
      setBadgesError(toLoadErrorState(badgesRes.status === 'rejected' ? badgesRes.reason : badgesRes.value));
      setStatus((prev) => (hasValidatedCountsRef.current ? prev : 'error'));
    }
  }, [userId, normalizedRole]);

  // Initial fetch on mount or user change (benefits from 4s in-flight/TTL cache deduplication)
  useEffect(() => {
    if (!userKey) return;
    refreshBadges({ force: false });
  }, [userKey, refreshBadges]);

  // Real-time cross-device synchronization via Supabase Realtime
  useRealtimeSync(BADGE_REALTIME_ENTITIES, () => {
    refreshBadges({ force: true });
  }, { enabled: Boolean(userId) });

  // Instant refresh on same-client mutations (mark read, approve, reject, assign, transfer, etc.)
  useEffect(() => {
    if (typeof window === 'undefined' || !userId) return;

    const handleLocalRefresh = () => {
      if (localRefreshTimerRef.current) {
        clearTimeout(localRefreshTimerRef.current);
      }
      localRefreshTimerRef.current = setTimeout(() => {
        refreshBadges({ force: true });
      }, 100);
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        const now = Date.now();
        if (now - lastVisibilityRefreshRef.current < 15000) return;
        lastVisibilityRefreshRef.current = now;
        refreshBadges({ force: false });
      }
    };

    window.addEventListener('mts-badges-refresh', handleLocalRefresh);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('mts-badges-refresh', handleLocalRefresh);
      document.removeEventListener('visibilitychange', handleVisibility);
      if (localRefreshTimerRef.current) {
        clearTimeout(localRefreshTimerRef.current);
      }
    };
  }, [userId, refreshBadges]);

  const markAllNotificationsRead = useCallback(async () => {
    if (markingAllInFlightRef.current) return;
    markingAllInFlightRef.current = true;

    const previousNotifications = notificationsRef.current;
    const previousCounts = countsRef.current;

    // Immediate optimistic update
    setNotifications((prev) =>
      Array.isArray(prev) ? prev.map((n) => ({ ...n, isRead: true, read: true })) : []
    );
    setCounts((prev) => ({ ...prev, unreadNotifications: 0 }));

    try {
      await api.post('/notifications/mark-all-read', {});
    } catch (err: any) {
      // Exact rollback on failure
      setNotifications(previousNotifications);
      setCounts(previousCounts);
      toast.error(err?.message || 'Could not mark notifications as read.');
      throw err;
    } finally {
      markingAllInFlightRef.current = false;
    }
  }, []);

  const markNotificationRead = useCallback(async (notificationId: string) => {
    if (!notificationId || inFlightNotificationIdsRef.current.has(notificationId)) return;
    inFlightNotificationIdsRef.current.add(notificationId);

    const previousNotifications = notificationsRef.current;
    const previousCounts = countsRef.current;
    const target = previousNotifications.find((n) => n.id === notificationId);
    const wasUnread = Boolean(target && !target.isRead && !target.read);

    // Immediate optimistic update
    setNotifications((prev) =>
      Array.isArray(prev)
        ? prev.map((n) => (n.id === notificationId ? { ...n, isRead: true, read: true } : n))
        : []
    );
    if (wasUnread) {
      setCounts((prev) => ({
        ...prev,
        unreadNotifications: Math.max(0, prev.unreadNotifications - 1),
      }));
    }

    try {
      await api.post(`/notifications/${notificationId}/read`, {});
    } catch (err: any) {
      // Exact rollback on failure
      setNotifications(previousNotifications);
      setCounts(previousCounts);
      toast.error(err?.message || 'Failed to mark notification as read.');
      throw err;
    } finally {
      inFlightNotificationIdsRef.current.delete(notificationId);
    }
  }, []);

  return {
    counts,
    notifications,
    status,
    notificationsLoading,
    notificationsLoaded,
    notificationsError,
    badgesError,
    unreadCount: counts.unreadNotifications,
    pendingAccessCount: counts.securitySurveillance,
    pendingAttendanceCount: counts.attendance,
    pendingTransferCount: checkTechnicianRole(normalizedRole)
      ? counts.transfers
      : checkManagementRole(normalizedRole)
      ? counts.technicianManager
      : 0,
    refreshBadges,
    markAllNotificationsRead,
    markNotificationRead,
  };
}
