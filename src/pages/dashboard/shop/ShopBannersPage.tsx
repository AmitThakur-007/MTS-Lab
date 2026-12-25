import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '@/services/api';
import { useOptimisticAction } from '@/hooks/useOptimisticAction';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import { useDashboardSidebar } from '@/context/SidebarContext';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { DestructiveConfirmDialog } from '@/components/common/DestructiveConfirmDialog';
import { ShopBannersListSkeleton } from '@/components/shop/ShopSkeletons';
import {
  ShopBannerFormDialog,
  ShopBannerLivePreviewCard,
} from '@/components/shop/ShopBannerFormDialog';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { format } from 'date-fns';
import {
  getShopCapabilitiesForRole,
  isShopBannerCurrentlyEligible,
  isStaticSlotPlacement,
  SHOP_BANNER_PLACEMENT_LABELS,
  type ShopBannerPlacement,
  type ShopBannerRecord,
  type ShopCategoryRecord,
  type ShopPublicConfigResponse,
} from '@/types/shop';
import {
  Image as ImageIcon,
  Plus,
  Search,
  Edit,
  Trash2,
  ArrowUp,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  Eye,
  Monitor,
  Tablet,
  Smartphone,
  Power,
  Calendar,
  SlidersHorizontal,
  Play,
  Pause,
  Save,
  Loader2,
  LayoutGrid,
  Send,
  GripVertical,
  Layers,
  Sun,
  Moon,
} from 'lucide-react';

type BannerScheduleBadge = {
  label: string;
  tone: string;
  key: 'LIVE' | 'SCHEDULED' | 'EXPIRED' | 'INACTIVE';
};

function getBannerScheduleBadge(banner: ShopBannerRecord): BannerScheduleBadge {
  if (banner.status !== 'ACTIVE') {
    return {
      key: 'INACTIVE',
      label: 'Inactive',
      tone: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
    };
  }
  const now = Date.now();
  if (banner.startsAt) {
    const startMs = new Date(banner.startsAt).getTime();
    if (!Number.isNaN(startMs) && now < startMs) {
      return {
        key: 'SCHEDULED',
        label: 'Scheduled',
        tone: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800',
      };
    }
  }
  if (banner.endsAt) {
    const endMs = new Date(banner.endsAt).getTime();
    if (!Number.isNaN(endMs) && now > endMs) {
      return {
        key: 'EXPIRED',
        label: 'Expired',
        tone: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800',
      };
    }
  }
  return {
    key: 'LIVE',
    label: 'Active Live',
    tone: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800',
  };
}

const STATIC_SLOT_META: Array<{
  placement: 'SHOP_STATIC_1' | 'SHOP_STATIC_2' | 'SHOP_STATIC_3';
  slotLabel: string;
  roleTitle: string;
}> = [
  {
    placement: 'SHOP_STATIC_1',
    slotLabel: 'Static Slot 1',
    roleTitle: 'iPhone Repair',
  },
  {
    placement: 'SHOP_STATIC_2',
    slotLabel: 'Static Slot 2',
    roleTitle: 'Android Repair',
  },
  {
    placement: 'SHOP_STATIC_3',
    slotLabel: 'Static Slot 3',
    roleTitle: 'Advanced Repair Laboratory',
  },
];

