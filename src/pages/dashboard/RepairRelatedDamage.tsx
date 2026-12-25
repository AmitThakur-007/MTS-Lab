import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  FileWarning, 
  Plus, 
  Download, 
  Info,
  Loader2, 
  CheckCircle2, 
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import Pagination from '@/components/common/Pagination';
import { DEFAULT_DASHBOARD_PAGE_SIZE } from '@/lib/pagination';
import { RepairDamageRecordsSkeleton } from '@/components/common/SkeletonLoaders';
import { ErrorState } from '@/components/common/ErrorState';
import { isSessionExpiredError, toLoadErrorState, type LoadErrorState } from '@/lib/loadError';

import { DamageRecord, DamageOverviewStats } from '@/components/repair-damage/types';
import { DamageOverviewCards } from '@/components/repair-damage/DamageOverviewCards';
import { DamageFilters } from '@/components/repair-damage/DamageFilters';
import { DamageCard } from '@/components/repair-damage/DamageCard';
import { DamageTableView } from '@/components/repair-damage/DamageTableView';
import { RecordDamageDialog } from '@/components/repair-damage/RecordDamageDialog';
import { DamageDetailsDialog } from '@/components/repair-damage/DamageDetailsDialog';
import { EditDamageDialog } from '@/components/repair-damage/EditDamageDialog';
import { ArchiveDamageDialog } from '@/components/repair-damage/ArchiveDamageDialog';

