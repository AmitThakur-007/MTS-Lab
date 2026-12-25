import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { api } from '@/services/api';
import { useRealtimeSync } from '@/services/realtime';
import { useRepairCache } from '@/store/repairCache';
import { useAuthStore } from '@/store/authStore';
import RepairRecordDetail from '@/components/repair/RepairRecordDetail';
import { RepairDetailsSkeleton } from '@/components/common/SkeletonLoaders';
import { ErrorState } from '@/components/common/ErrorState';
import { isTechnicianRole } from '@/lib/roles';
import { isForbiddenError, isSessionExpiredError, toLoadErrorState } from '@/lib/loadError';

const SMS_VIEW_ROLES = new Set(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'RECEPTIONIST']);

function filterActiveTechnicians(staffData: any[]): any[] {
  return Array.isArray(staffData)
    ? staffData.filter((s: any) => isTechnicianRole(s.role) && s.isActive !== false)
    : [];
}

function findCachedRepair(idOrNumber: string | undefined, currentUserId?: string | null) {
  if (!idOrNumber) return null;
  const cache = useRepairCache.getState();
  if (cache.userId && currentUserId && cache.userId !== currentUserId) {
    return null;
  }
  return (
    cache.repairs.find(
      (r: any) => r?.id === idOrNumber || String(r?.repairNumber) === String(idOrNumber)
    ) || null
  );
}

