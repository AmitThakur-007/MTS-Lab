import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useAuthStore } from '@/store/authStore';
import { api } from '@/services/api';
import { useRealtimeSync } from '@/services/realtime';
import { OverviewData } from '@/components/dashboard/overview/types';
import { OverviewHeader } from '@/components/dashboard/overview/OverviewHeader';
import { SuperAdminOverview } from '@/components/dashboard/overview/SuperAdminOverview';
import { AdminOverview } from '@/components/dashboard/overview/AdminOverview';
import { ManagerOverview } from '@/components/dashboard/overview/ManagerOverview';
import { HeadTechnicianOverview } from '@/components/dashboard/overview/HeadTechnicianOverview';
import { TechnicianOverview } from '@/components/dashboard/overview/TechnicianOverview';
import { ReceptionistOverview } from '@/components/dashboard/overview/ReceptionistOverview';
import { AccountantOverview } from '@/components/dashboard/overview/AccountantOverview';
import { InventoryManagerOverview } from '@/components/dashboard/overview/InventoryManagerOverview';
import { CustomerOverview } from '@/components/dashboard/overview/CustomerOverview';
import { OverviewLoadingSkeleton } from '@/components/dashboard/overview/OverviewLoadingSkeleton';
import { OverviewErrorState } from '@/components/dashboard/overview/OverviewErrorState';
import { ErrorState } from '@/components/common/ErrorState';
import { isSessionExpiredError, toLoadErrorState, type LoadErrorState } from '@/lib/loadError';

import { useDashboardCache } from '@/store/dashboardCache';
import { normalizeRole } from '@/lib/roles';

export default function Overview() {
  const { user } = useAuthStore();
  const cachedOverview = useDashboardCache.getState().overview;
  const hasValidCache = cachedOverview.userId === user?.id && Boolean(cachedOverview.data);

  const [data, setData] = useState<OverviewData | null>(hasValidCache ? cachedOverview.data : null);
  const [loading, setLoading] = useState(!hasValidCache);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<LoadErrorState | null>(null);
  const fetchSeqRef = useRef(0);
  const lastUserIdRef = useRef<string | undefined>(user?.id);

  const fetchOverview = useCallback(async (showSkeleton = false) => {
    if (!useAuthStore.getState().token) return;
    const seq = ++fetchSeqRef.current;
    if (showSkeleton) {
      setLoading(true);
      setError(null);
    } else {
      setRefreshing(true);
    }
    try {
      const res = await api.get<OverviewData>('/dashboard/overview');
      if (seq !== fetchSeqRef.current) return;
      if (res && typeof res === 'object') {
        setData(res);
        setError(null);
        useDashboardCache.getState().setOverview(res, user?.id);
      } else {
        throw new Error('Invalid data payload received from server.');
      }
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      if (isSessionExpiredError(err) || !useAuthStore.getState().token) {
        return;
      }
      console.error('[OVERVIEW FETCH ERROR]', err);
      setError(toLoadErrorState(err));
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [user?.id]);

  useEffect(() => {
    if (lastUserIdRef.current !== user?.id) {
      lastUserIdRef.current = user?.id;
      fetchSeqRef.current += 1;
      setData(null);
      setError(null);
      setRefreshing(false);
      setLoading(true);
      fetchOverview(true);
      return;
    }
    if (hasValidCache) {
      // Data already shown immediately from cache; check if stale (> 60s) for quiet revalidation
      if (useDashboardCache.getState().isStale('overview', user?.id, 60 * 1000)) {
        fetchOverview(false);
      }
    } else {
      fetchOverview(true);
    }
  }, [fetchOverview, hasValidCache, user?.id]);

  // Real-time synchronization when any database event occurs
  useRealtimeSync(['repair', 'payment', 'product', 'user', 'attendance', 'transfer', 'inventory', 'sync'], () => {
    fetchOverview(false);
  });

  if (loading && !data) {
    return (
      <div className="max-w-7xl 2xl:max-w-[1600px] w-full min-w-0 mx-auto px-1 sm:px-4 py-4 sm:py-6">
        <OverviewLoadingSkeleton role={user?.role} />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="max-w-7xl 2xl:max-w-[1600px] w-full min-w-0 mx-auto px-1 sm:px-4 py-4 sm:py-6">
        <OverviewErrorState
          error={error.message}
          onRetry={error.forbidden ? undefined : () => fetchOverview(true)}
        />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="max-w-7xl 2xl:max-w-[1600px] w-full min-w-0 mx-auto px-1 sm:px-4 py-4 sm:py-6">
        <OverviewErrorState
          error="Dashboard overview data is unavailable right now. Please retry."
          onRetry={() => fetchOverview(true)}
        />
      </div>
    );
  }

  const role = normalizeRole(data.role || user?.role || 'USER');

  const renderRoleDashboard = () => {
    switch (role) {
      case 'SUPER_ADMIN':
        return <SuperAdminOverview data={data} />;
      case 'ADMIN':
        return <AdminOverview data={data} />;
      case 'MANAGER':
        return <ManagerOverview data={data} />;
      case 'HEAD_TECHNICIAN':
      case 'LEAD_TECHNICIAN':
        return <HeadTechnicianOverview data={data} />;
      case 'TECHNICIAN':
      case 'TECHNICAL_ASSISTANT':
        return <TechnicianOverview data={data} />;
      case 'ACCOUNTANT':
        return <AccountantOverview data={data} />;
      case 'INVENTORY_MANAGER':
        return <InventoryManagerOverview data={data} />;
      case 'CUSTOMER':
      case 'USER':
        return <CustomerOverview data={data} />;
      case 'RECEPTIONIST':
      default:
        return <ReceptionistOverview data={data} />;
    }
  };

  return (
    <div className="max-w-7xl 2xl:max-w-[1600px] w-full min-w-0 mx-auto px-1 sm:px-4 py-4 sm:py-6 pb-20">
      <OverviewHeader data={data} loading={loading || refreshing} onRefresh={() => fetchOverview(false)} />
      {error && (
        <div className="mb-4">
          <ErrorState
            inline
            title="Couldn't refresh dashboard overview"
            message={error.message}
            onRetry={error.forbidden ? undefined : () => fetchOverview(false)}
            isRetrying={refreshing}
          />
        </div>
      )}
      {renderRoleDashboard()}
    </div>
  );
}