function BannerThumbnail({
  src,
  alt,
  className,
}: {
  src?: string | null;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    setFailed(false);
  }, [src]);
  if (!src || failed) {
    return (
      <div
        className={cn(
          'flex items-center justify-center bg-[var(--raised)] text-[var(--ink-2)]',
          className
        )}
      >
        <Layers className="w-4 h-4" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export default function ShopBannersPage() {
  const { user } = useAuthStore();
  const capabilities = getShopCapabilitiesForRole(user?.role);
  const { isCollapsed } = useDashboardSidebar();

  const [banners, setBanners] = useState<ShopBannerRecord[]>([]);
  const [categories, setCategories] = useState<ShopCategoryRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const [heroAutoplayEnabled, setHeroAutoplayEnabled] = useState(true);
  const [heroSlideSeconds, setHeroSlideSeconds] = useState('5.5');
  const [savingSliderConfig, setSavingSliderConfig] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [placementFilter, setPlacementFilter] = useState<'ALL' | ShopBannerPlacement>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'LIVE' | 'SCHEDULED' | 'EXPIRED' | 'INACTIVE'>('ALL');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingBanner, setEditingBanner] = useState<ShopBannerRecord | null>(null);
  const [defaultFormPlacement, setDefaultFormPlacement] = useState<ShopBannerPlacement>('SHOP_HERO');

  const [previewBanner, setPreviewBanner] = useState<ShopBannerRecord | null>(null);
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'android' | 'iphone'>('desktop');
  const [previewTheme, setPreviewTheme] = useState<'light' | 'dark'>('light');

  const [deleteTarget, setDeleteTarget] = useState<ShopBannerRecord | null>(null);
  const [reordering, setReordering] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [publishingAll, setPublishingAll] = useState(false);
  const [draggedBannerId, setDraggedBannerId] = useState<string | null>(null);

  const optimisticStatusAction = useOptimisticAction<
    ShopBannerRecord[],
    { banner: ShopBannerRecord; nextStatus: 'ACTIVE' | 'INACTIVE' }
  >();

  const fetchBanners = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [bannersRes, catsRes, configRes] = await Promise.all([
        api.get<{ banners: ShopBannerRecord[] }>('/shop/banners', { forceFresh: true }),
        api.get<{ categories: ShopCategoryRecord[] }>('/shop/categories').catch(() => ({ categories: [] })),
        api.get<ShopPublicConfigResponse>('/public/shop/config', { forceFresh: true }).catch(() => null),
      ]);
      setBanners(bannersRes.banners || []);
      setCategories(catsRes.categories || []);
      if (configRes?.store) {
        setHeroAutoplayEnabled(configRes.store.heroAutoplayEnabled !== false);
        const ms = Number(configRes.store.heroSlideDurationMs) || 5500;
        setHeroSlideSeconds((ms / 1000).toFixed(1).replace(/\.0$/, ''));
      }
      setLastUpdated(new Date());
    } catch (err: any) {
      setError(err?.message || 'Failed to load Shop banners.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchBanners();
  }, [fetchBanners]);

  useRealtimeSync(['shopbanner', 'shopcategory', 'shopmedia', 'shopsettings'], () => {
    fetchBanners(true);
  });

  const handleSaveSliderControls = async () => {
    const parsedSec = Number(heroSlideSeconds);
    if (!Number.isFinite(parsedSec) || parsedSec < 2.5 || parsedSec > 15) {
      toast.error('Slide duration must be between 2.5 and 15 seconds.');
      return;
    }

    setSavingSliderConfig(true);
    try {
      await api.put('/shop/settings', {
        store: {
          heroAutoplayEnabled,
          heroSlideDurationMs: Math.round(parsedSec * 1000),
        },
      });
      toast.success('Main slider playback settings saved');
      await fetchBanners(true);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save slider settings');
    } finally {
      setSavingSliderConfig(false);
    }
  };

  const filteredBanners = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return banners.filter((banner) => {
      if (placementFilter !== 'ALL' && banner.placement !== placementFilter) return false;
      const sched = getBannerScheduleBadge(banner);
      if (statusFilter !== 'ALL' && sched.key !== statusFilter) return false;
      if (q) {
        const hay = `${banner.title} ${banner.subtitle || ''} ${banner.badgeText || ''} ${banner.promotionalDescription || ''} ${banner.categoryName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [banners, searchTerm, placementFilter, statusFilter]);

  const liveCount = useMemo(
    () => banners.filter((b) => b.publishState !== 'DRAFT' && isShopBannerCurrentlyEligible(b)).length,
    [banners]
  );

  const pendingDraftsCount = useMemo(
    () => banners.filter((b) => b.hasUnpublishedChanges || b.publishState === 'DRAFT').length,
    [banners]
  );

  const mainHeroSlides = useMemo(
    () => banners.filter((b) => b.placement === 'SHOP_HERO'),
    [banners]
  );

  const orderedStaticSlots = useMemo(() => {
    const existingStatic = banners.filter((b) => isStaticSlotPlacement(b.placement));
    const sorted = [...existingStatic].sort((a, b) => a.displayOrder - b.displayOrder);
    const missingSlots = STATIC_SLOT_META.filter(
      (meta) => !sorted.some((b) => b.placement === meta.placement)
    );
    return { existing: sorted, missing: missingSlots };
  }, [banners]);

  const handleToggleStatus = async (banner: ShopBannerRecord) => {
    const nextStatus = banner.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    await optimisticStatusAction.execute(
      {
        currentState: banners,
        updateLocalState: setBanners,
        optimisticTransform: (prev, payload) =>
          prev.map((b) =>
            b.id === payload.banner.id ? { ...b, status: payload.nextStatus } : b
          ),
        serverMutation: (payload) =>
          api.patch(`/shop/banners/${payload.banner.id}/status`, { status: payload.nextStatus }),
        successMessage: `Banner set to ${nextStatus === 'ACTIVE' ? 'Active' : 'Inactive'}`,
        errorMessage: (err) => err?.message || 'Failed to toggle banner status',
        onSuccess: () => {
          fetchBanners(true);
        },
      },
      { banner, nextStatus }
    );
  };

  const handlePublishSingle = async (banner: ShopBannerRecord) => {
    setPublishingId(banner.id);
    try {
      await api.post(`/shop/banners/${banner.id}/publish`, {});
      toast.success(`Published "${banner.title}" live to /shop`);
      await fetchBanners(true);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to publish banner');
    } finally {
      setPublishingId(null);
    }
  };

  const handlePublishAllPending = async () => {
    setPublishingAll(true);
    try {
      const res = await api.post<{ publishedCount: number }>('/shop/banners/publish-all', {});
      toast.success(`Published ${res.publishedCount || pendingDraftsCount} pending banner update(s)`);
      await fetchBanners(true);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to publish pending updates');
    } finally {
      setPublishingAll(false);
    }
  };

  const persistBannerOrder = async (reorderedList: ShopBannerRecord[]) => {
    const previousBanners = banners;
    setReordering(true);
    setBanners(reorderedList);
    try {
      await api.patch('/shop/banners/reorder', {
        orderedIds: reorderedList.map((b) => b.id),
      });
      toast.success('Banner display order updated live');
      await fetchBanners(true);
    } catch (err: any) {
      setBanners(previousBanners);
      toast.error(err?.message || 'Failed to reorder banners');
    } finally {
      setReordering(false);
    }
  };

  const handleMoveOrder = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= banners.length || reordering) return;
    const reordered = [...banners];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    await persistBannerOrder(reordered);
  };

  const handleMoveStaticSlot = async (bannerId: string, direction: -1 | 1) => {
    const staticList = orderedStaticSlots.existing;
    const idx = staticList.findIndex((b) => b.id === bannerId);
    const targetIdx = idx + direction;
    if (idx === -1 || targetIdx < 0 || targetIdx >= staticList.length || reordering) return;

    const swappedStatic = [...staticList];
    const [moved] = swappedStatic.splice(idx, 1);
    swappedStatic.splice(targetIdx, 0, moved);

    const nonStatic = banners.filter((b) => !isStaticSlotPlacement(b.placement));
    await persistBannerOrder([...nonStatic, ...swappedStatic]);
  };

  const handleDropReorder = async (targetBannerId: string) => {
    if (!draggedBannerId || draggedBannerId === targetBannerId || reordering) {
      setDraggedBannerId(null);
      return;
    }
    const sourceIdx = banners.findIndex((b) => b.id === draggedBannerId);
    const targetIdx = banners.findIndex((b) => b.id === targetBannerId);
    setDraggedBannerId(null);
    if (sourceIdx === -1 || targetIdx === -1) return;

    const reordered = [...banners];
    const [moved] = reordered.splice(sourceIdx, 1);
    reordered.splice(targetIdx, 0, moved);
    await persistBannerOrder(reordered);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await api.delete(`/shop/banners/${deleteTarget.id}`);
    toast.success('Banner deleted');
    await fetchBanners(true);
  };

  const desktopTableClass = cn('hidden', isCollapsed ? 'lg:block' : 'xl:block');
  const tabletTableClass = cn('hidden md:block', isCollapsed ? 'lg:hidden' : 'xl:hidden');

  return (
    <div className="space-y-5 min-w-0 w-full max-w-full overflow-x-hidden">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            Banner Management
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Manage the 4-Banner Shop Hero (1 rotating main slider + 3 static slot banners) across desktop, tablet &amp; mobile ({liveCount} live now / {banners.length} total).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefreshButton
            onRefresh={() => fetchBanners(true)}
            lastUpdated={lastUpdated}
            size="sm"
          />
          {capabilities.canManageBanners && pendingDraftsCount > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={publishingAll}
              onClick={handlePublishAllPending}
              className="rounded-xl h-9 text-xs font-bold gap-1.5 border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 cursor-pointer"
            >
              {publishingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>Publish Pending ({pendingDraftsCount})</span>
            </Button>
          )}
          {capabilities.canManageBanners && (
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={() => {
                setEditingBanner(null);
                setDefaultFormPlacement('SHOP_HERO');
                setIsFormOpen(true);
              }}
              className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Banner</span>
            </Button>
          )}
        </div>
      </div>

      {/* Four-Banner Shop Hero Slot Manager */}
      <div className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400 shrink-0">
              <LayoutGrid className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
                Four-Banner Shop Hero Slot Manager
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Slot 0 rotates active Shop Main Hero Slides automatically. Static Slots 1–3 display in exact order below—drag cards or use arrows to reorder.
              </p>
            </div>
          </div>

          {capabilities.canManageBanners && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-2">
              <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--text-muted)]" />
              <button
                type="button"
                onClick={() => setHeroAutoplayEnabled((v) => !v)}
                className={cn(
                  'inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer',
                  heroAutoplayEnabled
                    ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/40'
                    : 'bg-[var(--surface-primary)] text-[var(--text-muted)] border-[var(--border-default)]'
                )}
              >
                {heroAutoplayEnabled ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
                <span>Autoplay: {heroAutoplayEnabled ? 'On' : 'Off'}</span>
              </button>
              <div className="flex items-center gap-1.5">
                <label htmlFor="slider-duration-sec" className="text-[11px] font-semibold text-[var(--text-secondary)]">
                  Duration (sec)
                </label>
                <Input
                  id="slider-duration-sec"
                  type="number"
                  min={2.5}
                  max={15}
                  step={0.5}
                  value={heroSlideSeconds}
                  onChange={(e) => setHeroSlideSeconds(e.target.value)}
                  className="w-16 h-8 rounded-lg text-xs text-center font-bold bg-[var(--surface-primary)]"
                />
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={savingSliderConfig}
                onClick={handleSaveSliderControls}
                className="h-8 px-2.5 rounded-lg text-xs font-bold gap-1 cursor-pointer"
              >
                {savingSliderConfig ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Save Slider</span>
              </Button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          {/* Main Sliding Banner Slot Overview */}
          <div className="lg:col-span-5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Badge variant="outline" className="text-[10px] font-bold mb-1">
                  Position 1 · Main Slider (~67% Desktop Width)
                </Badge>
                <p className="text-sm font-extrabold text-[var(--text-primary)]">
                  Shop Main Hero Slides ({mainHeroSlides.filter((b) => isShopBannerCurrentlyEligible(b)).length} active / {mainHeroSlides.length} slides)
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Auto-rotating showcase with desktop, tablet &amp; mobile image configurations.
                </p>
              </div>
              {capabilities.canManageBanners && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setEditingBanner(null);
                    setDefaultFormPlacement('SHOP_HERO');
                    setIsFormOpen(true);
                  }}
                  className="h-8 rounded-xl text-xs font-bold gap-1 shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Slide</span>
                </Button>
              )}
            </div>
            {mainHeroSlides.length > 0 ? (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {mainHeroSlides.slice(0, 4).map((slide) => (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => {
                      setEditingBanner(slide);
                      setIsFormOpen(true);
                    }}
                    className="group relative w-32 shrink-0 rounded-lg overflow-hidden border border-[var(--border-default)] bg-zinc-900 text-left cursor-pointer"
                  >
                    <BannerThumbnail
                      src={slide.desktopImageUrl}
                      alt={slide.title}
                      className="w-full h-16 object-cover opacity-85 group-hover:scale-105 transition-transform"
                    />
                    <div className="p-1.5 bg-[var(--surface-primary)]">
                      <p className="text-[10px] font-bold text-[var(--text-primary)] truncate">{slide.title}</p>
                      <p className="text-[9px] text-[var(--text-muted)]">
                        #{slide.displayOrder} · {slide.status}
                        {slide.hasUnpublishedChanges ? ' · Draft' : ''}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-[var(--text-muted)] italic">
                No custom Shop Main Hero slides created yet; neutral showcase cards display until configured.
              </p>
            )}
          </div>

          {/* Static Slot Cards (Ordered by displayOrder, with Drag-and-Drop + Arrows) */}
          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {orderedStaticSlots.existing.map((slotBanner, idx) => {
              const sched = getBannerScheduleBadge(slotBanner);
              const meta = STATIC_SLOT_META.find((m) => m.placement === slotBanner.placement);
              const isDraftPending = Boolean(slotBanner.hasUnpublishedChanges || slotBanner.publishState === 'DRAFT');

              return (
                <div
                  key={slotBanner.id}
                  draggable={capabilities.canManageBanners && !reordering}
                  onDragStart={() => setDraggedBannerId(slotBanner.id)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => handleDropReorder(slotBanner.id)}
                  className={cn(
                    'rounded-xl border bg-[var(--surface-secondary)] p-2.5 flex flex-col justify-between gap-2 transition-all',
                    draggedBannerId === slotBanner.id
                      ? 'border-cyan-500 opacity-60 ring-2 ring-cyan-500/30'
                      : 'border-[var(--border-default)]'
                  )}
                >
                  <div className="space-y-1.5">
                    <div className="relative h-20 rounded-lg overflow-hidden bg-zinc-900 border border-[var(--border-subtle)]">
                      <BannerThumbnail
                        src={slotBanner.desktopImageUrl}
                        alt={slotBanner.title}
                        className="w-full h-full object-cover opacity-85"
                      />
                      <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-950/80 text-[9px] font-bold text-white">
                        {capabilities.canManageBanners && <GripVertical className="w-2.5 h-2.5 text-slate-300" />}
                        #{idx + 1} · {meta?.slotLabel || slotBanner.placement}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          'absolute bottom-1.5 right-1.5 text-[9px] font-bold px-1.5 py-0 bg-white/95 dark:bg-slate-950/90',
                          sched.tone
                        )}
                      >
                        {sched.label}
                      </Badge>
                    </div>
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-xs font-extrabold text-[var(--text-primary)] line-clamp-1">
                        {slotBanner.title}
                      </p>
                      {isDraftPending && (
                        <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/40 text-[9px] px-1.5 py-0 shrink-0">
                          Draft
                        </Badge>
                      )}
                    </div>
                    <p className="text-[10px] text-[var(--text-muted)] line-clamp-1">
                      Target: {slotBanner.targetDevice || 'all'} · Order #{slotBanner.displayOrder}
                    </p>
                  </div>

                  {capabilities.canManageBanners && (
                    <div className="flex flex-wrap items-center gap-1 pt-1.5 border-t border-[var(--border-subtle)]">
                      <Tooltip content="Move Earlier" side="top">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label="Move slot left"
                          disabled={idx === 0 || reordering}
                          onClick={() => handleMoveStaticSlot(slotBanner.id, -1)}
                          className="h-7 w-6 rounded-lg cursor-pointer"
                        >
                          <ArrowLeft className="w-3 h-3" />
                        </Button>
                      </Tooltip>
                      <Tooltip content="Move Later" side="top">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label="Move slot right"
                          disabled={idx >= orderedStaticSlots.existing.length - 1 || reordering}
                          onClick={() => handleMoveStaticSlot(slotBanner.id, 1)}
                          className="h-7 w-6 rounded-lg cursor-pointer"
                        >
                          <ArrowRight className="w-3 h-3" />
                        </Button>
                      </Tooltip>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingBanner(slotBanner);
                          setIsFormOpen(true);
                        }}
                        className="flex-1 h-7 rounded-lg text-[11px] font-bold cursor-pointer"
                      >
                        Edit
                      </Button>
                      {isDraftPending && (
                        <Tooltip content="Publish Live" side="top">
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Publish ${slotBanner.title}`}
                            disabled={publishingId === slotBanner.id}
                            onClick={() => handlePublishSingle(slotBanner)}
                            className="h-7 w-7 rounded-lg text-indigo-600 cursor-pointer"
                          >
                            {publishingId === slotBanner.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Send className="w-3.5 h-3.5" />
                            )}
                          </Button>
                        </Tooltip>
                      )}
                      <Tooltip content={slotBanner.status === 'ACTIVE' ? 'Deactivate Banner' : 'Activate Banner'} side="top">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          aria-label={slotBanner.status === 'ACTIVE' ? `Deactivate ${slotBanner.title}` : `Activate ${slotBanner.title}`}
                          onClick={() => handleToggleStatus(slotBanner)}
                          className={cn(
                            'h-7 w-7 rounded-lg cursor-pointer',
                            slotBanner.status === 'ACTIVE' ? 'text-emerald-600' : 'text-[var(--text-muted)]'
                          )}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </Button>
                      </Tooltip>
                    </div>
                  )}
                </div>
              );
            })}

            {orderedStaticSlots.missing.map((meta) => (
              <div
                key={meta.placement}
                className="rounded-xl border border-dashed border-[var(--border-default)] bg-[var(--surface-secondary)]/60 p-2.5 flex flex-col justify-between gap-2"
              >
                <div className="space-y-1.5">
                  <div className="relative h-20 rounded-lg overflow-hidden bg-[var(--raised)] border border-[var(--line)] flex items-center justify-center">
                    <Layers className="w-5 h-5 text-slate-400" />
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-950/80 text-[9px] font-bold text-white">
                      {meta.slotLabel}
                    </span>
                  </div>
                  <p className="text-xs font-extrabold text-[var(--text-primary)] line-clamp-1">
                    {meta.roleTitle}
                  </p>
                  <p className="text-[10px] text-[var(--text-muted)] line-clamp-1">
                    Unconfigured slot (neutral fallback)
                  </p>
                </div>
                {capabilities.canManageBanners && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setEditingBanner(null);
                      setDefaultFormPlacement(meta.placement);
                      setIsFormOpen(true);
                    }}
                    className="w-full h-7 rounded-lg text-[11px] font-bold cursor-pointer"
                  >
                    Configure Slot
                  </Button>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 flex flex-col lg:flex-row lg:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search banner title, subtitle, category..."
            className="pl-9 h-9 rounded-xl text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by placement"
            value={placementFilter}
            onChange={(e) => setPlacementFilter(e.target.value as 'ALL' | ShopBannerPlacement)}
            className="h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="ALL">All Placements</option>
            {(Object.keys(SHOP_BANNER_PLACEMENT_LABELS) as ShopBannerPlacement[]).map((key) => (
              <option key={key} value={key}>
                {SHOP_BANNER_PLACEMENT_LABELS[key]}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by eligibility status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium text-[var(--text-primary)]"
          >
            <option value="ALL">All States</option>
            <option value="LIVE">Active Live</option>
            <option value="SCHEDULED">Scheduled</option>
            <option value="EXPIRED">Expired</option>
            <option value="INACTIVE">Inactive</option>
          </select>
        </div>
      </div>

      {/* Content */}
      {loading && banners.length === 0 ? (
        <ShopBannersListSkeleton isCollapsed={isCollapsed} />
      ) : error && banners.length === 0 ? (
        <ErrorState
          title="Unable to load banners"
          message={error}
          onRetry={() => fetchBanners()}
        />
      ) : filteredBanners.length === 0 ? (
        <EmptyState
          icon={ImageIcon}
          title={banners.length === 0 ? 'No custom storefront banners created yet' : 'No banners match your filter'}
          description={
            banners.length === 0
              ? 'Create Shop Main Hero slides or configure any of the 3 Static Banner slots above.'
              : 'Adjust your placement, schedule status, or search filters.'
          }
          actionLabel={banners.length === 0 && capabilities.canManageBanners ? 'Create First Banner' : 'Clear Filters'}
          onAction={() => {
            if (banners.length === 0 && capabilities.canManageBanners) {
              setEditingBanner(null);
              setDefaultFormPlacement('SHOP_HERO');
              setIsFormOpen(true);
            } else {
              setSearchTerm('');
              setPlacementFilter('ALL');
              setStatusFilter('ALL');
            }
          }}
        />
      ) : (
        <>
          {/* Mobile Stacked Cards (< md) */}
          <div className="md:hidden space-y-3" data-testid="shop-banners-mobile-cards">
            {filteredBanners.map((banner) => {
              const sched = getBannerScheduleBadge(banner);
              const fullIndex = banners.findIndex((b) => b.id === banner.id);
              const isDraftPending = Boolean(banner.hasUnpublishedChanges || banner.publishState === 'DRAFT');
              return (
                <div
                  key={banner.id}
                  className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 space-y-3 shadow-xs"
                >
                  <div className="relative aspect-[16/7] rounded-xl overflow-hidden bg-zinc-900 border border-[var(--border-subtle)]">
                    <BannerThumbnail
                      src={banner.mobileImageUrl || banner.desktopImageUrl}
                      alt={banner.title}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute top-2 right-2 flex items-center gap-1">
                      {isDraftPending && (
                        <Badge className="bg-indigo-600 text-white text-[10px] font-bold">
                          Draft Pending
                        </Badge>
                      )}
                      <Badge variant="outline" className={cn('text-[10px] font-bold rounded-md px-2 py-0.5 bg-white/95 dark:bg-slate-950/90', sched.tone)}>
                        {sched.label}
                      </Badge>
                    </div>
                  </div>

                  <div className="space-y-1 min-w-0">
                    <p className="text-sm font-extrabold text-[var(--text-primary)] line-clamp-1">
                      {banner.title}
                    </p>
                    <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                      {SHOP_BANNER_PLACEMENT_LABELS[banner.placement]}
                      {banner.categoryName ? ` · ${banner.categoryName}` : ''}
                    </p>
                    {(banner.startsAt || banner.endsAt) && (
                      <p className="text-[11px] text-[var(--text-muted)] flex items-center gap-1">
                        <Calendar className="w-3 h-3 shrink-0" />
                        <span>
                          {banner.startsAt ? format(new Date(banner.startsAt), 'dd MMM HH:mm') : 'Now'} →{' '}
                          {banner.endsAt ? format(new Date(banner.endsAt), 'dd MMM HH:mm') : 'No expiry'}
                        </span>
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                    <span className="text-[11px] font-mono text-[var(--text-muted)]">
                      Order #{banner.displayOrder}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        className="h-8 w-8 rounded-xl cursor-pointer"
                        aria-label={`Preview ${banner.title}`}
                        onClick={() => {
                          setPreviewBanner(banner);
                          setPreviewDevice('android');
                        }}
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </Button>
                      {capabilities.canManageBanners && (
                        <>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 rounded-xl cursor-pointer"
                            aria-label={`Move ${banner.title} up`}
                            disabled={fullIndex <= 0 || reordering}
                            onClick={() => handleMoveOrder(fullIndex, -1)}
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="h-8 w-8 rounded-xl cursor-pointer"
                            aria-label={`Move ${banner.title} down`}
                            disabled={fullIndex >= banners.length - 1 || reordering}
                            onClick={() => handleMoveOrder(fullIndex, 1)}
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </Button>
                          {isDraftPending && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={publishingId === banner.id}
                              onClick={() => handlePublishSingle(banner)}
                              className="h-8 px-2.5 rounded-xl text-xs font-bold text-indigo-600 cursor-pointer"
                            >
                              Publish
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8 px-2.5 rounded-xl text-xs font-bold cursor-pointer"
                            onClick={() => {
                              setEditingBanner(banner);
                              setIsFormOpen(true);
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 rounded-xl text-rose-500 hover:text-rose-600 cursor-pointer"
                            aria-label={`Delete ${banner.title}`}
                            onClick={() => setDeleteTarget(banner)}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Tablet Compact Table */}
          <div className={cn(tabletTableClass, 'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden shadow-xs w-full min-w-0')} data-testid="shop-banners-tablet-table">
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[680px] table-fixed text-left border-collapse">
                <colgroup>
                  <col className="w-auto" />
                  <col className="w-[152px]" />
                  <col className="w-[112px]" />
                  <col className="w-[160px]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-3 px-3">BANNER PREVIEW &amp; COPY</th>
                    <th className="py-3 px-2">PLACEMENT</th>
                    <th className="py-3 px-2">STATE</th>
                    <th className="py-3 px-2.5 text-right whitespace-nowrap shrink-0 sticky right-0 z-10 bg-[var(--surface-secondary)] border-l border-[var(--border-subtle)]">ACTIONS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                  {filteredBanners.map((banner) => {
                    const sched = getBannerScheduleBadge(banner);
                    const isDraftPending = Boolean(banner.hasUnpublishedChanges || banner.publishState === 'DRAFT');
                    return (
                      <tr key={banner.id} className="group hover:bg-[var(--surface-hover)] transition-colors">
                        <td className="py-3 px-3 min-w-0">
                          <div className="flex items-center gap-3 min-w-0">
                            <BannerThumbnail
                              src={banner.desktopImageUrl}
                              alt={banner.title}
                              className="w-20 h-11 rounded-lg object-cover border border-[var(--border-default)] shrink-0 bg-zinc-900"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="font-bold text-[var(--text-primary)] truncate">{banner.title}</p>
                              <p className="text-[11px] text-[var(--text-muted)] truncate">
                                {banner.subtitle || banner.ctaText || 'No subtitle'}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-2 min-w-0">
                          <span className="font-semibold text-[var(--text-secondary)] block truncate">
                            {SHOP_BANNER_PLACEMENT_LABELS[banner.placement]}
                          </span>
                          {banner.categoryName && (
                            <span className="text-[11px] text-[var(--text-muted)] block truncate">
                              {banner.categoryName}
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-2">
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant="outline" className={cn('text-[10px] font-bold rounded-md px-2 py-0.5 whitespace-nowrap', sched.tone)}>
                              {sched.label}
                            </Badge>
                            {isDraftPending && (
                              <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/40 text-[9px] px-1.5 py-0 whitespace-nowrap">
                                Draft Pending
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-2.5 text-right whitespace-nowrap shrink-0 sticky right-0 z-10 bg-[var(--surface-primary)] group-hover:bg-[var(--surface-hover)] border-l border-[var(--border-subtle)] transition-colors">
                          <div className="inline-flex items-center justify-end gap-0.5">
                            <Tooltip content="Preview Banner" side="top">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Preview ${banner.title}`}
                                className="h-8 w-8 shrink-0 rounded-lg cursor-pointer"
                                onClick={() => {
                                  setPreviewBanner(banner);
                                  setPreviewDevice('tablet');
                                }}
                              >
                                <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                              </Button>
                            </Tooltip>
                            {capabilities.canManageBanners && (
                              <>
                                {isDraftPending && (
                                  <Tooltip content="Publish Live" side="top">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      aria-label={`Publish ${banner.title}`}
                                      className="h-8 w-8 shrink-0 rounded-lg text-indigo-600 cursor-pointer"
                                      onClick={() => handlePublishSingle(banner)}
                                    >
                                      <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
                                    </Button>
                                  </Tooltip>
                                )}
                                <Tooltip content="Edit Banner" side="top">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Edit ${banner.title}`}
                                    className="h-8 w-8 shrink-0 rounded-lg cursor-pointer"
                                    onClick={() => {
                                      setEditingBanner(banner);
                                      setIsFormOpen(true);
                                    }}
                                  >
                                    <Edit className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  </Button>
                                </Tooltip>
                                <Tooltip content="Delete Banner" side="top">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Delete ${banner.title}`}
                                    className="h-8 w-8 shrink-0 rounded-lg text-rose-500 hover:text-rose-600 cursor-pointer"
                                    onClick={() => setDeleteTarget(banner)}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  </Button>
                                </Tooltip>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Desktop Table */}
          <div className={cn(desktopTableClass, 'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden shadow-xs w-full min-w-0')} data-testid="shop-banners-desktop-table">
            <div className="w-full overflow-x-auto">
              <table className="w-full min-w-[940px] table-fixed text-left border-collapse">
                <colgroup>
                  <col className="w-[138px]" />
                  <col className="w-auto" />
                  <col className="w-[144px]" />
                  <col className="w-[128px]" />
                  <col className="w-[76px]" />
                  <col className="w-[96px]" />
                  <col className="w-[196px]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-3 px-2.5">PREVIEW</th>
                    <th className="py-3 px-2.5">TITLE &amp; CTA</th>
                    <th className="py-3 px-2.5">PLACEMENT</th>
                    <th className="py-3 px-2.5">SCHEDULE</th>
                    <th className="py-3 px-2 text-center">ORDER</th>
                    <th className="py-3 px-2">STATE</th>
                    <th className="py-3 px-2.5 text-right whitespace-nowrap shrink-0 sticky right-0 z-10 bg-[var(--surface-secondary)] border-l border-[var(--border-subtle)]">ACTIONS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                  {filteredBanners.map((banner) => {
                    const sched = getBannerScheduleBadge(banner);
                    const fullIndex = banners.findIndex((b) => b.id === banner.id);
                    const isDraftPending = Boolean(banner.hasUnpublishedChanges || banner.publishState === 'DRAFT');
                    return (
                      <tr
                        key={banner.id}
                        draggable={capabilities.canManageBanners && !reordering}
                        onDragStart={() => setDraggedBannerId(banner.id)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => handleDropReorder(banner.id)}
                        className={cn(
                          'group hover:bg-[var(--surface-hover)] transition-colors',
                          draggedBannerId === banner.id && 'opacity-50'
                        )}
                      >
                        <td className="py-3 px-2.5">
                          <div className="flex items-center gap-1">
                            <BannerThumbnail
                              src={banner.desktopImageUrl}
                              alt={banner.title}
                              className="w-20 h-11 rounded-lg object-cover border border-[var(--border-default)] bg-zinc-900 shrink-0"
                            />
                            <div className="flex flex-col gap-1 shrink-0">
                              {banner.tabletImageUrl && (
                                <span
                                  title="Dedicated tablet image configured"
                                  className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 shrink-0"
                                >
                                  <Tablet className="w-3 h-3" strokeWidth={1.75} />
                                </span>
                              )}
                              {banner.mobileImageUrl && (
                                <span
                                  title="Dedicated mobile image configured"
                                  className="inline-flex items-center justify-center w-5 h-5 rounded-md bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400 border border-cyan-200 dark:border-cyan-800 shrink-0"
                                >
                                  <Smartphone className="w-3 h-3" strokeWidth={1.75} />
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-2.5 min-w-0">
                          <p className="font-bold text-[var(--text-primary)] truncate">{banner.title}</p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                            {banner.subtitle || 'No subtitle'}
                            {banner.ctaUrl ? ` · CTA: ${banner.ctaUrl}` : ''}
                          </p>
                        </td>
                        <td className="py-3 px-2.5 min-w-0">
                          <span className="font-semibold text-[var(--text-secondary)] block truncate">
                            {SHOP_BANNER_PLACEMENT_LABELS[banner.placement]}
                          </span>
                          <span className="text-[11px] text-[var(--text-muted)] block truncate mt-0.5">
                            Target: {banner.targetDevice || 'all'}
                            {banner.categoryName ? ` · ${banner.categoryName}` : ''}
                          </span>
                        </td>
                        <td className="py-3 px-2.5 min-w-0 text-[11px] text-[var(--text-muted)]">
                          {banner.startsAt || banner.endsAt ? (
                            <div className="space-y-0.5 min-w-0">
                              <p className="truncate">From: {banner.startsAt ? format(new Date(banner.startsAt), 'dd MMM yy HH:mm') : 'Now'}</p>
                              <p className="truncate">Until: {banner.endsAt ? format(new Date(banner.endsAt), 'dd MMM yy HH:mm') : 'Always'}</p>
                            </div>
                          ) : (
                            <span className="block truncate">Always active when enabled</span>
                          )}
                        </td>
                        <td className="py-3 px-1.5 text-center">
                          <div className="inline-flex items-center gap-0.5">
                            {capabilities.canManageBanners && (
                              <button
                                type="button"
                                aria-label={`Move ${banner.title} up`}
                                disabled={fullIndex <= 0 || reordering}
                                onClick={() => handleMoveOrder(fullIndex, -1)}
                                className="p-1 rounded hover:bg-[var(--surface-secondary)] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3 h-3" strokeWidth={1.75} />
                              </button>
                            )}
                            <span className="font-mono font-bold text-[var(--text-primary)] tabular-nums px-0.5">
                              {banner.displayOrder}
                            </span>
                            {capabilities.canManageBanners && (
                              <button
                                type="button"
                                aria-label={`Move ${banner.title} down`}
                                disabled={fullIndex >= banners.length - 1 || reordering}
                                onClick={() => handleMoveOrder(fullIndex, 1)}
                                className="p-1 rounded hover:bg-[var(--surface-secondary)] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3 h-3" strokeWidth={1.75} />
                              </button>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-2">
                          <div className="flex flex-col items-start gap-1">
                            <Badge variant="outline" className={cn('text-[10px] font-bold rounded-md px-2 py-0.5 whitespace-nowrap', sched.tone)}>
                              {sched.label}
                            </Badge>
                            {isDraftPending && (
                              <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/40 text-[9px] px-1.5 py-0 whitespace-nowrap">
                                Draft Pending
                              </Badge>
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-2.5 text-right whitespace-nowrap shrink-0 sticky right-0 z-10 bg-[var(--surface-primary)] group-hover:bg-[var(--surface-hover)] border-l border-[var(--border-subtle)] transition-colors">
                          <div className="inline-flex items-center justify-end gap-0.5">
                            <Tooltip content="Preview Banner" side="top">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                aria-label={`Preview ${banner.title}`}
                                className="h-8 w-8 shrink-0 rounded-lg cursor-pointer"
                                onClick={() => {
                                  setPreviewBanner(banner);
                                  setPreviewDevice('desktop');
                                }}
                              >
                                <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                              </Button>
                            </Tooltip>
                            {capabilities.canManageBanners && (
                              <>
                                {isDraftPending && (
                                  <Tooltip content="Publish Live" side="top">
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      size="icon"
                                      aria-label={`Publish ${banner.title}`}
                                      disabled={publishingId === banner.id}
                                      className="h-8 w-8 shrink-0 rounded-lg text-indigo-600 cursor-pointer"
                                      onClick={() => handlePublishSingle(banner)}
                                    >
                                      {publishingId === banner.id ? (
                                        <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                                      ) : (
                                        <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
                                      )}
                                    </Button>
                                  </Tooltip>
                                )}
                                <Tooltip content={banner.status === 'ACTIVE' ? 'Deactivate Banner' : 'Activate Banner'} side="top">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={banner.status === 'ACTIVE' ? `Deactivate ${banner.title}` : `Activate ${banner.title}`}
                                    className={cn(
                                      'h-8 w-8 shrink-0 rounded-lg cursor-pointer',
                                      banner.status === 'ACTIVE' ? 'text-emerald-600' : 'text-[var(--text-muted)]'
                                    )}
                                    onClick={() => handleToggleStatus(banner)}
                                  >
                                    <Power className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  </Button>
                                </Tooltip>
                                <Tooltip content="Edit Banner" side="top">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Edit ${banner.title}`}
                                    className="h-8 w-8 shrink-0 rounded-lg cursor-pointer"
                                    onClick={() => {
                                      setEditingBanner(banner);
                                      setIsFormOpen(true);
                                    }}
                                  >
                                    <Edit className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  </Button>
                                </Tooltip>
                                <Tooltip content="Delete Banner" side="top">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="icon"
                                    aria-label={`Delete ${banner.title}`}
                                    className="h-8 w-8 shrink-0 rounded-lg text-rose-500 hover:text-rose-600 cursor-pointer"
                                    onClick={() => setDeleteTarget(banner)}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  </Button>
                                </Tooltip>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* Create / Edit Banner Dialog */}
      <ShopBannerFormDialog
        open={isFormOpen}
        onOpenChange={setIsFormOpen}
        banner={editingBanner}
        defaultPlacement={defaultFormPlacement}
        categories={categories}
        onSaved={() => fetchBanners(true)}
      />

      {/* Full Visual Multi-Device + Light/Dark Preview Dialog */}
      <Dialog open={Boolean(previewBanner)} onOpenChange={(o) => !o && setPreviewBanner(null)}>
        <DialogContent className="w-[calc(100vw-24px)] max-w-4xl rounded-3xl border border-[var(--border-default)] bg-[var(--modal-surface)] p-0 overflow-hidden">
          {previewBanner && (
            <>
              <DialogHeader className="px-5 py-4 border-b border-[var(--border-default)] bg-[var(--surface-secondary)]">
                <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
                  <div>
                    <DialogTitle className="text-base font-extrabold text-[var(--text-primary)]">
                      Banner Preview · {previewBanner.title}
                    </DialogTitle>
                    <DialogDescription className="text-xs text-[var(--text-muted)]">
                      Placement: {SHOP_BANNER_PLACEMENT_LABELS[previewBanner.placement]}
                    </DialogDescription>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setPreviewTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--surface-primary)] border border-[var(--border-default)] text-xs font-bold cursor-pointer"
                    >
                      {previewTheme === 'dark' ? (
                        <>
                          <Moon className="w-3.5 h-3.5 text-cyan-400" />
                          <span>Dark</span>
                        </>
                      ) : (
                        <>
                          <Sun className="w-3.5 h-3.5 text-amber-500" />
                          <span>Light</span>
                        </>
                      )}
                    </button>
                    <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-primary)] border border-[var(--border-default)]">
                      {[
                        { id: 'desktop' as const, label: 'Windows', icon: Monitor },
                        { id: 'tablet' as const, label: 'Tablet', icon: Tablet },
                        { id: 'android' as const, label: 'Android', icon: Smartphone },
                        { id: 'iphone' as const, label: 'iPhone', icon: Smartphone },
                      ].map((item) => {
                        const Icon = item.icon;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setPreviewDevice(item.id)}
                            className={cn(
                              'px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer',
                              previewDevice === item.id
                                ? 'bg-[var(--accent-primary)] text-white'
                                : 'text-[var(--text-secondary)]'
                            )}
                          >
                            <Icon className="w-3.5 h-3.5" />
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </DialogHeader>
              <div
                className={cn(
                  'p-5 transition-colors',
                  previewTheme === 'dark' ? 'bg-slate-950 text-white' : 'bg-zinc-100 text-zinc-900'
                )}
              >
                <ShopBannerLivePreviewCard
                  banner={previewBanner}
                  preset={previewDevice}
                  theme={previewTheme}
                />
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      <DestructiveConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(o) => !o && setDeleteTarget(null)}
        title="Delete Banner?"
        description={`This will permanently remove "${deleteTarget?.title || 'this banner'}" from the storefront and Banner Management.`}
        confirmButtonText="Delete Banner"
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
