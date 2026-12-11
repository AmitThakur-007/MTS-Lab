import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useOptimisticAction } from '@/hooks/useOptimisticAction';
import { useRealtimeSync } from '@/services/realtime';
import { useDashboardSidebar } from '@/context/SidebarContext';
import { useAuthStore } from '@/store/authStore';
import { formatRoleLabel, hasAnyRole, isTechnicianRole } from '@/lib/roles';
import { SLIDESHOW_CMS_ROLES } from '@/lib/dashboardRoutes';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { DestructiveConfirmDialog } from '@/components/common/DestructiveConfirmDialog';
import { BannerEditorDialog } from '@/components/slideshow/BannerEditorDialog';
import { BannerLivePreviewModal } from '@/components/slideshow/BannerLivePreviewModal';
import { BannerCategoriesDialog } from '@/components/slideshow/BannerCategoriesDialog';
import { SlideshowTimingDialog } from '@/components/slideshow/SlideshowTimingDialog';
import {
  SlideshowCmsFiltersSkeleton,
  SlideshowCmsListSkeleton,
  SlideshowCmsStatsSkeleton,
} from '@/components/slideshow/SlideshowCmsSkeleton';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { formatNepalDateTime } from '@/lib/nepalDate';
import {
  BannerCategoryRecord,
  BannerLifecycleStatus,
  computeBannerStats,
  DEFAULT_SLIDESHOW_TIMING_SETTINGS,
  formatKathmanduDateTimeLabel,
  isPromotionalBannerPublicEligible,
  PromotionalBannerRecord,
  PromotionalBannerStats,
  SlideshowTimingSettings,
} from '@/types/promotionalBanner';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Edit,
  Eye,
  FileEdit,
  FolderKanban,
  Layers,
  Monitor,
  MoreVertical,
  Play,
  Plus,
  Power,
  Search,
  Send,
  ShieldAlert,
  Smartphone,
  TimerOff,
  Trash2,
} from 'lucide-react';

const STATUS_META: Record<
  BannerLifecycleStatus,
  { label: string; className: string }