export default function RepairRelatedDamage() {
  const { user } = useAuthStore();

  const userRole = user?.role || 'TECHNICIAN';
  const isSuperAdmin = userRole === 'SUPER_ADMIN';
  const isAdmin = userRole === 'ADMIN';
  const isManager = userRole === 'MANAGER';
  const isElevated = isSuperAdmin || isAdmin || isManager;
  const canRecordDamage = isSuperAdmin || isAdmin || isManager;
  const canEditOrDelete = isSuperAdmin || isAdmin;

  // Overview Stats
  const [overviewStats, setOverviewStats] = useState<DamageOverviewStats | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [overviewError, setOverviewError] = useState<LoadErrorState | null>(null);

  // Records list
  const [records, setRecords] = useState<DamageRecord[]>([]);
  const [loadingRecords, setLoadingRecords] = useState(true);
  const [recordsLoaded, setRecordsLoaded] = useState(false);
  const [recordsError, setRecordsError] = useState<LoadErrorState | null>(null);
  const [totalRecordsCount, setTotalRecordsCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const recordsSeqRef = useRef(0);

  // Staff members & inventory items
  const [staffList, setStaffList] = useState<any[]>([]);
  const [inventoryItems, setInventoryItems] = useState<any[]>([]);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStaffFilter, setSelectedStaffFilter] = useState('ALL');
  const [selectedComponentFilter, setSelectedComponentFilter] = useState('ALL');
  const [selectedTypeFilter, setSelectedTypeFilter] = useState('ALL');
  const [periodTab, setPeriodTab] = useState<'ALL' | 'TODAY' | 'THIS_MONTH' | 'THIS_YEAR' | 'CUSTOM'>('ALL');
  const [customDate, setCustomDate] = useState('');
  const [customMonth, setCustomMonth] = useState('');
  const [customYear, setCustomYear] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // View Mode: 'grid' or 'table'
  const [viewMode, setViewMode] = useState<'grid' | 'table'>('grid');

  // Modals
  const [isRecordModalOpen, setIsRecordModalOpen] = useState(false);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);

  const [selectedRecord, setSelectedRecord] = useState<DamageRecord | null>(null);
  const [recordDetailsLoading, setRecordDetailsLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  // Fetch Overview Stats
  const fetchOverviewStats = useCallback(async (isBackground = false) => {
    if (!isBackground) {
      setLoadingOverview(true);
      setOverviewError(null);
    }
    try {
      const params = new URLSearchParams();
      if (isElevated && selectedStaffFilter !== 'ALL') {
        params.append('staffId', selectedStaffFilter);
      }
      const data = await api.get(`/repair-damage/overview?${params.toString()}`);
      setOverviewStats(data);
      setOverviewError(null);
    } catch (err: any) {
      if (isSessionExpiredError(err) || !useAuthStore.getState().token) {
        return;
      }
      console.error('[FETCH DAMAGE OVERVIEW ERROR]', err);
      setOverviewError(toLoadErrorState(err));
    } finally {
      if (!isBackground) setLoadingOverview(false);
    }
  }, [isElevated, selectedStaffFilter]);

  // Fetch Records with applied filters and server-side pagination (35/page)
  const fetchRecords = useCallback(async (isBackground = false) => {
    const seq = ++recordsSeqRef.current;
    if (!isBackground) {
      setLoadingRecords(true);
      setRecordsError(null);
    }
    try {
      const params = new URLSearchParams();
      if (searchQuery.trim()) params.append('search', searchQuery.trim());
      if (isElevated && selectedStaffFilter !== 'ALL') {
        params.append('staffId', selectedStaffFilter);
      }
      if (selectedComponentFilter !== 'ALL') params.append('component', selectedComponentFilter);
      if (selectedTypeFilter !== 'ALL') params.append('damageType', selectedTypeFilter);

      const now = new Date();
      const todayStr = now.toISOString().split('T')[0];
      const currentMonthStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
      const currentYearStr = String(now.getFullYear());

      if (periodTab === 'TODAY') {
        params.append('date', todayStr);
      } else if (periodTab === 'THIS_MONTH') {
        params.append('month', currentMonthStr);
      } else if (periodTab === 'THIS_YEAR') {
        params.append('year', currentYearStr);
      } else if (periodTab === 'CUSTOM') {
        if (customDate) params.append('date', customDate);
        else if (customMonth) params.append('month', customMonth);
        else if (customYear) params.append('year', customYear);
        else if (startDate || endDate) {
          if (startDate) params.append('startDate', startDate);
          if (endDate) params.append('endDate', endDate);
        }
      }

      params.append('paginated', 'true');
      params.append('page', String(currentPage));
      params.append('limit', String(DEFAULT_DASHBOARD_PAGE_SIZE));

      const res = await api.get(`/repair-damage?${params.toString()}`);
      if (seq !== recordsSeqRef.current) return;

      if (res && Array.isArray(res.records)) {
        setRecords(res.records);
        setTotalRecordsCount(res.pagination?.total ?? res.records.length);
        if (res.pagination?.page && res.pagination.page !== currentPage) {
          setCurrentPage(res.pagination.page);
        }
      } else if (Array.isArray(res)) {
        setRecords(res);
        setTotalRecordsCount(res.length);
      } else {
        setRecords([]);
        setTotalRecordsCount(0);
      }
      setRecordsLoaded(true);
      setRecordsError(null);
    } catch (err: any) {
      if (seq !== recordsSeqRef.current) return;
      if (isSessionExpiredError(err) || !useAuthStore.getState().token) {
        return;
      }
      console.error('[FETCH DAMAGE RECORDS ERROR]', err);
      setRecordsError(toLoadErrorState(err));
    } finally {
      if (!isBackground && seq === recordsSeqRef.current) setLoadingRecords(false);
    }
  }, [searchQuery, isElevated, selectedStaffFilter, selectedComponentFilter, selectedTypeFilter, periodTab, customDate, customMonth, customYear, startDate, endDate, currentPage]);

  // Fetch Staff List & Inventory items for form selectors
  const fetchSupportingData = async () => {
    try {
      const [usersRes, invRes] = await Promise.allSettled([
        api.get('/users'),
        api.get('/inventory?limit=200')
      ]);

      if (usersRes.status === 'fulfilled') {
        const uList = Array.isArray(usersRes.value) ? usersRes.value : (usersRes.value?.users || []);
        const filteredStaff = uList.filter((u: any) => u.isActive && u.accountStatus !== 'PENDING');
        setStaffList(filteredStaff);
      }

      if (invRes.status === 'fulfilled') {
        const iList = Array.isArray(invRes.value) ? invRes.value : (invRes.value?.items || invRes.value?.data || []);
        setInventoryItems(iList);
      }
    } catch (err) {
      console.error('[FETCH SUPPORTING DATA ERROR]', err);
    }
  };

  useEffect(() => {
    fetchOverviewStats(false);
    if (isElevated) {
      fetchSupportingData();
    }
  }, [fetchOverviewStats, isElevated]);

  useEffect(() => {
    fetchRecords(false);
  }, [fetchRecords]);

  // Real-time synchronization
  useRealtimeSync(['repairRelatedDamage', 'repair', 'inventory', 'user'], () => {
    fetchOverviewStats(true);
    fetchRecords(true);
  });

  // Open Details Modal with Full Audit Log
  const handleOpenDetails = async (record: DamageRecord) => {
    setSelectedRecord(record);
    setIsDetailsModalOpen(true);
    setRecordDetailsLoading(true);
    try {
      const fullRecord = await api.get(`/repair-damage/${record.id}`);
      setSelectedRecord(fullRecord);
    } catch (err: any) {
      console.error('[FETCH DAMAGE DETAILS ERROR]', err);
    } finally {
      setRecordDetailsLoading(false);
    }
  };

  // Open Edit Modal (Super Admin / Admin Only)
  const handleOpenEdit = (record: DamageRecord) => {
    if (!canEditOrDelete) {
      toast.error('Permission Denied: Only Admins can modify records.');
      return;
    }
    setSelectedRecord(record);
    setIsEditModalOpen(true);
  };

  // Open Delete / Archive Modal (Super Admin / Admin Only)
  const handleOpenDelete = (record: DamageRecord) => {
    if (!canEditOrDelete) {
      toast.error('Permission Denied: Only Admins can archive records.');
      return;
    }
    setSelectedRecord(record);
    setIsDeleteModalOpen(true);
  };

  // Export to Excel
  const handleExportExcel = async () => {
    setExporting(true);
    try {
      const params = new URLSearchParams();
      if (isElevated && selectedStaffFilter !== 'ALL') {
        params.append('staffId', selectedStaffFilter);
      }
      if (selectedComponentFilter !== 'ALL') params.append('component', selectedComponentFilter);
      if (selectedTypeFilter !== 'ALL') params.append('damageType', selectedTypeFilter);
      if (periodTab === 'CUSTOM') {
        if (customMonth) params.append('month', customMonth);
        else if (customYear) params.append('year', customYear);
        else if (startDate) params.append('startDate', startDate);
        if (endDate) params.append('endDate', endDate);
      }
      await api.download(`/repair-damage/export?${params.toString()}`, `MTS_Repair_Related_Damage_${new Date().toISOString().split('T')[0]}.xlsx`);
      toast.success('Damage records exported successfully.');
    } catch (err: any) {
      console.error('[EXPORT DAMAGE ERROR]', err);
      toast.error(err?.message || 'Failed to export damage records.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-5 sm:space-y-7 pb-20 w-full min-w-0 max-w-7xl 2xl:max-w-[1600px] mx-auto px-0 sm:px-2 overflow-x-clip" id="repair-damage-dashboard">
      {/* ========================================================================= */}
      {/* 1. HEADER SECTION & ROLE BADGE */}
      {/* ========================================================================= */}
      <div className="mts-surface-card flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 bg-[var(--surface)] p-4 sm:p-6 lg:p-7 rounded-3xl border border-[var(--line)] shadow-xs w-full min-w-0">
        <div className="space-y-1.5 w-full min-w-0 lg:flex-1">
          <div className="flex flex-col sm:flex-row sm:items-start gap-2.5 sm:gap-3 min-w-0">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl bg-[var(--bad-soft)] text-[var(--bad)] flex items-center justify-center border border-[var(--bad)]/30 shadow-2xs shrink-0">
              <FileWarning className="h-5 w-5 sm:h-6 sm:w-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <h1 className="text-lg sm:text-2xl lg:text-3xl font-black tracking-tight text-[var(--ink)] whitespace-normal break-words leading-tight">
                  {isElevated ? 'Repair-Related Damage Hub' : 'My Repair-Related Damage'}
                </h1>
                <Badge variant="outline" className={cn(
                  "text-[10px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border shrink-0",
                  isSuperAdmin ? "bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30" :
                  isAdmin ? "bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]/30" :
                  isManager ? "bg-[var(--warn-soft)] text-[var(--warn)] border-[var(--warn)]/30" :
                  "bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line)]"
                )}>
                  {userRole.replace(/_/g, ' ')}
                </Badge>
              </div>
              <p className="text-xs sm:text-sm font-medium text-[var(--ink-2)] whitespace-normal break-words leading-relaxed mt-1">
                {isSuperAdmin || isAdmin 
                  ? 'Complete oversight, audit trails, and administrative damage record control' 
                  : isManager 
                  ? 'Log repair component damage and monitor team incident reports' 
                  : 'Personal log of component damage reports associated with your repair jobs'}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 w-full lg:w-auto shrink-0 justify-start lg:justify-end">
          <div className="w-full sm:w-auto [&>button]:w-full sm:[&>button]:w-auto [&>button]:min-h-[44px] sm:[&>button]:min-h-0">
            <DashboardRefreshButton 
              onRefresh={async () => {
                await fetchOverviewStats();
                await fetchRecords();
              }} 
            />
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportExcel}
            disabled={exporting || records.length === 0}
            className="mts-btn-secondary rounded-xl border-[var(--line)] font-bold text-xs min-h-[44px] sm:min-h-0 h-10 px-3.5 gap-1.5 hover:bg-[var(--raised)] cursor-pointer shadow-2xs w-full sm:w-auto justify-center"
          >
            {exporting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5 text-[var(--ink-2)]" />}
            <span>Export</span>
          </Button>

          {canRecordDamage && (
            <Button
              type="button"
              onClick={() => setIsRecordModalOpen(true)}
              className="mts-btn-primary col-span-2 sm:col-span-1 rounded-xl font-extrabold text-xs sm:text-sm min-h-[44px] h-11 px-4 sm:px-5 gap-2 shadow-md cursor-pointer w-full sm:w-auto justify-center"
            >
              <Plus className="h-4 w-4 text-rose-400 shrink-0" />
              <span>Record Damage</span>
            </Button>
          )}
        </div>
      </div>

      {/* ========================================================================= */}
      {/* ROLE INFORMATIONAL BANNER FOR MANAGERS */}
      {/* ========================================================================= */}
      {isManager && (
        <div className="p-4 bg-[var(--warn-soft)] border border-[var(--warn)]/30 rounded-2xl flex items-start gap-3 text-xs text-[var(--warn)]">
          <Info className="h-4 w-4 text-[var(--warn)] shrink-0 mt-0.5" />
          <div className="space-y-0.5 min-w-0 flex-1">
            <span className="font-bold">Manager Workspace Policy:</span>
            <p className="text-[var(--warn)] leading-relaxed font-medium break-words">
              You are authorized to log new repair damage incidents and inspect team records. In accordance with MTS strict audit guidelines, modifying or deleting existing records is reserved exclusively for Super Admin and Admin roles.
            </p>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* 2. OVERVIEW METRIC CARDS */}
      {/* ========================================================================= */}
      <DamageOverviewCards 
        stats={overviewStats} 
        loading={loadingOverview} 
        isElevated={isElevated} 
        error={overviewError}
        onRetry={overviewError?.forbidden ? undefined : () => fetchOverviewStats(false)}
      />

      {/* ========================================================================= */}
      {/* 3. FILTERS, CHIPS & SEARCH */}
      {/* ========================================================================= */}
      <DamageFilters 
        searchQuery={searchQuery}
        setSearchQuery={(v) => { setSearchQuery(v); setCurrentPage(1); }}
        selectedStaffFilter={selectedStaffFilter}
        setSelectedStaffFilter={(v) => { setSelectedStaffFilter(v); setCurrentPage(1); }}
        selectedComponentFilter={selectedComponentFilter}
        setSelectedComponentFilter={(v) => { setSelectedComponentFilter(v); setCurrentPage(1); }}
        selectedTypeFilter={selectedTypeFilter}
        setSelectedTypeFilter={(v) => { setSelectedTypeFilter(v); setCurrentPage(1); }}
        periodTab={periodTab}
        setPeriodTab={(v) => { setPeriodTab(v); setCurrentPage(1); }}
        customDate={customDate}
        setCustomDate={(v) => { setCustomDate(v); setCurrentPage(1); }}
        customMonth={customMonth}
        setCustomMonth={(v) => { setCustomMonth(v); setCurrentPage(1); }}
        customYear={customYear}
        setCustomYear={(v) => { setCustomYear(v); setCurrentPage(1); }}
        startDate={startDate}
        setStartDate={(v) => { setStartDate(v); setCurrentPage(1); }}
        endDate={endDate}
        setEndDate={(v) => { setEndDate(v); setCurrentPage(1); }}
        staffList={staffList}
        isElevated={isElevated}
        totalRecordsCount={totalRecordsCount}
        filteredCount={records.length}
        componentBreakdown={overviewStats?.componentBreakdown}
        viewMode={viewMode}
        setViewMode={setViewMode}
      />

      {/* ========================================================================= */}
      {/* 4. RECORDS LIST (GRID OR TABLE VIEW) */}
      {/* ========================================================================= */}
      {recordsError && records.length > 0 && (
        <ErrorState
          inline
          title="Couldn't load damage records"
          message={recordsError.message}
          onRetry={recordsError.forbidden ? undefined : () => fetchRecords(false)}
        />
      )}

      {loadingRecords ? (
        <RepairDamageRecordsSkeleton viewMode={viewMode} rows={6} />
      ) : recordsError && !recordsLoaded ? (
        <ErrorState
          title="Couldn't load damage records"
          message={recordsError.message}
          onRetry={recordsError.forbidden ? undefined : () => fetchRecords(false)}
          compact
        />
      ) : records.length === 0 ? (
        <div className="mts-surface-card bg-[var(--surface)] rounded-3xl border border-[var(--line)] p-8 sm:p-12 text-center flex flex-col items-center justify-center gap-3">
          <div className="w-14 h-14 rounded-2xl bg-[var(--ok-soft)] text-[var(--ok)] flex items-center justify-center border border-[var(--ok)]/30 shadow-2xs">
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h3 className="text-base font-bold text-[var(--ink)]">
            {isElevated ? 'No Repair-Related Damage Records' : 'Zero Damage Incidents Recorded'}
          </h3>
          <p className="text-xs text-[var(--ink-2)] max-w-sm leading-relaxed">
            {isElevated 
              ? 'No component or device damage reports found matching your current filter criteria.'
              : 'You have a clean repair record with no logged damage incidents matching current filters.'}
          </p>
          {canRecordDamage && (
            <Button
              type="button"
              onClick={() => setIsRecordModalOpen(true)}
              className="mts-btn-primary rounded-xl font-bold text-xs min-h-[44px] sm:min-h-0 h-10 px-4 mt-2 gap-1.5 shadow-md cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-rose-400" />
              Record First Incident
            </Button>
          )}
        </div>
      ) : viewMode === 'table' ? (
        <DamageTableView 
          records={records}
          canEditOrDelete={canEditOrDelete}
          onViewDetails={handleOpenDetails}
          onEdit={handleOpenEdit}
          onDelete={handleOpenDelete}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5 sm:gap-4" id="damage-cards-grid">
          {records.map((rec) => (
            <DamageCard 
              key={rec.id}
              record={rec}
              canEditOrDelete={canEditOrDelete}
              onViewDetails={handleOpenDetails}
              onEdit={handleOpenEdit}
              onDelete={handleOpenDelete}
            />
          ))}
        </div>
      )}

      {!loadingRecords && totalRecordsCount > 0 && (
        <Pagination
          currentPage={currentPage}
          totalItems={totalRecordsCount}
          pageSize={DEFAULT_DASHBOARD_PAGE_SIZE}
          onPageChange={setCurrentPage}
          itemLabel="record"
          itemsLabel="records"
          hideNavigationOnSinglePage
        />
      )}

      {/* ========================================================================= */}
      {/* 5. DIALOGS */}
      {/* ========================================================================= */}
      <RecordDamageDialog 
        isOpen={isRecordModalOpen}
        onClose={() => setIsRecordModalOpen(false)}
        onSuccess={() => {
          fetchOverviewStats();
          fetchRecords();
        }}
        staffList={staffList}
        inventoryItems={inventoryItems}
      />

      <DamageDetailsDialog 
        isOpen={isDetailsModalOpen}
        onClose={() => setIsDetailsModalOpen(false)}
        record={selectedRecord}
        loading={recordDetailsLoading}
        canEditOrDelete={canEditOrDelete}
        onEdit={handleOpenEdit}
      />

      {canEditOrDelete && (
        <>
          <EditDamageDialog 
            isOpen={isEditModalOpen}
            onClose={() => setIsEditModalOpen(false)}
            onSuccess={() => {
              fetchOverviewStats();
              fetchRecords();
            }}
            record={selectedRecord}
          />

          <ArchiveDamageDialog 
            isOpen={isDeleteModalOpen}
            onClose={() => setIsDeleteModalOpen(false)}
            onSuccess={() => {
              fetchOverviewStats();
              fetchRecords();
            }}
            record={selectedRecord}
          />
        </>
      )}
    </div>
  );
}