export default function RepairDetails() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const canViewSmsLogs = SMS_VIEW_ROLES.has(String(user?.role || '').toUpperCase().trim());

  const [repair, setRepair] = useState<any>(() => findCachedRepair(id, user?.id));
  const [technicians, setTechnicians] = useState<any[]>(() =>
    filterActiveTechnicians(useRepairCache.getState().staffList)
  );
  const [notes, setNotes] = useState<any[]>([]);
  const [smsHistory, setSmsHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(() => !findCachedRepair(id, user?.id));
  const [refreshing, setRefreshing] = useState(false);
  const [notesLoading, setNotesLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [errorForbidden, setErrorForbidden] = useState(false);
  const [notesError, setNotesError] = useState<string | null>(null);

  const fetchSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const repairRef = useRef<any>(repair);
  repairRef.current = repair;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handleGoBack = useCallback(() => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/dashboard/repairs');
    }
  }, [navigate]);

  const fetchNotesAndComms = useCallback(
    async (resolvedRepairId: string, seqId: number) => {
      if (!resolvedRepairId) return;
      if (mountedRef.current) {
        setNotesLoading(true);
        setNotesError(null);
      }

      try {
        const [notesResult, smsResult] = await Promise.allSettled([
          api.get(`/repairs/${resolvedRepairId}/notes`),
          canViewSmsLogs
            ? api.get(`/repairs/${resolvedRepairId}/sms-logs`)
            : Promise.resolve([]),
        ]);

        if (!mountedRef.current || seqId !== fetchSeqRef.current) return;

        if (notesResult.status === 'fulfilled') {
          setNotes(Array.isArray(notesResult.value) ? notesResult.value : []);
          setNotesError(null);
        } else {
          setNotesError(
            notesResult.reason?.message || 'Unable to load communication & technical notes.'
          );
        }

        if (smsResult.status === 'fulfilled') {
          setSmsHistory(Array.isArray(smsResult.value) ? smsResult.value : []);
        }
      } finally {
        if (mountedRef.current && seqId === fetchSeqRef.current) {
          setNotesLoading(false);
        }
      }
    },
    [canViewSmsLogs]
  );

  const fetchData = useCallback(
    async (options: { background?: boolean; forceStaffRefresh?: boolean } = {}) => {
      if (!id) {
        setLoading(false);
        setNotesLoading(false);
        setError('Repair not found.');
        setErrorForbidden(false);
        return;
      }

      const seqId = ++fetchSeqRef.current;
      const isBackground = Boolean(options.background);
      const cachedStaff = useRepairCache.getState().staffList;
      const shouldFetchStaff = options.forceStaffRefresh || !cachedStaff || cachedStaff.length === 0;

      if (!isBackground) {
        setError(null);
        setErrorForbidden(false);
        setRefreshing(true);
      } else {
        setRefreshing(true);
      }

      try {
        const [repairResult, staffResult, earlyNotesResult] = await Promise.allSettled([
          api.get(`/repairs/${id}`),
          shouldFetchStaff ? api.get('/staff') : Promise.resolve(cachedStaff),
          api.get(`/repairs/${id}/notes`),
        ]);

        if (!mountedRef.current || seqId !== fetchSeqRef.current) return;

        if (repairResult.status === 'rejected' || !repairResult.value) {
          const reason = repairResult.status === 'rejected' ? repairResult.reason : null;
          if (reason && (isSessionExpiredError(reason) || !useAuthStore.getState().token)) {
            return;
          }
          const loadErr = reason
            ? toLoadErrorState(reason)
            : { message: 'Repair not found.', forbidden: false };
          const forbidden = Boolean(loadErr.forbidden || isForbiddenError(reason));

          if (!repairRef.current || !isBackground) {
            setError(loadErr.message);
            setErrorForbidden(forbidden);
          } else {
            toast.error(loadErr.message);
          }
          return;
        }

        const repairData = repairResult.value;
        setRepair(repairData);
        setError(null);

        if (repairData && (repairData.id || repairData.repairNumber)) {
          useRepairCache
            .getState()
            .updateRepair(repairData.id || repairData.repairNumber, repairData);
        }

        if (staffResult.status === 'fulfilled' && Array.isArray(staffResult.value)) {
          if (shouldFetchStaff) {
            useRepairCache.getState().setStaffList(staffResult.value);
          }
          setTechnicians(filterActiveTechnicians(staffResult.value));
        }

        const canonicalId = repairData.id || id;
        const usedRepairNumberInUrl = Boolean(repairData.id && repairData.id !== id);

        if (earlyNotesResult.status === 'fulfilled' && !usedRepairNumberInUrl) {
          setNotes(Array.isArray(earlyNotesResult.value) ? earlyNotesResult.value : []);
          setNotesError(null);
          setNotesLoading(false);

          if (canViewSmsLogs && canonicalId) {
            api
              .get(`/repairs/${canonicalId}/sms-logs`)
              .then((logs) => {
                if (mountedRef.current && seqId === fetchSeqRef.current) {
                  setSmsHistory(Array.isArray(logs) ? logs : []);
                }
              })
              .catch(() => {});
          }
        } else {
          await fetchNotesAndComms(canonicalId, seqId);
        }
      } catch (err: any) {
        if (!mountedRef.current || seqId !== fetchSeqRef.current) return;
        if (isSessionExpiredError(err) || !useAuthStore.getState().token) {
          return;
        }
        const loadErr = toLoadErrorState(err);
        if (!repairRef.current || !options.background) {
          setError(loadErr.message);
          setErrorForbidden(Boolean(loadErr.forbidden));
        } else {
          toast.error(loadErr.message);
        }
      } finally {
        if (mountedRef.current && seqId === fetchSeqRef.current) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [id, canViewSmsLogs, fetchNotesAndComms]
  );

  // Reset & hydrate from cache immediately when navigating between repair records
  useEffect(() => {
    const cached = findCachedRepair(id, user?.id);
    setError(null);
    setErrorForbidden(false);
    setNotesError(null);
    setSmsHistory([]);

    if (cached) {
      setRepair(cached);
      setNotes([]);
      setNotesLoading(true);
      setLoading(false);
      fetchData({ background: true });
    } else {
      setRepair(null);
      setNotes([]);
      setNotesLoading(true);
      setLoading(true);
      fetchData({ background: false });
    }
    // Intentionally triggered on route param / user change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, user?.id]);

  useRealtimeSync(
    ['repair', 'technicianNote', 'repairLog', 'notification', 'repairTransfer', 'payment', 'user', 'sync'],
    (event) => {
      if (
        !event.id ||
        event.id === id ||
        event.id === repair?.id ||
        event.data?.id === id ||
        event.data?.repairId === id ||
        event.data?.repairId === repair?.id ||
        ['user', 'payment', 'technicianNote', 'repairLog', 'repair', 'sync', 'notification', 'repairTransfer'].includes(
          event.entity
        )
      ) {
        fetchData({
          background: true,
          forceStaffRefresh: event.entity === 'user',
        });
      }
    }
  );

  if (loading && !repair) {
    return <RepairDetailsSkeleton />;
  }

  if (error && !repair) {
    return (
      <div className="max-w-7xl 2xl:max-w-[1440px] min-[1920px]:max-w-[1600px] mx-auto px-0 sm:px-1 py-6 w-full min-w-0">
        <ErrorState
          title="Unable to Load Repair Details"
          message={error}
          onRetry={errorForbidden ? undefined : () => fetchData({ background: false, forceStaffRefresh: true })}
          onBack={handleGoBack}
          isRetrying={refreshing}
        />
      </div>
    );
  }

  if (!repair) {
    return (
      <div className="max-w-7xl 2xl:max-w-[1440px] min-[1920px]:max-w-[1600px] mx-auto px-0 sm:px-1 py-6 w-full min-w-0">
        <ErrorState
          title="Unable to Load Repair Details"
          message="Please try again."
          onRetry={() => fetchData({ background: false, forceStaffRefresh: true })}
          onBack={handleGoBack}
          isRetrying={refreshing}
        />
      </div>
    );
  }

  return (
    <RepairRecordDetail
      repair={repair}
      technicians={technicians}
      notes={notes}
      notesLoading={notesLoading}
      notesError={notesError}
      smsHistory={smsHistory}
      isRefreshing={refreshing}
      onRetryNotes={() => fetchNotesAndComms(repair.id || id || '', fetchSeqRef.current)}
      onRefresh={() => fetchData({ background: true, forceStaffRefresh: true })}
      onUpdateRepair={(updated) => {
        setRepair(updated);
        if (updated && (updated.id || updated.repairNumber)) {
          useRepairCache.getState().updateRepair(updated.id || updated.repairNumber, updated);
        }
      }}
    />
  );
}