> = {
  ACTIVE: {
    label: 'Active',
    className:
      'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  },
  SCHEDULED: {
    label: 'Scheduled',
    className:
      'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
  },
  DRAFT: {
    label: 'Draft',
    className:
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
  EXPIRED: {
    label: 'Expired',
    className:
      'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
  },
  INACTIVE: {
    label: 'Inactive',
    className:
      'bg-zinc-100 text-zinc-700 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700',
  },
};

const PAGE_SIZE = 10;

export default function SlideshowManagement() {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { isCollapsed } = useDashboardSidebar();
  const hasCmsAccess = hasAnyRole(user?.role, SLIDESHOW_CMS_ROLES);

  const [banners, setBanners] = useState<PromotionalBannerRecord[]>([]);
  const [categories, setCategories] = useState<BannerCategoryRecord[]>([]);
  const [timingSettings, setTimingSettings] = useState<SlideshowTimingSettings>(
    DEFAULT_SLIDESHOW_TIMING_SETTINGS
  );
  const [stats, setStats] = useState<PromotionalBannerStats>({
    total: 0,
    active: 0,
    scheduled: 0,
    draft: 0,
    expired: 0,
    inactive: 0,
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  // Filter, Search & Sort State
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | BannerLifecycleStatus>('ALL');
  const [sortBy, setSortBy] = useState<'displayOrder' | 'createdAt' | 'updatedAt'>('displayOrder');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [currentPage, setCurrentPage] = useState(1);

  // Modals & Interactive States
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingBanner, setEditingBanner] = useState<PromotionalBannerRecord | null>(null);
  const [isCategoriesOpen, setIsCategoriesOpen] = useState(false);
  const [isTimingOpen, setIsTimingOpen] = useState(false);

  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewMode, setPreviewMode] = useState<'single' | 'carousel'>('single');
  const [previewBanners, setPreviewBanners] = useState<PromotionalBannerRecord[]>([]);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');

  const [deleteTarget, setDeleteTarget] = useState<PromotionalBannerRecord | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const optimisticBannerAction = useOptimisticAction<
    PromotionalBannerRecord[],
    { banner: PromotionalBannerRecord; nextValue: boolean }
  >();

  const fetchOverview = useCallback(
    async (silent = false) => {
      if (!hasCmsAccess) {
        setLoading(false);
        return;
      }
      if (!silent) setLoading(true);
      setError(null);
      try {
        const data = await api.get<{
          banners: PromotionalBannerRecord[];
          categories: BannerCategoryRecord[];
          settings: SlideshowTimingSettings;
          stats: PromotionalBannerStats;
        }>('/admin/slides-cms/overview');

        const nextBanners = data.banners || [];
        setBanners(nextBanners);
        setCategories(data.categories || []);
        if (data.settings) setTimingSettings(data.settings);
        setStats(data.stats || computeBannerStats(nextBanners));
        setLastUpdated(new Date());
      } catch (err: any) {
        setError(err?.message || 'Failed to load Slideshow CMS data.');
      } finally {
        setLoading(false);
      }
    },
    [hasCmsAccess]
  );

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useRealtimeSync(['promotionalbanner', 'bannercategory', 'slideshowsettings'], () => {
    if (hasCmsAccess) {
      fetchOverview(true);
    }
  });

  const filteredBanners = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = banners.filter((banner) => {
      if (categoryFilter !== 'ALL' && banner.categoryId !== categoryFilter) {
        return false;
      }
      if (statusFilter !== 'ALL' && banner.lifecycleStatus !== statusFilter) {
        return false;
      }
      if (q) {
        const featureTagsInput = (banner.featureTags || []).join(', ');
        const hay = [
          banner.title,
          banner.subtitle,
          banner.eyebrowLabel,
          banner.promotionalDescription,
          banner.categoryName,
          banner.ctaText,
          featureTagsInput,
          banner.overlayStrength,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const factor = sortDir === 'desc' ? -1 : 1;
    return [...list].sort((a, b) => {
      if (sortBy === 'createdAt') {
        return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * factor;
      }
      if (sortBy === 'updatedAt') {
        return (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) * factor;
      }
      return (a.displayOrder - b.displayOrder) * factor;
    });
  }, [banners, searchQuery, categoryFilter, statusFilter, sortBy, sortDir]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, categoryFilter, statusFilter, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filteredBanners.length / PAGE_SIZE));
  const paginatedBanners = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return filteredBanners.slice(start, start + PAGE_SIZE);
  }, [filteredBanners, currentPage]);

  const activeEligibleBanners = useMemo(
    () =>
      banners
        .filter((b) => isPromotionalBannerPublicEligible(b))
        .sort((a, b) => a.displayOrder - b.displayOrder),
    [banners]
  );

  const nextDisplayOrder = useMemo(
    () => banners.reduce((max, b) => Math.max(max, b.displayOrder), 0) + 1,
    [banners]
  );

  const handleOpenCreate = () => {
    setEditingBanner(null);
    setIsEditorOpen(true);
  };

  const handleOpenEdit = (banner: PromotionalBannerRecord) => {
    setEditingBanner(banner);
    setIsEditorOpen(true);
  };

  const handleDuplicateSlide = async (banner: PromotionalBannerRecord) => {
    setBusyId(banner.id);
    try {
      await api.post(`/admin/slides-cms/banners/${banner.id}/duplicate`, {});
      toast.success(`Duplicated "${banner.title}" as a Draft banner`);
      await fetchOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to duplicate banner');
    } finally {
      setBusyId(null);
    }
  };

  const handleTogglePublish = async (banner: PromotionalBannerRecord) => {
    if (busyId === banner.id) return;
    const nextPublished = !banner.isPublished;
    setBusyId(banner.id);
    try {
      await optimisticBannerAction.execute(
        {
          currentState: banners,
          updateLocalState: setBanners,
          optimisticTransform: (prev, payload) =>
            prev.map((b) =>
              b.id === payload.banner.id
                ? {
                    ...b,
                    isPublished: payload.nextValue,
                    lifecycleStatus: !payload.nextValue
                      ? 'DRAFT'
                      : b.isActive
                      ? 'ACTIVE'
                      : 'INACTIVE',
                  }
                : b
            ),
          serverMutation: (payload) =>
            api.patch(`/admin/slides-cms/banners/${payload.banner.id}/publish`, {
              isPublished: payload.nextValue,
            }),
          successMessage: nextPublished ? 'Banner published' : 'Banner moved to Draft',
          errorMessage: (err) => err?.message || 'Failed to change publish status',
          onSuccess: () => {
            fetchOverview(true);
          },
        },
        { banner, nextValue: nextPublished }
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleToggleActive = async (banner: PromotionalBannerRecord) => {
    if (busyId === banner.id) return;
    const nextActive = !banner.isActive;
    setBusyId(banner.id);
    try {
      await optimisticBannerAction.execute(
        {
          currentState: banners,
          updateLocalState: setBanners,
          optimisticTransform: (prev, payload) =>
            prev.map((b) =>
              b.id === payload.banner.id
                ? {
                    ...b,
                    isActive: payload.nextValue,
                    lifecycleStatus: !b.isPublished
                      ? 'DRAFT'
                      : payload.nextValue
                      ? 'ACTIVE'
                      : 'INACTIVE',
                  }
                : b
            ),
          serverMutation: (payload) =>
            api.patch(`/admin/slides-cms/banners/${payload.banner.id}/active`, {
              isActive: payload.nextValue,
            }),
          successMessage: nextActive ? 'Banner activated' : 'Banner deactivated',
          errorMessage: (err) => err?.message || 'Failed to update active status',
          onSuccess: () => {
            fetchOverview(true);
          },
        },
        { banner, nextValue: nextActive }
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleMoveOrder = async (indexInAll: number, direction: -1 | 1) => {
    const orderedAll = [...banners].sort((a, b) => a.displayOrder - b.displayOrder);
    const targetIdx = indexInAll + direction;
    if (targetIdx < 0 || targetIdx >= orderedAll.length || reordering) return;

    const reordered = [...orderedAll];
    const [moved] = reordered.splice(indexInAll, 1);
    reordered.splice(targetIdx, 0, moved);

    setReordering(true);
    try {
      await api.patch('/admin/slides-cms/banners/reorder', {
        orderedIds: reordered.map((b) => b.id),
      });
      toast.success('Banner display order updated');
      await fetchOverview(true);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to reorder banners');
    } finally {
      setReordering(false);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    await api.delete(`/admin/slides-cms/banners/${deleteTarget.id}`);
    toast.success(`Deleted "${deleteTarget.title}"`);
    await fetchOverview(true);
  };

  const handlePreviewSingle = (banner: PromotionalBannerRecord) => {
    setPreviewMode('single');
    setPreviewBanners([banner]);
    setPreviewDevice('desktop');
    setPreviewOpen(true);
  };

  const handlePreviewCarousel = () => {
    setPreviewMode('carousel');
    setPreviewBanners(activeEligibleBanners.length > 0 ? activeEligibleBanners : banners.slice(0, 5));
    setPreviewDevice('desktop');
    setPreviewOpen(true);
  };

  const categoryColorMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of categories) {
      map.set(c.id, c.color);
    }
    return map;
  }, [categories]);

  const orderedAllIds = useMemo(
    () => [...banners].sort((a, b) => a.displayOrder - b.displayOrder).map((b) => b.id),
    [banners]
  );

  // Defense-in-depth RBAC guard inside the component in addition to Dashboard RoleGuard
  if (!hasCmsAccess) {
    return (
      <div className="min-h-[60vh] flex items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-6 sm:p-8 text-center mts-shell-card space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[var(--status-warning-bg)] border border-[var(--status-warning-border)] text-[var(--status-warning)] flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg font-bold text-[var(--text-primary)] tracking-tight">
              Slideshow CMS Access Restricted
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed">
              Your role (<span className="font-semibold text-[var(--text-primary)]">{formatRoleLabel(user?.role)}</span>) does not have permission to manage promotional banners.
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">
              Authorized roles: Super Admin, Admin
            </p>
          </div>
          <Button
            variant="accent"
            onClick={() => navigate(isTechnicianRole(user?.role) ? '/technician/overview' : '/dashboard')}
            className="rounded-xl h-10 px-5 font-semibold gap-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Back to Overview
          </Button>
        </div>
      </div>
    );
  }

  const desktopTableClass = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');
  const tabletTableClass = cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden');
  const isInitialLoading = loading && banners.length === 0 && !error;

  const renderBannerOverflowMenu = (
    banner: PromotionalBannerRecord,
    globalIdx: number,
    includeReorder = false
  ) => {
    const isBusy = busyId === banner.id;
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          disabled={isBusy}
          aria-label={`More actions for ${banner.title}`}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-transparent text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] disabled:opacity-40 cursor-pointer transition-colors"
        >
          <MoreVertical className="h-4 w-4" />
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          sideOffset={6}
          className="w-48 max-w-[calc(100vw-24px)] rounded-xl p-1.5 border border-[var(--border-default)] bg-[var(--modal-surface)] text-[var(--text-primary)] mts-popover-shadow"
        >
          {includeReorder && (
            <>
              <DropdownMenuItem
                disabled={reordering || globalIdx <= 0}
                onClick={() => handleMoveOrder(globalIdx, -1)}
                className="rounded-lg text-xs font-medium gap-2 cursor-pointer"
              >
                <ArrowUp className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span>Move Up</span>
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={reordering || globalIdx === -1 || globalIdx >= orderedAllIds.length - 1}
                onClick={() => handleMoveOrder(globalIdx, 1)}
                className="rounded-lg text-xs font-medium gap-2 cursor-pointer"
              >
                <ArrowDown className="h-3.5 w-3.5 text-[var(--text-muted)]" />
                <span>Move Down</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem
            disabled={isBusy}
            onClick={() => handleDuplicateSlide(banner)}
            className="rounded-lg text-xs font-medium gap-2 cursor-pointer"
          >
            <Copy className="h-3.5 w-3.5 text-[var(--text-muted)]" />
            <span>Duplicate as Draft</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={isBusy}
            onClick={() => handleTogglePublish(banner)}
            className="rounded-lg text-xs font-medium gap-2 cursor-pointer"
          >
            <Send
              className={cn(
                'h-3.5 w-3.5',
                banner.isPublished ? 'text-emerald-500' : 'text-[var(--text-muted)]'
              )}
            />
            <span>{banner.isPublished ? 'Move to Draft' : 'Publish Banner'}</span>
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={isBusy}
            onClick={() => handleToggleActive(banner)}
            className="rounded-lg text-xs font-medium gap-2 cursor-pointer"
          >
            <Power
              className={cn(
                'h-3.5 w-3.5',
                banner.isActive ? 'text-indigo-500' : 'text-[var(--text-muted)]'
              )}
            />
            <span>{banner.isActive ? 'Deactivate' : 'Activate'}</span>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            disabled={isBusy}
            onClick={() => setDeleteTarget(banner)}
            className="rounded-lg text-xs font-medium gap-2 text-[var(--status-danger)] focus:bg-[var(--status-danger-bg)] focus:text-[var(--status-danger)] cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>Delete Banner</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    );
  };

  return (
    <div className="w-full max-w-full min-w-0 space-y-5 pb-10">
      {/* Page Header & Overview Metrics */}
      <section className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4 sm:p-5 lg:p-6 mts-shell-card space-y-4 min-w-0">
        <div
          className={cn(
            'flex flex-col gap-4 min-w-0',
            isCollapsed
              ? 'lg:flex-row lg:items-start lg:justify-between'
              : 'xl:flex-row xl:items-start xl:justify-between'
          )}
        >
          {/* Heading Block */}
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-semibold text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1.5 text-[var(--accent-primary)] dark:text-[var(--accent-light)] font-bold uppercase tracking-wider">
                <Layers className="h-3.5 w-3.5 shrink-0" />
                Promotional Banner CMS
              </span>
              <span aria-hidden="true">·</span>
              <span>Asia/Kathmandu (NPT)</span>
            </div>
            <h1 className="text-lg sm:text-xl lg:text-2xl font-bold tracking-tight text-[var(--text-primary)] leading-snug">
              Slideshow CMS
            </h1>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] max-w-xl leading-relaxed">
              Manage scheduled promotional banners with custom desktop and smartphone layouts.
            </p>
          </div>

          {/* Responsive Action Bar (Zero Clipping Across Expanded & Collapsed Sidebar) */}
          <div
            className={cn(
              'flex flex-wrap items-center gap-2 min-w-0 w-full',
              isCollapsed
                ? 'lg:w-auto lg:max-w-[64%] lg:justify-end'
                : 'xl:w-auto xl:max-w-[64%] xl:justify-end'
            )}
          >
            <Button
              type="button"
              variant="accent"
              onClick={handleOpenCreate}
              className="h-9 sm:h-10 px-3.5 sm:px-4 rounded-xl text-xs sm:text-sm font-semibold gap-1.5 cursor-pointer shadow-xs whitespace-nowrap shrink-0"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span>New Banner</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={banners.length === 0}
              onClick={handlePreviewCarousel}
              className="h-9 sm:h-10 px-3 sm:px-3.5 rounded-xl text-xs font-semibold gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Play className="h-3.5 w-3.5 text-emerald-500 shrink-0" />
              <span>Preview Slideshow</span>
            </Button>

            <DashboardRefreshButton
              alwaysShowLiveBadge
              onRefresh={() => fetchOverview(false)}
              isRefreshing={loading}
              lastUpdated={lastUpdated}
            />

            <Button
              type="button"
              variant="outline"
              onClick={() => setIsTimingOpen(true)}
              className="h-9 sm:h-10 px-3 rounded-xl text-xs font-semibold gap-1.5 cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
            >
              <Clock className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
              <span>
                Timing ({timingSettings.autoplayEnabled ? `${timingSettings.slideDurationSeconds}s` : 'Manual'})
              </span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCategoriesOpen(true)}
              className="h-9 sm:h-10 px-3 rounded-xl text-xs font-semibold gap-1.5 cursor-pointer whitespace-nowrap shrink-0 tabular-nums"
            >
              <FolderKanban className="h-3.5 w-3.5 text-[var(--accent-primary)] shrink-0" />
              <span>Categories ({categories.length})</span>
            </Button>
          </div>
        </div>

        {/* Overview Statistics Cards */}
        {isInitialLoading ? (
          <SlideshowCmsStatsSkeleton />
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3 pt-1">
            {[
              {
                key: 'ALL' as const,
                label: 'Total Banners',
                count: stats.total,
                icon: Layers,
                tone: 'text-[var(--text-primary)]',
              },
              {
                key: 'ACTIVE' as const,
                label: 'Active Live',
                count: stats.active,
                icon: CheckCircle2,
                tone: 'text-emerald-600 dark:text-emerald-400',
              },
              {
                key: 'SCHEDULED' as const,
                label: 'Scheduled',
                count: stats.scheduled,
                icon: Calendar,
                tone: 'text-amber-600 dark:text-amber-400',
              },
              {
                key: 'DRAFT' as const,
                label: 'Drafts',
                count: stats.draft,
                icon: FileEdit,
                tone: 'text-slate-600 dark:text-slate-300',
              },
              {
                key: 'EXPIRED' as const,
                label: 'Expired',
                count: stats.expired,
                icon: TimerOff,
                tone: 'text-rose-600 dark:text-rose-400',
              },
              {
                key: 'INACTIVE' as const,
                label: 'Inactive',
                count: stats.inactive,
                icon: Power,
                tone: 'text-zinc-500 dark:text-zinc-400',
              },
            ].map((item) => {
              const Icon = item.icon;
              const selected = statusFilter === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setStatusFilter(item.key)}
                  className={cn(
                    'rounded-xl border p-3 text-left transition-colors cursor-pointer min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]',
                    selected
                      ? 'border-[var(--accent-primary)] bg-[var(--accent-subtle)]'
                      : 'border-[var(--border-default)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)]'
                  )}
                >
                  <div className="flex items-center justify-between gap-2 min-w-0">
                    <span className="text-[11px] font-semibold text-[var(--text-muted)] truncate">
                      {item.label}
                    </span>
                    <Icon className={cn('h-4 w-4 shrink-0', item.tone)} />
                  </div>
                  <p className={cn('text-xl sm:text-2xl font-bold tracking-tight tabular-nums mt-1', item.tone)}>
                    {item.count}
                  </p>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Filter, Search & Sort Bar */}
      {isInitialLoading ? (
        <SlideshowCmsFiltersSkeleton />
      ) : (
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 sm:p-4 flex flex-col lg:flex-row lg:items-center gap-2.5 sm:gap-3 min-w-0">
          <div className="relative flex-1 min-w-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--text-muted)] pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, eyebrow, category, CTA, or tags..."
              className="h-10 pl-9 text-xs sm:text-sm rounded-xl w-full"
            />
          </div>

          <div className="grid grid-cols-1 min-[420px]:grid-cols-3 lg:flex lg:items-center gap-2 shrink-0 min-w-0">
            <select
              aria-label="Filter by banner category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="h-10 w-full lg:w-auto min-w-0 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 text-xs font-semibold text-[var(--text-primary)]"
            >
              <option value="ALL">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by banner status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | BannerLifecycleStatus)}
              className="h-10 w-full lg:w-auto min-w-0 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 text-xs font-semibold text-[var(--text-primary)]"
            >
              <option value="ALL">All Statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="SCHEDULED">Scheduled</option>
              <option value="DRAFT">Draft</option>
              <option value="EXPIRED">Expired</option>
              <option value="INACTIVE">Inactive</option>
            </select>

            <select
              aria-label="Sort banners"
              value={`${sortBy}:${sortDir}`}
              onChange={(e) => {
                const [field, dir] = e.target.value.split(':') as [
                  'displayOrder' | 'createdAt' | 'updatedAt',
                  'asc' | 'desc',
                ];
                setSortBy(field);
                setSortDir(dir);
              }}
              className="h-10 w-full lg:w-auto min-w-0 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 text-xs font-semibold text-[var(--text-primary)]"
            >
              <option value="displayOrder:asc">Order (1 → N)</option>
              <option value="displayOrder:desc">Order (N → 1)</option>
              <option value="createdAt:desc">Created (Newest First)</option>
              <option value="createdAt:asc">Created (Oldest First)</option>
              <option value="updatedAt:desc">Recently Updated</option>
            </select>
          </div>
        </div>
      )}

      {/* Content Area */}
      {isInitialLoading ? (
        <SlideshowCmsListSkeleton isCollapsed={isCollapsed} />
      ) : error ? (
        <ErrorState title="Unable to Load Slideshow CMS" message={error} onRetry={() => fetchOverview(false)} />
      ) : filteredBanners.length === 0 ? (
        <EmptyState
          icon={Layers}
          title={banners.length === 0 ? 'No Promotional Banners Created Yet' : 'No Matching Banners'}
          description={
            banners.length === 0
              ? 'Create your first promotional banner with custom desktop & smartphone images and Kathmandu-timezone scheduling.'
              : 'Try adjusting your search query, category filter, or status filter.'
          }
          actionLabel={banners.length === 0 ? 'Create First Banner' : 'Clear Filters'}
          onAction={
            banners.length === 0
              ? handleOpenCreate
              : () => {
                  setSearchQuery('');
                  setCategoryFilter('ALL');
                  setStatusFilter('ALL');
                }
          }
        />
      ) : (
        <div className="space-y-4 min-w-0">
          {/* Tier 1: Desktop Full Fixed-Column Table (lg+ collapsed / xl+ expanded) */}
          <div
            className={cn(
              desktopTableClass,
              'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden mts-shell-card'
            )}
          >
            <table className="w-full table-fixed text-left border-collapse">
              <colgroup>
                <col className="w-[8%]" />
                <col className="w-[27%]" />
                <col className="w-[13%]" />
                <col className="w-[13%]" />
                <col className="w-[16%]" />
                <col className="w-[10%]" />
                <col className="w-[13%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3.5 px-3">Order</th>
                  <th className="py-3.5 px-3">Banner</th>
                  <th className="py-3.5 px-3">Category</th>
                  <th className="py-3.5 px-3">Media</th>
                  <th className="py-3.5 px-3">Schedule (NPT)</th>
                  <th className="py-3.5 px-3">Status</th>
                  <th className="py-3.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)] text-xs">
                {paginatedBanners.map((banner) => {
                  const statusBadge = STATUS_META[banner.lifecycleStatus];
                  const globalIdx = orderedAllIds.indexOf(banner.id);
                  const catColor = categoryColorMap.get(banner.categoryId || '') || '#6366F1';
                  const publishStartAt = banner.scheduleStartAt;

                  return (
                    <tr
                      key={banner.id}
                      className="hover:bg-[var(--surface-hover)] transition-colors"
                    >
                      <td className="py-3.5 px-3 align-middle">
                        <div className="flex items-center gap-1">
                          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] font-bold tabular-nums text-[var(--text-primary)] shrink-0">
                            {banner.displayOrder}
                          </span>
                          <div className="flex flex-col shrink-0">
                            <button
                              type="button"
                              disabled={reordering || globalIdx <= 0}
                              onClick={() => handleMoveOrder(globalIdx, -1)}
                              aria-label={`Move ${banner.title} up`}
                              className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowUp className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              disabled={reordering || globalIdx === -1 || globalIdx >= orderedAllIds.length - 1}
                              onClick={() => handleMoveOrder(globalIdx, 1)}
                              aria-label={`Move ${banner.title} down`}
                              className="p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] disabled:opacity-25 cursor-pointer"
                            >
                              <ArrowDown className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 align-middle min-w-0">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="h-12 w-20 rounded-xl border border-[var(--border-default)] bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center">
                            {banner.desktopImageUrl ? (
                              <img
                                src={banner.desktopImageUrl}
                                alt={banner.title}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="text-[10px] text-slate-400">No Image</span>
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            {banner.eyebrowLabel && (
                              <p
                                title={banner.eyebrowLabel}
                                className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent-primary)] dark:text-[var(--accent-light)] truncate"
                              >
                                {banner.eyebrowLabel}
                              </p>
                            )}
                            <p
                              title={banner.title}
                              className="font-semibold text-xs sm:text-sm text-[var(--text-primary)] truncate"
                            >
                              {banner.title}
                            </p>
                            {banner.subtitle && (
                              <p
                                title={banner.subtitle}
                                className="text-[11px] text-[var(--text-muted)] truncate"
                              >
                                {banner.subtitle}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 align-middle min-w-0">
                        <span
                          title={banner.categoryName}
                          className="inline-flex items-center gap-1.5 max-w-full rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-1 text-[11px] font-semibold text-[var(--text-primary)]"
                        >
                          <span
                            className="h-2 w-2 rounded-full shrink-0"
                            style={{ backgroundColor: catColor }}
                          />
                          <span className="truncate">{banner.categoryName}</span>
                        </span>
                      </td>

                      <td className="py-3.5 px-3 align-middle min-w-0">
                        <div className="flex flex-col gap-1 text-[11px] font-medium">
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 truncate',
                              banner.desktopImageUrl
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-rose-600 dark:text-rose-400'
                            )}
                          >
                            <Monitor className="h-3 w-3 shrink-0" />
                            <span>{banner.desktopImageUrl ? 'Desktop ready' : 'No desktop'}</span>
                          </span>
                          <span
                            className={cn(
                              'inline-flex items-center gap-1 truncate',
                              banner.mobileImageUrl
                                ? 'text-emerald-600 dark:text-emerald-400'
                                : 'text-[var(--text-muted)]'
                            )}
                          >
                            <Smartphone className="h-3 w-3 shrink-0" />
                            <span>{banner.mobileImageUrl ? 'Mobile custom' : 'Desktop fallback'}</span>
                          </span>
                        </div>
                      </td>

                      <td className="py-3.5 px-3 align-middle text-[11px] text-[var(--text-secondary)] tabular-nums min-w-0">
                        <div className="truncate" title={`Start: ${formatKathmanduDateTimeLabel(publishStartAt)}`}>
                          Start: {formatKathmanduDateTimeLabel(publishStartAt)}
                        </div>
                        <div className="truncate" title={`End: ${formatKathmanduDateTimeLabel(banner.scheduleEndAt)}`}>
                          End: {formatKathmanduDateTimeLabel(banner.scheduleEndAt)}
                        </div>
                        <div
                          className="text-[10px] text-[var(--text-muted)] truncate mt-0.5"
                          title={`Updated: ${formatNepalDateTime(banner.updatedAt)}`}
                        >
                          Updated {formatNepalDateTime(banner.updatedAt)}
                        </div>
                      </td>

                      <td className="py-3.5 px-3 align-middle">
                        <Badge className={cn('border font-semibold text-[11px]', statusBadge.className)}>
                          {statusBadge.label}
                        </Badge>
                      </td>

                      <td className="py-3.5 px-3 align-middle">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handlePreviewSingle(banner)}
                            aria-label={`Preview ${banner.title}`}
                            title="Preview Banner"
                            className="h-8 w-8 rounded-lg cursor-pointer"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleOpenEdit(banner)}
                            aria-label={`Edit ${banner.title}`}
                            title="Edit Banner"
                            className="h-8 w-8 rounded-lg cursor-pointer"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          {renderBannerOverflowMenu(banner, globalIdx, false)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Tier 2: Tablet & Compact Laptop Fixed-Column Table (md to < lg/xl depending on sidebar state) */}
          <div
            className={cn(
              tabletTableClass,
              'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden mts-shell-card'
            )}
          >
            <table className="w-full table-fixed text-left border-collapse">
              <colgroup>
                <col className="w-[34%]" />
                <col className="w-[20%]" />
                <col className="w-[18%]" />
                <col className="w-[12%]" />
                <col className="w-[16%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3 px-3">Banner</th>
                  <th className="py-3 px-3">Category &amp; Media</th>
                  <th className="py-3 px-3">Schedule (NPT)</th>
                  <th className="py-3 px-3">Status</th>
                  <th className="py-3 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-default)] text-xs">
                {paginatedBanners.map((banner) => {
                  const statusBadge = STATUS_META[banner.lifecycleStatus];
                  const globalIdx = orderedAllIds.indexOf(banner.id);
                  const catColor = categoryColorMap.get(banner.categoryId || '') || '#6366F1';

                  return (
                    <tr key={banner.id} className="hover:bg-[var(--surface-hover)] transition-colors">
                      <td className="py-3 px-3 align-middle min-w-0">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="relative h-11 w-16 rounded-lg border border-[var(--border-default)] bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center">
                            {banner.desktopImageUrl ? (
                              <img
                                src={banner.desktopImageUrl}
                                alt={banner.title}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <span className="text-[9px] text-slate-400">None</span>
                            )}
                            <span className="absolute top-0.5 left-0.5 rounded bg-black/75 px-1 text-[9px] font-bold text-white tabular-nums">
                              #{banner.displayOrder}
                            </span>
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            {banner.eyebrowLabel && (
                              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent-primary)] dark:text-[var(--accent-light)] truncate">
                                {banner.eyebrowLabel}
                              </p>
                            )}
                            <p
                              title={banner.title}
                              className="font-semibold text-xs text-[var(--text-primary)] truncate"
                            >
                              {banner.title}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="py-3 px-3 align-middle min-w-0 space-y-1">
                        <span
                          title={banner.categoryName}
                          className="inline-flex items-center gap-1.5 max-w-full rounded-md border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-primary)]"
                        >
                          <span
                            className="h-1.5 w-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: catColor }}
                          />
                          <span className="truncate">{banner.categoryName}</span>
                        </span>
                        <div className="flex items-center gap-2 text-[10px] text-[var(--text-muted)]">
                          <span className="inline-flex items-center gap-0.5">
                            <Monitor className="h-3 w-3" />
                            {banner.desktopImageUrl ? 'Desk' : 'None'}
                          </span>
                          <span className="inline-flex items-center gap-0.5">
                            <Smartphone className="h-3 w-3" />
                            {banner.mobileImageUrl ? 'Mob' : 'Auto'}
                          </span>
                        </div>
                      </td>

                      <td className="py-3 px-3 align-middle text-[10px] text-[var(--text-secondary)] tabular-nums min-w-0">
                        <div className="truncate">Start: {formatKathmanduDateTimeLabel(banner.scheduleStartAt)}</div>
                        <div className="truncate">End: {formatKathmanduDateTimeLabel(banner.scheduleEndAt)}</div>
                      </td>

                      <td className="py-3 px-3 align-middle">
                        <Badge className={cn('border font-semibold text-[10px]', statusBadge.className)}>
                          {statusBadge.label}
                        </Badge>
                      </td>

                      <td className="py-3 px-3 align-middle">
                        <div className="flex items-center justify-end gap-0.5">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handlePreviewSingle(banner)}
                            aria-label={`Preview ${banner.title}`}
                            className="h-8 w-8 rounded-lg cursor-pointer"
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => handleOpenEdit(banner)}
                            aria-label={`Edit ${banner.title}`}
                            className="h-8 w-8 rounded-lg cursor-pointer"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          {renderBannerOverflowMenu(banner, globalIdx, true)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Tier 3: Mobile Stacked Cards (< md) */}
          <div className="grid grid-cols-1 gap-3 md:hidden">
            {paginatedBanners.map((banner) => {
              const statusBadge = STATUS_META[banner.lifecycleStatus];
              const globalIdx = orderedAllIds.indexOf(banner.id);
              const catColor = categoryColorMap.get(banner.categoryId || '') || '#6366F1';

              return (
                <article
                  key={banner.id}
                  className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden mts-shell-card flex flex-col min-w-0"
                >
                  <div className="relative h-36 bg-slate-900">
                    {banner.desktopImageUrl ? (
                      <img
                        src={banner.desktopImageUrl}
                        alt={banner.title}
                        referrerPolicy="no-referrer"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="h-full w-full flex items-center justify-center text-xs text-slate-400">
                        No Desktop Image
                      </div>
                    )}
                    <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5">
                      <span className="rounded-lg bg-black/75 px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
                        #{banner.displayOrder}
                      </span>
                      <Badge className={cn('border font-semibold text-[10px]', statusBadge.className)}>
                        {statusBadge.label}
                      </Badge>
                    </div>
                  </div>

                  <div className="p-4 flex-1 space-y-2 min-w-0">
                    {banner.eyebrowLabel && (
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--accent-primary)] dark:text-[var(--accent-light)] truncate">
                        {banner.eyebrowLabel}
                      </p>
                    )}
                    <h3 className="text-sm font-bold text-[var(--text-primary)] leading-snug break-words">
                      {banner.title}
                    </h3>
                    {banner.subtitle && (
                      <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                        {banner.subtitle}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[11px] text-[var(--text-secondary)] pt-0.5">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: catColor }}
                        />
                        {banner.categoryName}
                      </span>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Monitor className="h-3 w-3" />
                        {banner.desktopImageUrl ? 'Desktop' : 'No desktop'}
                      </span>
                      <span aria-hidden="true" className="text-[var(--text-muted)]">·</span>
                      <span className="inline-flex items-center gap-1">
                        <Smartphone className="h-3 w-3" />
                        {banner.mobileImageUrl ? 'Mobile' : 'Fallback'}
                      </span>
                    </div>

                    <div className="text-[11px] text-[var(--text-muted)] space-y-0.5 tabular-nums pt-0.5">
                      <p>
                        Schedule: {formatKathmanduDateTimeLabel(banner.scheduleStartAt)} →{' '}
                        {formatKathmanduDateTimeLabel(banner.scheduleEndAt)}
                      </p>
                      <p>Updated: {formatNepalDateTime(banner.updatedAt)}</p>
                    </div>
                  </div>

                  <div className="p-3 border-t border-[var(--border-default)] bg-[var(--surface-secondary)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={reordering || globalIdx <= 0}
                        onClick={() => handleMoveOrder(globalIdx, -1)}
                        aria-label={`Move ${banner.title} up`}
                        className="h-10 w-10 p-0 rounded-xl cursor-pointer"
                      >
                        <ArrowUp className="h-4 w-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={reordering || globalIdx === -1 || globalIdx >= orderedAllIds.length - 1}
                        onClick={() => handleMoveOrder(globalIdx, 1)}
                        aria-label={`Move ${banner.title} down`}
                        className="h-10 w-10 p-0 rounded-xl cursor-pointer"
                      >
                        <ArrowDown className="h-4 w-4" />
                      </Button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handlePreviewSingle(banner)}
                        className="h-10 px-3 rounded-xl text-xs font-semibold gap-1.5 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>Preview</span>
                      </Button>
                      <Button
                        type="button"
                        variant="accent"
                        size="sm"
                        onClick={() => handleOpenEdit(banner)}
                        className="h-10 px-3 rounded-xl text-xs font-semibold gap-1.5 cursor-pointer"
                      >
                        <Edit className="h-3.5 w-3.5" />
                        <span>Edit</span>
                      </Button>
                      {renderBannerOverflowMenu(banner, globalIdx, false)}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-4 py-3 text-xs">
              <span className="text-[var(--text-muted)] font-semibold tabular-nums">
                Page {currentPage} of {totalPages} ({filteredBanners.length} banner
                {filteredBanners.length === 1 ? '' : 's'})
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  className="h-9 px-3 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  className="h-9 px-3 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Create / Edit Banner Form Dialog */}
      <BannerEditorDialog
        open={isEditorOpen}
        onOpenChange={setIsEditorOpen}
        banner={editingBanner}
        categories={categories}
        timingSettings={timingSettings}
        nextDisplayOrder={nextDisplayOrder}
        onSaved={() => fetchOverview(true)}
        onCategoryCreated={() => fetchOverview(true)}
      />

      {/* Live Preview Modal (Single or Multi-Banner Carousel) */}
      <BannerLivePreviewModal
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        banners={previewBanners}
        settings={timingSettings}
        mode={previewMode}
        initialDevice={previewDevice}
      />

      {/* Dynamic Banner Categories Modal */}
      <BannerCategoriesDialog
        open={isCategoriesOpen}
        onOpenChange={setIsCategoriesOpen}
        categories={categories}
        onChanged={() => fetchOverview(true)}
      />

      {/* Automatic Slideshow Timing Controls Modal */}
      <SlideshowTimingDialog
        open={isTimingOpen}
        onOpenChange={setIsTimingOpen}
        settings={timingSettings}
        onSaved={(next) => setTimingSettings(next)}
      />

      {/* Destructive Delete Confirmation Dialog */}
      <DestructiveConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete Promotional Banner?"
        description="This permanently removes the promotional banner and cleans up any unreferenced uploaded assets. This action cannot be undone."
        itemName={deleteTarget?.title}
        confirmWord="DELETE"
        confirmButtonText="Delete Banner"
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
}
