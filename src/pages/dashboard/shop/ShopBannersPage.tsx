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
import { ShopBannerFormDialog } from '@/components/shop/ShopBannerFormDialog';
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
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { format } from 'date-fns';
import {
  getShopCapabilitiesForRole,
  isShopBannerCurrentlyEligible,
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
  Eye,
  Monitor,
  Tablet,
  Smartphone,
  Power,
  Calendar,
  ExternalLink,
  SlidersHorizontal,
  Play,
  Pause,
  Save,
  Loader2,
  LayoutGrid,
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
  fallbackImg: string;
}> = [
  {
    placement: 'SHOP_STATIC_1',
    slotLabel: 'Static Slot 1',
    roleTitle: 'iPhone Repair',
    fallbackImg: '/assets/images/display-replacement.jpg',
  },
  {
    placement: 'SHOP_STATIC_2',
    slotLabel: 'Static Slot 2',
    roleTitle: 'Android Repair',
    fallbackImg: '/assets/images/front-glass-change.jpg',
  },
  {
    placement: 'SHOP_STATIC_3',
    slotLabel: 'Static Slot 3',
    roleTitle: 'Advanced Repair Laboratory',
    fallbackImg: '/assets/images/motherboard-repair.jpg',
  },
];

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
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [deleteTarget, setDeleteTarget] = useState<ShopBannerRecord | null>(null);
  const [reordering, setReordering] = useState(false);
  const optimisticStatusAction = useOptimisticAction<
    ShopBannerRecord[],
    { banner: ShopBannerRecord; nextStatus: 'ACTIVE' | 'INACTIVE' }
  >();

  const fetchBanners = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [bannersRes, catsRes, configRes] = await Promise.all([
        api.get<{ banners: ShopBannerRecord[] }>('/shop/banners'),
        api.get<{ categories: ShopCategoryRecord[] }>('/shop/categories').catch(() => ({ categories: [] })),
        api.get<ShopPublicConfigResponse>('/public/shop/config').catch(() => null),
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
        const hay = `${banner.title} ${banner.subtitle || ''} ${banner.promotionalDescription || ''} ${banner.categoryName || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [banners, searchTerm, placementFilter, statusFilter]);

  const liveCount = useMemo(
    () => banners.filter((b) => isShopBannerCurrentlyEligible(b)).length,
    [banners]
  );

  const mainHeroSlides = useMemo(
    () => banners.filter((b) => b.placement === 'SHOP_HERO'),
    [banners]
  );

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

  const handleMoveOrder = async (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= banners.length || reordering) return;

    const previousBanners = banners;
    const reordered = [...banners];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);

    setReordering(true);
    setBanners(reordered);
    try {
      await api.patch('/shop/banners/reorder', {
        orderedIds: reordered.map((b) => b.id),
      });
      toast.success('Banner display order updated');
      await fetchBanners(true);
    } catch (err: any) {
      setBanners(previousBanners);
      toast.error(err?.message || 'Failed to reorder banners');
    } finally {
      setReordering(false);
    }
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
    <div className="space-y-5 min-w-0">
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

      {/* Four-Banner Shop Hero Architecture & Main Slider Playback Controls */}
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
                Slot 0 rotates active Shop Main Hero Slides automatically. Slots 1–3 remain fixed static image cards beside the slider.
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
          <div className="lg:col-span-6 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5 flex flex-col justify-between gap-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <Badge variant="outline" className="text-[10px] font-bold mb-1">
                  Position 1 · Main Slider (~68% Desktop Width)
                </Badge>
                <p className="text-sm font-extrabold text-[var(--text-primary)]">
                  Shop Main Hero Slides ({mainHeroSlides.filter((b) => isShopBannerCurrentlyEligible(b)).length} active / {mainHeroSlides.length} slides)
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Auto-rotating showcase with desktop, tablet &amp; portrait mobile crops.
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
                    className="group relative w-32 shrink-0 rounded-lg overflow-hidden border border-[var(--border-default)] bg-slate-900 text-left cursor-pointer"
                  >
                    <img
                      src={slide.desktopImageUrl}
                      alt={slide.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-16 object-cover opacity-80 group-hover:scale-105 transition-transform"
                    />
                    <div className="p-1.5 bg-[var(--surface-primary)]">
                      <p className="text-[10px] font-bold text-[var(--text-primary)] truncate">{slide.title}</p>
                      <p className="text-[9px] text-[var(--text-muted)]">#{slide.displayOrder} · {slide.status}</p>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <p className="text-[11px] text-[var(--text-muted)] italic">
                No custom Shop Main Hero slides created yet; default MTS Lab showcase slides are shown until added.
              </p>
            )}
          </div>

          {/* 3 Static Slot Cards */}
          <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {STATIC_SLOT_META.map((meta) => {
              const slotBanner = banners.find((b) => b.placement === meta.placement) || null;
              const sched = slotBanner ? getBannerScheduleBadge(slotBanner) : null;
              return (
                <div
                  key={meta.placement}
                  className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-2.5 flex flex-col justify-between gap-2"
                >
                  <div className="space-y-1.5">
                    <div className="relative h-20 rounded-lg overflow-hidden bg-slate-900 border border-[var(--border-subtle)]">
                      <img
                        src={slotBanner?.desktopImageUrl || meta.fallbackImg}
                        alt={slotBanner?.title || meta.roleTitle}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover opacity-85"
                      />
                      <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-slate-950/80 text-[9px] font-bold text-white">
                        {meta.slotLabel}
                      </span>
                      {sched && (
                        <Badge
                          variant="outline"
                          className={cn(
                            'absolute bottom-1.5 right-1.5 text-[9px] font-bold px-1.5 py-0 bg-white/95 dark:bg-slate-950/90',
                            sched.tone
                          )}
                        >
                          {sched.label}
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs font-extrabold text-[var(--text-primary)] line-clamp-1">
                      {slotBanner ? slotBanner.title : meta.roleTitle}
                    </p>
                    <p className="text-[10px] text-[var(--text-muted)] line-clamp-1">
                      {slotBanner ? 'Static Banner (Fixed)' : 'Default static slot visual'}
                    </p>
                  </div>

                  {capabilities.canManageBanners && (
                    <div className="flex items-center gap-1 pt-1 border-t border-[var(--border-subtle)]">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          setEditingBanner(slotBanner);
                          setDefaultFormPlacement(meta.placement);
                          setIsFormOpen(true);
                        }}
                        className="flex-1 h-7 rounded-lg text-[11px] font-bold cursor-pointer"
                      >
                        {slotBanner ? 'Edit' : 'Configure'}
                      </Button>
                      {slotBanner && (
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          title={slotBanner.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                          onClick={() => handleToggleStatus(slotBanner)}
                          className={cn(
                            'h-7 w-7 rounded-lg cursor-pointer',
                            slotBanner.status === 'ACTIVE' ? 'text-emerald-600' : 'text-[var(--text-muted)]'
                          )}
                        >
                          <Power className="w-3.5 h-3.5" />
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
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
              return (
                <div
                  key={banner.id}
                  className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 space-y-3 shadow-xs"
                >
                  <div className="relative aspect-[16/7] rounded-xl overflow-hidden bg-slate-900 border border-[var(--border-subtle)]">
                    <img
                      src={banner.mobileImageUrl || banner.desktopImageUrl}
                      alt={banner.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <Badge variant="outline" className={cn('absolute top-2 right-2 text-[10px] font-bold rounded-md px-2 py-0.5 bg-white/95 dark:bg-slate-950/90', sched.tone)}>
                      {sched.label}
                    </Badge>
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
                          setPreviewDevice('mobile');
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
          <div className={cn(tabletTableClass, 'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden shadow-xs')} data-testid="shop-banners-tablet-table">
            <table className="w-full table-fixed text-left border-collapse">
              <colgroup>
                <col className="w-[46%]" />
                <col className="w-[22%]" />
                <col className="w-[14%]" />
                <col className="w-[18%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3 px-3">BANNER PREVIEW &amp; COPY</th>
                  <th className="py-3 px-2">PLACEMENT</th>
                  <th className="py-3 px-2">STATE</th>
                  <th className="py-3 px-3 text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {filteredBanners.map((banner) => {
                  const sched = getBannerScheduleBadge(banner);
                  return (
                    <tr key={banner.id} className="hover:bg-[var(--surface-hover)] transition-colors">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={banner.desktopImageUrl}
                            alt={banner.title}
                            referrerPolicy="no-referrer"
                            className="w-20 h-11 rounded-lg object-cover border border-[var(--border-default)] shrink-0 bg-slate-900"
                          />
                          <div className="min-w-0">
                            <p className="font-bold text-[var(--text-primary)] truncate">{banner.title}</p>
                            <p className="text-[11px] text-[var(--text-muted)] truncate">
                              {banner.subtitle || banner.ctaText || 'No subtitle'}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-2">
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
                        <Badge variant="outline" className={cn('text-[10px] font-bold rounded-md px-2 py-0.5', sched.tone)}>
                          {sched.label}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 rounded-lg cursor-pointer"
                            onClick={() => {
                              setPreviewBanner(banner);
                              setPreviewDevice('tablet');
                            }}
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                          {capabilities.canManageBanners && (
                            <>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 rounded-lg cursor-pointer"
                                onClick={() => {
                                  setEditingBanner(banner);
                                  setIsFormOpen(true);
                                }}
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 rounded-lg text-rose-500 cursor-pointer"
                                onClick={() => setDeleteTarget(banner)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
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

          {/* Desktop Table */}
          <div className={cn(desktopTableClass, 'rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden shadow-xs')} data-testid="shop-banners-desktop-table">
            <table className="w-full table-fixed text-left border-collapse">
              <colgroup>
                <col className="w-[18%]" />
                <col className="w-[22%]" />
                <col className="w-[18%]" />
                <col className="w-[14%]" />
                <col className="w-[8%]" />
                <col className="w-[8%]" />
                <col className="w-[12%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[10px] font-black uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3 px-3">PREVIEW</th>
                  <th className="py-3 px-3">TITLE &amp; CTA</th>
                  <th className="py-3 px-3">PLACEMENT</th>
                  <th className="py-3 px-3">SCHEDULE</th>
                  <th className="py-3 px-2 text-center">ORDER</th>
                  <th className="py-3 px-2">STATE</th>
                  <th className="py-3 px-3 text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {filteredBanners.map((banner) => {
                  const sched = getBannerScheduleBadge(banner);
                  const fullIndex = banners.findIndex((b) => b.id === banner.id);
                  return (
                    <tr key={banner.id} className="hover:bg-[var(--surface-hover)] transition-colors">
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-1.5">
                          <img
                            src={banner.desktopImageUrl}
                            alt={banner.title}
                            referrerPolicy="no-referrer"
                            className="w-24 h-12 rounded-lg object-cover border border-[var(--border-default)] bg-slate-900"
                          />
                          {banner.tabletImageUrl && (
                            <span
                              title="Dedicated tablet crop configured"
                              className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-indigo-50 dark:bg-indigo-950/50 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 shrink-0"
                            >
                              <Tablet className="w-3 h-3" />
                            </span>
                          )}
                          {banner.mobileImageUrl && (
                            <span
                              title="Dedicated mobile crop configured"
                              className="inline-flex items-center justify-center w-6 h-6 rounded-md bg-cyan-50 dark:bg-cyan-950/50 text-cyan-600 dark:text-cyan-400 border border-cyan-200 dark:border-cyan-800 shrink-0"
                            >
                              <Smartphone className="w-3 h-3" />
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-3 min-w-0">
                        <p className="font-bold text-[var(--text-primary)] truncate">{banner.title}</p>
                        <p className="text-[11px] text-[var(--text-muted)] truncate mt-0.5">
                          {banner.subtitle || 'No subtitle'}
                          {banner.ctaUrl ? ` · CTA: ${banner.ctaUrl}` : ''}
                        </p>
                      </td>
                      <td className="py-3 px-3 min-w-0">
                        <span className="font-semibold text-[var(--text-secondary)] block truncate">
                          {SHOP_BANNER_PLACEMENT_LABELS[banner.placement]}
                        </span>
                        {banner.categoryName && (
                          <span className="text-[11px] text-[var(--text-muted)] block truncate mt-0.5">
                            Category: {banner.categoryName}
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-[11px] text-[var(--text-muted)]">
                        {banner.startsAt || banner.endsAt ? (
                          <div className="space-y-0.5">
                            <p className="truncate">From: {banner.startsAt ? format(new Date(banner.startsAt), 'dd MMM yy HH:mm') : 'Now'}</p>
                            <p className="truncate">Until: {banner.endsAt ? format(new Date(banner.endsAt), 'dd MMM yy HH:mm') : 'Always'}</p>
                          </div>
                        ) : (
                          <span>Always active when enabled</span>
                        )}
                      </td>
                      <td className="py-3 px-2 text-center">
                        <div className="inline-flex items-center gap-0.5">
                          {capabilities.canManageBanners && (
                            <button
                              type="button"
                              aria-label={`Move ${banner.title} up`}
                              disabled={fullIndex <= 0 || reordering}
                              onClick={() => handleMoveOrder(fullIndex, -1)}
                              className="p-1 rounded hover:bg-[var(--surface-secondary)] disabled:opacity-30 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                          )}
                          <span className="font-mono font-bold text-[var(--text-primary)] tabular-nums px-1">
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
                              <ArrowDown className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-2">
                        <Badge variant="outline" className={cn('text-[10px] font-bold rounded-md px-2 py-0.5', sched.tone)}>
                          {sched.label}
                        </Badge>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            title="Preview Banner"
                            className="h-8 w-8 rounded-lg cursor-pointer"
                            onClick={() => {
                              setPreviewBanner(banner);
                              setPreviewDevice('desktop');
                            }}
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </Button>
                          {capabilities.canManageBanners && (
                            <>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                title={banner.status === 'ACTIVE' ? 'Deactivate banner' : 'Activate banner'}
                                className={cn(
                                  'h-8 w-8 rounded-lg cursor-pointer',
                                  banner.status === 'ACTIVE' ? 'text-emerald-600' : 'text-[var(--text-muted)]'
                                )}
                                onClick={() => handleToggleStatus(banner)}
                              >
                                <Power className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                title="Edit banner"
                                className="h-8 w-8 rounded-lg cursor-pointer"
                                onClick={() => {
                                  setEditingBanner(banner);
                                  setIsFormOpen(true);
                                }}
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                title="Delete banner"
                                className="h-8 w-8 rounded-lg text-rose-500 hover:text-rose-600 cursor-pointer"
                                onClick={() => setDeleteTarget(banner)}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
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

      {/* Full Visual Preview Dialog */}
      <Dialog open={Boolean(previewBanner)} onOpenChange={(o) => !o && setPreviewBanner(null)}>
        <DialogContent className="w-[calc(100vw-24px)] max-w-3xl rounded-3xl border border-[var(--border-default)] bg-[var(--modal-surface)] p-0 overflow-hidden">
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
                  <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-[var(--surface-primary)] border border-[var(--border-default)]">
                    <button
                      type="button"
                      onClick={() => setPreviewDevice('desktop')}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer',
                        previewDevice === 'desktop' ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-secondary)]'
                      )}
                    >
                      <Monitor className="w-3.5 h-3.5" />
                      Desktop
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewDevice('tablet')}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer',
                        previewDevice === 'tablet' ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-secondary)]'
                      )}
                    >
                      <Tablet className="w-3.5 h-3.5" />
                      Tablet
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewDevice('mobile')}
                      className={cn(
                        'px-2.5 py-1 rounded-lg text-xs font-bold flex items-center gap-1 cursor-pointer',
                        previewDevice === 'mobile' ? 'bg-[var(--accent-primary)] text-white' : 'text-[var(--text-secondary)]'
                      )}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                      Mobile
                    </button>
                  </div>
                </div>
              </DialogHeader>
              <div className="p-5 bg-slate-950 text-white">
                <div
                  className={cn(
                    'relative mx-auto rounded-2xl overflow-hidden border border-slate-800 bg-slate-900',
                    previewDevice === 'mobile'
                      ? 'max-w-[300px] aspect-[4/5]'
                      : previewDevice === 'tablet'
                      ? 'max-w-[560px] aspect-[16/9]'
                      : 'w-full aspect-[21/9]'
                  )}
                >
                  <img
                    src={
                      previewDevice === 'mobile'
                        ? previewBanner.mobileImageUrl || previewBanner.tabletImageUrl || previewBanner.desktopImageUrl
                        : previewDevice === 'tablet'
                        ? previewBanner.tabletImageUrl || previewBanner.desktopImageUrl
                        : previewBanner.desktopImageUrl
                    }
                    alt={previewBanner.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover opacity-85"
                  />
                  <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/60 to-transparent p-6 flex flex-col justify-center">
                    <div className="max-w-md space-y-2">
                      {previewBanner.subtitle && (
                        <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-cyan-400">
                          {previewBanner.subtitle}
                        </p>
                      )}
                      <h3 className="text-xl sm:text-2xl font-black text-white leading-tight">
                        {previewBanner.title}
                      </h3>
                      {previewBanner.promotionalDescription && (
                        <p className="text-xs text-slate-300 leading-relaxed">
                          {previewBanner.promotionalDescription}
                        </p>
                      )}
                      {(previewBanner.ctaText || previewBanner.secondaryCtaText) && (
                        <div className="pt-2 flex flex-wrap gap-2">
                          {previewBanner.ctaText && (
                            <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-cyan-400 text-slate-950 text-xs font-extrabold">
                              {previewBanner.ctaText}
                              <ExternalLink className="w-3.5 h-3.5" />
                            </span>
                          )}
                          {previewBanner.secondaryCtaText && (
                            <span className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/15 border border-white/25 text-white text-xs font-bold">
                              {previewBanner.secondaryCtaText}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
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
