import React, { useState, useEffect, useRef } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { api } from '@/services/api';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { uploadOptimizedShopImage } from '@/lib/shopImageOptimizer';
import {
  SHOP_BANNER_PLACEMENT_LABELS,
  sanitizeShopCtaUrl,
  type ShopBannerPlacement,
  type ShopBannerRecord,
  type ShopBannerStatus,
  type ShopCategoryRecord,
  type ShopMediaRecord,
} from '@/types/shop';
import {
  Loader2,
  Upload,
  Images,
  Monitor,
  Tablet,
  Smartphone,
  ArrowRight,
  Calendar,
  AlertCircle,
  Check,
  Image as ImageIcon,
} from 'lucide-react';

interface ShopBannerFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  banner: ShopBannerRecord | null;
  defaultPlacement?: ShopBannerPlacement;
  categories: ShopCategoryRecord[];
  onSaved: (saved: ShopBannerRecord) => void;
}

const DEFAULT_SLOT_PRESETS: Partial<
  Record<
    ShopBannerPlacement,
    {
      title: string;
      subtitle: string;
      desktopImageUrl: string;
      mobileImageUrl: string;
      ctaText: string;
      ctaUrl: string;
    }
  >
> = {
  SHOP_HERO: {
    title: 'Precision Mobile & Tablet Hardware Lab',
    subtitle: 'MTS LAB · NEW ROAD, KATHMANDU',
    desktopImageUrl: '/assets/images/shop-hero-showcase.jpg',
    mobileImageUrl: '/assets/images/shop-hero-showcase.jpg',
    ctaText: 'Browse Repair Services',
    ctaUrl: '/services',
  },
  SHOP_STATIC_1: {
    title: 'iPhone Repair & True Tone Lab',
    subtitle: 'IPHONE SERIES',
    desktopImageUrl: '/assets/images/display-replacement.jpg',
    mobileImageUrl: '/assets/images/display-replacement.jpg',
    ctaText: 'Explore iPhones',
    ctaUrl: '/shop?brand=Apple',
  },
  SHOP_STATIC_2: {
    title: 'Android OLED & Battery Restoration',
    subtitle: 'ANDROID DEVICES',
    desktopImageUrl: '/assets/images/front-glass-change.jpg',
    mobileImageUrl: '/assets/images/front-glass-change.jpg',
    ctaText: 'Explore Android',
    ctaUrl: '/shop?device=android',
  },
  SHOP_STATIC_3: {
    title: 'Advanced Micro-Soldering Lab',
    subtitle: 'IC & MOTHERBOARD',
    desktopImageUrl: '/assets/images/motherboard-repair.jpg',
    mobileImageUrl: '/assets/images/motherboard-repair.jpg',
    ctaText: 'Track Repair',
    ctaUrl: '/track',
  },
};

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ShopBannerFormDialog({
  open,
  onOpenChange,
  banner,
  defaultPlacement,
  categories,
  onSaved,
}: ShopBannerFormDialogProps) {
  const isEditing = Boolean(banner?.id);

  const [submitting, setSubmitting] = useState(false);
  const [uploadingTarget, setUploadingTarget] = useState<'desktop' | 'tablet' | 'mobile' | null>(null);
  const [libraryTarget, setLibraryTarget] = useState<'desktop' | 'tablet' | 'mobile' | null>(null);
  const [libraryAssets, setLibraryAssets] = useState<ShopMediaRecord[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');

  const desktopFileRef = useRef<HTMLInputElement | null>(null);
  const tabletFileRef = useRef<HTMLInputElement | null>(null);
  const mobileFileRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [promotionalDescription, setPromotionalDescription] = useState('');
  const [placement, setPlacement] = useState<ShopBannerPlacement>('SHOP_HERO');
  const [categoryId, setCategoryId] = useState<string>('');
  const [displayOrder, setDisplayOrder] = useState<string>('1');
  const [status, setStatus] = useState<ShopBannerStatus>('ACTIVE');
  const [ctaText, setCtaText] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [secondaryCtaText, setSecondaryCtaText] = useState('');
  const [secondaryCtaUrl, setSecondaryCtaUrl] = useState('');
  const [desktopImageUrl, setDesktopImageUrl] = useState('');
  const [tabletImageUrl, setTabletImageUrl] = useState('');
  const [mobileImageUrl, setMobileImageUrl] = useState('');
  const [startsAtLocal, setStartsAtLocal] = useState('');
  const [endsAtLocal, setEndsAtLocal] = useState('');

  useEffect(() => {
    if (!open) return;
    setLibraryTarget(null);
    setPreviewViewport('desktop');

    if (banner) {
      setTitle(banner.title || '');
      setSubtitle(banner.subtitle || '');
      setPromotionalDescription(banner.promotionalDescription || '');
      setPlacement(banner.placement || 'SHOP_HERO');
      setCategoryId(banner.categoryId || '');
      setDisplayOrder(String(banner.displayOrder ?? 1));
      setStatus(banner.status || 'ACTIVE');
      setCtaText(banner.ctaText || '');
      setCtaUrl(banner.ctaUrl || '');
      setSecondaryCtaText(banner.secondaryCtaText || '');
      setSecondaryCtaUrl(banner.secondaryCtaUrl || '');
      setDesktopImageUrl(banner.desktopImageUrl || '');
      setTabletImageUrl(banner.tabletImageUrl || '');
      setMobileImageUrl(banner.mobileImageUrl || '');
      setStartsAtLocal(toDatetimeLocalValue(banner.startsAt));
      setEndsAtLocal(toDatetimeLocalValue(banner.endsAt));
    } else {
      const targetPlacement = defaultPlacement || 'SHOP_HERO';
      const preset = DEFAULT_SLOT_PRESETS[targetPlacement];
      setTitle(preset?.title || '');
      setSubtitle(preset?.subtitle || '');
      setPromotionalDescription('');
      setPlacement(targetPlacement);
      setCategoryId('');
      setDisplayOrder('1');
      setStatus('ACTIVE');
      setCtaText(preset?.ctaText || 'Explore Services');
      setCtaUrl(preset?.ctaUrl || '/shop');
      setSecondaryCtaText('');
      setSecondaryCtaUrl('');
      setDesktopImageUrl(preset?.desktopImageUrl || '/assets/images/shop-hero-showcase.jpg');
      setTabletImageUrl('');
      setMobileImageUrl(preset?.mobileImageUrl || '');
      setStartsAtLocal('');
      setEndsAtLocal('');
    }
  }, [open, banner, defaultPlacement]);

  const handleUploadBannerImage = async (
    target: 'desktop' | 'tablet' | 'mobile',
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingTarget(target);
    try {
      const media = await uploadOptimizedShopImage(file, {
        entityType: 'BANNER',
        entityId: banner?.id || null,
        altText: title || `Shop banner ${target} image`,
      });
      if (target === 'desktop') {
        setDesktopImageUrl(media.url);
      } else if (target === 'tablet') {
        setTabletImageUrl(media.url);
      } else {
        setMobileImageUrl(media.url);
      }
      toast.success(`${target.charAt(0).toUpperCase() + target.slice(1)} banner image uploaded`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to upload banner image');
    } finally {
      setUploadingTarget(null);
    }
  };

  const openLibraryPicker = async (target: 'desktop' | 'tablet' | 'mobile') => {
    setLibraryTarget(target);
    setLoadingLibrary(true);
    try {
      const res = await api.get<{ media: ShopMediaRecord[] }>('/shop/media?limit=100');
      setLibraryAssets(res.media || []);
    } catch {
      toast.error('Unable to load Media Library assets');
    } finally {
      setLoadingLibrary(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      toast.error('Banner title is required.');
      return;
    }
    if (!desktopImageUrl.trim()) {
      toast.error('A desktop banner image is required.');
      return;
    }

    const trimmedCtaUrl = ctaUrl.trim();
    if (trimmedCtaUrl && !sanitizeShopCtaUrl(trimmedCtaUrl)) {
      toast.error('Primary CTA destination must be an internal path (starting with /) or a valid http/https URL.');
      return;
    }

    const trimmedSecondaryUrl = secondaryCtaUrl.trim();
    if (trimmedSecondaryUrl && !sanitizeShopCtaUrl(trimmedSecondaryUrl)) {
      toast.error('Secondary CTA destination must be an internal path (starting with /) or a valid http/https URL.');
      return;
    }

    if (startsAtLocal && endsAtLocal) {
      const startMs = new Date(startsAtLocal).getTime();
      const endMs = new Date(endsAtLocal).getTime();
      if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs < startMs) {
        toast.error('Schedule end date/time cannot be earlier than start date/time.');
        return;
      }
    }

    const selectedCategory = categories.find((c) => c.id === categoryId);

    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        promotionalDescription: promotionalDescription.trim() || null,
        desktopImageUrl: desktopImageUrl.trim(),
        tabletImageUrl: tabletImageUrl.trim() || null,
        mobileImageUrl: mobileImageUrl.trim() || null,
        ctaText: ctaText.trim() || null,
        ctaUrl: trimmedCtaUrl ? sanitizeShopCtaUrl(trimmedCtaUrl) : null,
        secondaryCtaText: secondaryCtaText.trim() || null,
        secondaryCtaUrl: trimmedSecondaryUrl ? sanitizeShopCtaUrl(trimmedSecondaryUrl) : null,
        placement,
        categoryId: categoryId || null,
        categoryName: selectedCategory?.name || null,
        displayOrder: Number(displayOrder) || 1,
        status,
        startsAt: startsAtLocal ? new Date(startsAtLocal).toISOString() : null,
        endsAt: endsAtLocal ? new Date(endsAtLocal).toISOString() : null,
      };

      const res = isEditing && banner
        ? await api.put<{ banner?: ShopBannerRecord } & ShopBannerRecord>(`/shop/banners/${banner.id}`, payload)
        : await api.post<{ banner?: ShopBannerRecord } & ShopBannerRecord>('/shop/banners', payload);

      const saved = (res.banner || res) as ShopBannerRecord;
      toast.success(isEditing ? 'Banner updated' : 'Banner created');
      onSaved(saved);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save banner');
    } finally {
      setSubmitting(false);
    }
  };

  const previewImg =
    previewViewport === 'mobile'
      ? mobileImageUrl || tabletImageUrl || desktopImageUrl
      : previewViewport === 'tablet'
      ? tabletImageUrl || desktopImageUrl
      : desktopImageUrl;

  const isStaticSlot =
    placement === 'SHOP_STATIC_1' ||
    placement === 'SHOP_STATIC_2' ||
    placement === 'SHOP_STATIC_3';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-24px)] max-w-4xl max-h-[92dvh] flex flex-col p-0 overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[var(--modal-surface)]">
        <DialogHeader className="px-5 py-4 border-b border-[var(--border-default)] bg-[var(--surface-secondary)] shrink-0">
          <DialogTitle className="text-base sm:text-lg font-extrabold text-[var(--text-primary)]">
            {isEditing ? `Edit Banner · ${banner?.title}` : 'Create Storefront Banner'}
          </DialogTitle>
          <DialogDescription className="text-xs text-[var(--text-muted)]">
            Configure desktop, tablet, and mobile banner visuals, 4-banner placement slot, schedule, and destination buttons.
          </DialogDescription>
        </DialogHeader>

        <input
          ref={desktopFileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={(e) => handleUploadBannerImage('desktop', e)}
        />
        <input
          ref={tabletFileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={(e) => handleUploadBannerImage('tablet', e)}
        />
        <input
          ref={mobileFileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          className="hidden"
          onChange={(e) => handleUploadBannerImage('mobile', e)}
        />

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Interactive Live Preview Box */}
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-white p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-bold text-cyan-400">
                <ImageIcon className="w-3.5 h-3.5" />
                <span>Live Banner Preview</span>
                <span className="text-slate-400 font-medium">· {SHOP_BANNER_PLACEMENT_LABELS[placement]}</span>
              </div>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-900 border border-slate-800">
                <button
                  type="button"
                  onClick={() => setPreviewViewport('desktop')}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer',
                    previewViewport === 'desktop'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  )}
                >
                  <Monitor className="w-3.5 h-3.5" />
                  Desktop
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('tablet')}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer',
                    previewViewport === 'tablet'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  )}
                >
                  <Tablet className="w-3.5 h-3.5" />
                  Tablet
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewViewport('mobile')}
                  className={cn(
                    'flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer',
                    previewViewport === 'mobile'
                      ? 'bg-cyan-500 text-slate-950'
                      : 'text-slate-300 hover:text-white'
                  )}
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  Mobile
                </button>
              </div>
            </div>

            <div
              className={cn(
                'relative mx-auto overflow-hidden rounded-xl border border-slate-800 bg-slate-900',
                previewViewport === 'mobile'
                  ? isStaticSlot
                    ? 'max-w-[240px] aspect-[4/3]'
                    : 'max-w-[260px] aspect-[4/5]'
                  : previewViewport === 'tablet'
                  ? isStaticSlot
                    ? 'max-w-[320px] aspect-[4/3]'
                    : 'max-w-[540px] aspect-[16/9]'
                  : isStaticSlot
                  ? 'max-w-[220px] aspect-[3/4]'
                  : 'w-full aspect-[21/9]'
              )}
            >
              {previewImg ? (
                <img
                  src={previewImg}
                  alt={title || 'Banner preview'}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover opacity-85"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-500 text-xs">
                  Upload or pick a banner image to preview
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/55 to-transparent p-4 sm:p-5 flex flex-col justify-end">
                <div className="max-w-md space-y-1.5">
                  {subtitle && (
                    <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-400">
                      {subtitle}
                    </p>
                  )}
                  <h4 className="text-sm sm:text-lg font-black text-white leading-tight line-clamp-2">
                    {title || 'Your Banner Headline Here'}
                  </h4>
                  {promotionalDescription && !isStaticSlot && (
                    <p className="text-[11px] sm:text-xs text-slate-300 line-clamp-2">
                      {promotionalDescription}
                    </p>
                  )}
                  {(ctaText || secondaryCtaText) && (
                    <div className="pt-1 flex flex-wrap gap-2">
                      {ctaText && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-400 text-slate-950 text-[10px] font-extrabold">
                          {ctaText}
                          <ArrowRight className="w-3 h-3" />
                        </span>
                      )}
                      {secondaryCtaText && !isStaticSlot && (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/15 border border-white/25 text-white text-[10px] font-bold">
                          {secondaryCtaText}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Copy & Placement Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="banner-title" className="text-xs font-bold">
                Banner Title <span className="text-rose-500">*</span>
              </Label>
              <Input
                id="banner-title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Precision iPhone Display & Battery Lab"
                className="h-10 rounded-xl"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="banner-subtitle" className="text-xs font-bold">
                Subtitle / Eyebrow Label
              </Label>
              <Input
                id="banner-subtitle"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
                placeholder="e.g. MTS LAB · NEW ROAD"
                className="h-10 rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="banner-placement" className="text-xs font-bold">
                Placement Slot
              </Label>
              <select
                id="banner-placement"
                value={placement}
                onChange={(e) => setPlacement(e.target.value as ShopBannerPlacement)}
                className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium text-[var(--text-primary)]"
              >
                {(Object.keys(SHOP_BANNER_PLACEMENT_LABELS) as ShopBannerPlacement[]).map((key) => (
                  <option key={key} value={key}>
                    {SHOP_BANNER_PLACEMENT_LABELS[key]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="banner-desc" className="text-xs font-bold">
                Description
              </Label>
              <Textarea
                id="banner-desc"
                value={promotionalDescription}
                onChange={(e) => setPromotionalDescription(e.target.value)}
                placeholder="Short technical highlight about repair standards, device coverage, or laboratory capability."
                rows={2}
                className="rounded-xl text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="banner-category" className="text-xs font-bold">
                Linked Category {placement === 'CATEGORY_PROMO' ? '(Recommended)' : '(Optional)'}
              </Label>
              <select
                id="banner-category"
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium text-[var(--text-primary)]"
              >
                <option value="">All Categories / General</option>
                {categories
                  .filter((c) => !c.isArchived)
                  .map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="banner-order" className="text-xs font-bold">
                  Display Order
                </Label>
                <Input
                  id="banner-order"
                  type="number"
                  min={0}
                  value={displayOrder}
                  onChange={(e) => setDisplayOrder(e.target.value)}
                  className="h-10 rounded-xl"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="banner-status" className="text-xs font-bold">
                  Status
                </Label>
                <select
                  id="banner-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ShopBannerStatus)}
                  className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium text-[var(--text-primary)]"
                >
                  <option value="ACTIVE">Active (Live when in schedule)</option>
                  <option value="INACTIVE">Inactive (Hidden)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Desktop, Tablet & Mobile Image Configuration */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label className="text-xs font-bold flex items-center gap-1.5">
                    <Monitor className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    Desktop Image <span className="text-rose-500">*</span>
                  </Label>
                  <p className="text-[11px] text-[var(--text-muted)]">Wide 16:9 / portrait for static slots</p>
                </div>
                <Badge variant="outline" className="text-[10px] font-bold">Desktop</Badge>
              </div>
              <Input
                value={desktopImageUrl}
                onChange={(e) => setDesktopImageUrl(e.target.value)}
                placeholder="/assets/images/shop-hero-showcase.jpg"
                className="h-9 rounded-xl text-xs bg-[var(--surface-primary)]"
                required
              />
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingTarget === 'desktop'}
                  onClick={() => desktopFileRef.current?.click()}
                  className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                >
                  {uploadingTarget === 'desktop' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  Upload
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => openLibraryPicker('desktop')}
                  className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                >
                  <Images className="w-3.5 h-3.5" />
                  Library
                </Button>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label className="text-xs font-bold flex items-center gap-1.5">
                    <Tablet className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    Tablet Image
                  </Label>
                  <p className="text-[11px] text-[var(--text-muted)]">Optional tablet crop (fallback: Desktop)</p>
                </div>
                <Badge variant="outline" className="text-[10px] font-bold">Tablet</Badge>
              </div>
              <Input
                value={tabletImageUrl}
                onChange={(e) => setTabletImageUrl(e.target.value)}
                placeholder="Optional tablet image URL"
                className="h-9 rounded-xl text-xs bg-[var(--surface-primary)]"
              />
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingTarget === 'tablet'}
                  onClick={() => tabletFileRef.current?.click()}
                  className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                >
                  {uploadingTarget === 'tablet' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  Upload
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => openLibraryPicker('tablet')}
                  className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                >
                  <Images className="w-3.5 h-3.5" />
                  Library
                </Button>
              </div>
            </div>

            <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <Label className="text-xs font-bold flex items-center gap-1.5">
                    <Smartphone className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                    Mobile Image
                  </Label>
                  <p className="text-[11px] text-[var(--text-muted)]">Vertical 4:5 crop for phones (fallback: Desktop)</p>
                </div>
                <Badge variant="outline" className="text-[10px] font-bold">Mobile</Badge>
              </div>
              <Input
                value={mobileImageUrl}
                onChange={(e) => setMobileImageUrl(e.target.value)}
                placeholder="Optional mobile image URL"
                className="h-9 rounded-xl text-xs bg-[var(--surface-primary)]"
              />
              <div className="flex flex-wrap gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={uploadingTarget === 'mobile'}
                  onClick={() => mobileFileRef.current?.click()}
                  className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                >
                  {uploadingTarget === 'mobile' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                  Upload
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => openLibraryPicker('mobile')}
                  className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                >
                  <Images className="w-3.5 h-3.5" />
                  Library
                </Button>
              </div>
            </div>
          </div>

          {/* Media Library Picker Drawer */}
          {libraryTarget && (
            <div className="rounded-2xl border border-cyan-500/40 bg-[var(--surface-secondary)] p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Select {libraryTarget.charAt(0).toUpperCase() + libraryTarget.slice(1)} Image from Media Library
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setLibraryTarget(null)}
                  className="h-7 px-2 text-xs font-bold cursor-pointer"
                >
                  Close
                </Button>
              </div>
              {loadingLibrary ? (
                <div className="py-6 flex items-center justify-center text-xs text-[var(--text-muted)] gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Loading media assets...
                </div>
              ) : libraryAssets.length === 0 ? (
                <p className="text-xs text-[var(--text-muted)] py-4 text-center">
                  No uploaded Shop media assets found yet. Upload an image directly above.
                </p>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-48 overflow-y-auto pr-1">
                  {libraryAssets.map((asset) => {
                    const currentVal =
                      libraryTarget === 'desktop'
                        ? desktopImageUrl
                        : libraryTarget === 'tablet'
                        ? tabletImageUrl
                        : mobileImageUrl;
                    const selected = currentVal === asset.url;
                    return (
                      <button
                        key={asset.id}
                        type="button"
                        onClick={() => {
                          if (libraryTarget === 'desktop') setDesktopImageUrl(asset.url);
                          else if (libraryTarget === 'tablet') setTabletImageUrl(asset.url);
                          else setMobileImageUrl(asset.url);
                          setLibraryTarget(null);
                        }}
                        className={cn(
                          'relative rounded-xl overflow-hidden border text-left transition-all cursor-pointer group',
                          selected
                            ? 'border-cyan-500 ring-2 ring-cyan-500/40'
                            : 'border-[var(--border-default)] hover:border-cyan-400'
                        )}
                      >
                        <div className="aspect-video bg-slate-900">
                          <img
                            src={asset.url}
                            alt={asset.altText || asset.fileName || 'Shop asset'}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="px-2 py-1 bg-[var(--surface-primary)] flex items-center justify-between gap-1">
                          <span className="text-[10px] font-semibold truncate text-[var(--text-secondary)]">
                            {asset.fileName || asset.entityType}
                          </span>
                          {selected && <Check className="w-3 h-3 text-cyan-500 shrink-0" />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Primary CTA, Secondary CTA & Schedule Window */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="banner-cta-text" className="text-xs font-bold">
                Primary Button Text (Optional)
              </Label>
              <Input
                id="banner-cta-text"
                value={ctaText}
                onChange={(e) => setCtaText(e.target.value)}
                placeholder="e.g. Browse Repair Services"
                className="h-10 rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="banner-cta-url" className="text-xs font-bold">
                Primary Destination Link
              </Label>
              <Input
                id="banner-cta-url"
                value={ctaUrl}
                onChange={(e) => setCtaUrl(e.target.value)}
                placeholder="/shop?brand=Apple or /services"
                className="h-10 rounded-xl"
              />
              {ctaUrl.trim() && !sanitizeShopCtaUrl(ctaUrl) && (
                <p className="text-[11px] text-rose-500 flex items-center gap-1">
                  <AlertCircle className="w-3 h-3 shrink-0" />
                  Must start with / or https://
                </p>
              )}
            </div>

            {!isStaticSlot && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="banner-secondary-cta-text" className="text-xs font-bold">
                    Secondary Button Text (Optional)
                  </Label>
                  <Input
                    id="banner-secondary-cta-text"
                    value={secondaryCtaText}
                    onChange={(e) => setSecondaryCtaText(e.target.value)}
                    placeholder="e.g. Track Repair"
                    className="h-10 rounded-xl"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="banner-secondary-cta-url" className="text-xs font-bold">
                    Secondary Destination Link
                  </Label>
                  <Input
                    id="banner-secondary-cta-url"
                    value={secondaryCtaUrl}
                    onChange={(e) => setSecondaryCtaUrl(e.target.value)}
                    placeholder="/track or /services"
                    className="h-10 rounded-xl"
                  />
                  {secondaryCtaUrl.trim() && !sanitizeShopCtaUrl(secondaryCtaUrl) && (
                    <p className="text-[11px] text-rose-500 flex items-center gap-1">
                      <AlertCircle className="w-3 h-3 shrink-0" />
                      Must start with / or https://
                    </p>
                  )}
                </div>
              </>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="banner-starts" className="text-xs font-bold flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                Schedule Start (Optional)
              </Label>
              <Input
                id="banner-starts"
                type="datetime-local"
                value={startsAtLocal}
                onChange={(e) => setStartsAtLocal(e.target.value)}
                className="h-10 rounded-xl text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="banner-ends" className="text-xs font-bold flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                Schedule End (Optional)
              </Label>
              <Input
                id="banner-ends"
                type="datetime-local"
                value={endsAtLocal}
                onChange={(e) => setEndsAtLocal(e.target.value)}
                className="h-10 rounded-xl text-xs"
              />
            </div>
          </div>

          <DialogFooter className="pt-3 border-t border-[var(--border-default)] gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="rounded-xl h-10 px-4 text-xs font-bold cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="accent"
              disabled={submitting}
              className="rounded-xl h-10 px-5 text-xs font-bold gap-1.5 cursor-pointer"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4" />}
              {isEditing ? 'Save Banner Changes' : 'Create Banner'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
