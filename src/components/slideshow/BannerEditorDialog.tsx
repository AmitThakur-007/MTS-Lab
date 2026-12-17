import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { api } from '@/services/api';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { PromotionalBannerSlideshow } from '@/components/slideshow/PromotionalBannerSlideshow';
import { uploadBannerImageWithProgress } from '@/lib/bannerImageUpload';
import { SafeImage } from '@/components/common/SafeImage';
import {
  BannerAspectRatioPreset,
  BannerCategoryRecord,
  BannerContentPosition,
  BannerImageMeta,
  BannerLifecycleStatus,
  BannerObjectFit,
  BannerObjectPosition,
  BannerOverlayStrength,
  BannerTextAlignment,
  BannerViewportImageConfig,
  buildViewportDimensionAdvisories,
  computeBannerLifecycleStatus,
  DEFAULT_DESKTOP_IMAGE_CONFIG,
  DEFAULT_MOBILE_IMAGE_CONFIG,
  isoToKathmanduDateAndTime,
  parseKathmanduDateTimeToIso,
  PromotionalBannerRecord,
  RECOMMENDED_BANNER_DIMENSIONS,
  sanitizeBannerCtaUrl,
  SlideshowTimingSettings,
} from '@/types/promotionalBanner';
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Eye,
  FileText,
  Image as ImageIcon,
  Info,
  Loader2,
  Monitor,
  Moon,
  Plus,
  Save,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Tablet,
  Trash2,
  UploadCloud,
} from 'lucide-react';

export interface BannerEditorDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  banner: PromotionalBannerRecord | null;
  categories: BannerCategoryRecord[];
  timingSettings: SlideshowTimingSettings;
  nextDisplayOrder: number;
  onSaved: () => Promise<void> | void;
  onCategoryCreated: () => Promise<void> | void;
}

type EditorTab = 'content' | 'media' | 'schedule' | 'preview';

const STATUS_BADGE_MAP: Record<
  BannerLifecycleStatus,
  { label: string; className: string }
> = {
  ACTIVE: {
    label: 'Active Live',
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

export function BannerEditorDialog({
  open,
  onOpenChange,
  banner,
  categories,
  timingSettings,
  nextDisplayOrder,
  onSaved,
  onCategoryCreated,
}: BannerEditorDialogProps) {
  const [activeTab, setActiveTab] = useState<EditorTab>('content');
  const [saving, setSaving] = useState(false);

  // Content fields
  const [eyebrowLabel, setEyebrowLabel] = useState('');
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [promotionalDescription, setPromotionalDescription] = useState('');
  const [ctaText, setCtaText] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [ctaOpenInNewTab, setCtaOpenInNewTab] = useState(false);
  const [categoryId, setCategoryId] = useState('');
  const [featureTagsInput, setFeatureTagsInput] = useState('');

  // Quick inline category creator
  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [creatingCat, setCreatingCat] = useState(false);

  // Media & Dimension Configurations
  const [desktopImageUrl, setDesktopImageUrl] = useState('');
  const [desktopImageMeta, setDesktopImageMeta] = useState<BannerImageMeta>({});
  const [mobileImageUrl, setMobileImageUrl] = useState('');
  const [mobileImageMeta, setMobileImageMeta] = useState<BannerImageMeta>({});
  const [desktopConfig, setDesktopConfig] = useState<BannerViewportImageConfig>(
    DEFAULT_DESKTOP_IMAGE_CONFIG
  );
  const [mobileConfig, setMobileConfig] = useState<BannerViewportImageConfig>(
    DEFAULT_MOBILE_IMAGE_CONFIG
  );

  // Upload progress & errors
  const [desktopUploadProgress, setDesktopUploadProgress] = useState<number | null>(null);
  const [desktopUploadError, setDesktopUploadError] = useState<string | null>(null);
  const [mobileUploadProgress, setMobileUploadProgress] = useState<number | null>(null);
  const [mobileUploadError, setMobileUploadError] = useState<string | null>(null);
  const desktopFileRef = useRef<HTMLInputElement>(null);
  const mobileFileRef = useRef<HTMLInputElement>(null);

  // Appearance & Layout
  const [overlayStrength, setOverlayStrength] = useState<BannerOverlayStrength>('medium');
  const [textAlign, setTextAlign] = useState<BannerTextAlignment>('left');
  const [contentPosition, setContentPosition] = useState<BannerContentPosition>('left');
  const [themeColor, setThemeColor] = useState('#6366F1');

  // Scheduling & Publishing (Asia/Kathmandu NPT)
  const [displayOrder, setDisplayOrder] = useState(1);
  const [isPublished, setIsPublished] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('');

  // Preview state
  const [previewDevice, setPreviewDevice] = useState<'desktop' | 'tablet' | 'mobile'>('desktop');
  const [previewTheme, setPreviewTheme] = useState<'light' | 'dark'>('dark');

  const initializedSessionKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      initializedSessionKeyRef.current = null;
      return;
    }

    const nextSessionKey = banner?.id ? `edit:${banner.id}` : 'create';
    if (initializedSessionKeyRef.current === nextSessionKey) {
      if (!categoryId && categories.length > 0) {
        setCategoryId(categories[0].id);
      }
      return;
    }
    initializedSessionKeyRef.current = nextSessionKey;

    setActiveTab('content');
    setDesktopUploadError(null);
    setMobileUploadError(null);
    setDesktopUploadProgress(null);
    setMobileUploadProgress(null);
    setShowNewCat(false);
    setNewCatName('');

    if (banner) {
      setEyebrowLabel(banner.eyebrowLabel || '');
      setTitle(banner.title || '');
      setSubtitle(banner.subtitle || '');
      setPromotionalDescription(banner.promotionalDescription || '');
      setCtaText(banner.ctaText || '');
      setCtaUrl(banner.ctaUrl || '');
      setCtaOpenInNewTab(Boolean(banner.ctaOpenInNewTab));
      setCategoryId(banner.categoryId || categories[0]?.id || '');
      setFeatureTagsInput((banner.featureTags || []).join(', '));
      setDesktopImageUrl(banner.desktopImageUrl || '');
      setDesktopImageMeta(banner.desktopImageMeta || {});
      setMobileImageUrl(banner.mobileImageUrl || '');
      setMobileImageMeta(banner.mobileImageMeta || {});
      setDesktopConfig(banner.desktopConfig || DEFAULT_DESKTOP_IMAGE_CONFIG);
      setMobileConfig(banner.mobileConfig || DEFAULT_MOBILE_IMAGE_CONFIG);
      setOverlayStrength(banner.overlayStrength || 'medium');
      setTextAlign(banner.textAlign || 'left');
      setContentPosition(banner.contentPosition || 'left');
      setThemeColor(banner.themeColor || '#6366F1');
      setDisplayOrder(banner.displayOrder || 1);
      setIsPublished(Boolean(banner.isPublished));
      setIsActive(Boolean(banner.isActive));

      const s = isoToKathmanduDateAndTime(banner.scheduleStartAt);
      const e = isoToKathmanduDateAndTime(banner.scheduleEndAt);
      setStartDate(s.date);
      setStartTime(s.time);
      setEndDate(e.date);
      setEndTime(e.time);
    } else {
      setEyebrowLabel('');
      setTitle('');
      setSubtitle('');
      setPromotionalDescription('');
      setCtaText('');
      setCtaUrl('');
      setCtaOpenInNewTab(false);
      setCategoryId(categories[0]?.id || '');
      setFeatureTagsInput('');
      setDesktopImageUrl('');
      setDesktopImageMeta({});
      setMobileImageUrl('');
      setMobileImageMeta({});
      setDesktopConfig(DEFAULT_DESKTOP_IMAGE_CONFIG);
      setMobileConfig(DEFAULT_MOBILE_IMAGE_CONFIG);
      setOverlayStrength('medium');
      setTextAlign('left');
      setContentPosition('left');
      setThemeColor('#6366F1');
      setDisplayOrder(nextDisplayOrder);
      setIsPublished(false);
      setIsActive(true);
      setStartDate('');
      setStartTime('');
      setEndDate('');
      setEndTime('');
    }
  }, [open, banner, categories, nextDisplayOrder, categoryId]);

  const scheduleValidation = useMemo(() => {
    const startRes = startDate
      ? parseKathmanduDateTimeToIso(startDate, startTime || '00:00', '00:00')
      : { iso: null };
    const endRes = endDate
      ? parseKathmanduDateTimeToIso(endDate, endTime || '23:59', '23:59')
      : { iso: null };

    if (startRes.error) return { valid: false, error: `Start: ${startRes.error}`, startIso: null, endIso: null };
    if (endRes.error) return { valid: false, error: `End: ${endRes.error}`, startIso: null, endIso: null };

    if (
      startRes.iso &&
      endRes.iso &&
      new Date(endRes.iso).getTime() <= new Date(startRes.iso).getTime()
    ) {
      return {
        valid: false,
        error: 'Schedule end date/time must be strictly after the start date/time.',
        startIso: startRes.iso,
        endIso: endRes.iso,
      };
    }

    return { valid: true, error: null, startIso: startRes.iso, endIso: endRes.iso };
  }, [startDate, startTime, endDate, endTime]);

  const ctaUrlError = useMemo(() => {
    const trimmed = ctaUrl.trim();
    if (!trimmed) return null;
    return sanitizeBannerCtaUrl(trimmed)
      ? null
      : 'Use an internal path like /services or an https:// URL.';
  }, [ctaUrl]);

  const computedPreviewStatus = useMemo(
    () =>
      computeBannerLifecycleStatus({
        isPublished,
        isActive,
        scheduleStartAt: scheduleValidation.startIso,
        scheduleEndAt: scheduleValidation.endIso,
      }),
    [isPublished, isActive, scheduleValidation.startIso, scheduleValidation.endIso]
  );

  const selectedCategoryName =
    categories.find((c) => c.id === categoryId)?.name || 'General Announcements';

  const previewBannerObject: PromotionalBannerRecord = useMemo(
    () => ({
      id: banner?.id || 'draft-preview',
      eyebrowLabel: eyebrowLabel.trim() || null,
      title: title.trim() || 'Promotional Banner Preview',
      subtitle: subtitle.trim() || null,
      promotionalDescription: promotionalDescription.trim() || null,
      ctaText: ctaText.trim() || null,
      ctaUrl: sanitizeBannerCtaUrl(ctaUrl),
      ctaOpenInNewTab,
      categoryId: categoryId || null,
      categoryName: selectedCategoryName,
      desktopImageUrl: desktopImageUrl.trim(),
      desktopImageMeta,
      mobileImageUrl: mobileImageUrl.trim() || null,
      mobileImageMeta,
      desktopConfig,
      mobileConfig,
      overlayStrength,
      textAlign,
      contentPosition,
      themeColor,
      featureTags: featureTagsInput
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      displayOrder,
      isPublished,
      isActive,
      lifecycleStatus: computedPreviewStatus,
      scheduleStartAt: scheduleValidation.startIso,
      scheduleEndAt: scheduleValidation.endIso,
      createdById: banner?.createdById || null,
      createdByName: banner?.createdByName || null,
      updatedById: banner?.updatedById || null,
      updatedByName: banner?.updatedByName || null,
      createdAt: banner?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    }),
    [
      banner,
      eyebrowLabel,
      title,
      subtitle,
      promotionalDescription,
      ctaText,
      ctaUrl,
      ctaOpenInNewTab,
      categoryId,
      selectedCategoryName,
      desktopImageUrl,
      desktopImageMeta,
      mobileImageUrl,
      mobileImageMeta,
      desktopConfig,
      mobileConfig,
      overlayStrength,
      textAlign,
      contentPosition,
      themeColor,
      featureTagsInput,
      displayOrder,
      isPublished,
      isActive,
      computedPreviewStatus,
      scheduleValidation.startIso,
      scheduleValidation.endIso,
    ]
  );

  const desktopAdvisories = useMemo(
    () =>
      buildViewportDimensionAdvisories(
        'desktop',
        desktopImageMeta.width,
        desktopImageMeta.height
      ),
    [desktopImageMeta.width, desktopImageMeta.height]
  );

  const mobileAdvisories = useMemo(
    () =>
      buildViewportDimensionAdvisories(
        'mobile',
        mobileImageMeta.width,
        mobileImageMeta.height
      ),
    [mobileImageMeta.width, mobileImageMeta.height]
  );

  const handleUploadFile = async (file: File, viewport: 'desktop' | 'mobile') => {
    const setProgress =
      viewport === 'desktop' ? setDesktopUploadProgress : setMobileUploadProgress;
    const setErr = viewport === 'desktop' ? setDesktopUploadError : setMobileUploadError;

    setErr(null);
    setProgress(5);
    try {
      const result = await uploadBannerImageWithProgress(file, viewport, (pct) => {
        setProgress(pct);
      });

      const meta: BannerImageMeta = {
        width: result.width,
        height: result.height,
        bytes: result.bytes,
        format: result.format,
        mimeType: result.mimeType,
        storageProvider: result.storageProvider || null,
        publicId: result.publicId || null,
      };

      if (viewport === 'desktop') {
        setDesktopImageUrl(result.url);
        setDesktopImageMeta(meta);
      } else {
        setMobileImageUrl(result.url);
        setMobileImageMeta(meta);
      }
      toast.success(
        `${viewport === 'desktop' ? 'Desktop' : 'Smartphone'} banner image uploaded`
      );
    } catch (err: any) {
      const message = err?.message || 'Image upload failed.';
      setErr(message);
      toast.error(message);
    } finally {
      setTimeout(() => setProgress(null), 400);
    }
  };

  const handleQuickCreateCategory = async () => {
    if (!newCatName.trim()) return;
    setCreatingCat(true);
    try {
      const res = await api.post<{ category: BannerCategoryRecord }>(
        '/admin/slides-cms/categories',
        { name: newCatName.trim() }
      );
      await onCategoryCreated();
      if (res.category?.id) {
        setCategoryId(res.category.id);
      }
      toast.success(`Category "${newCatName.trim()}" added`);
      setNewCatName('');
      setShowNewCat(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add category');
    } finally {
      setCreatingCat(false);
    }
  };

  const handleSubmit = async (publishOverride?: boolean) => {
    const targetPublished = publishOverride !== undefined ? publishOverride : isPublished;

    if (!title.trim()) {
      setActiveTab('content');
      toast.error('Banner title is required.');
      return;
    }
    if (ctaUrlError) {
      setActiveTab('content');
      toast.error(ctaUrlError);
      return;
    }
    if (targetPublished && !desktopImageUrl.trim()) {
      setActiveTab('media');
      toast.error('Please upload a Desktop Banner Image before publishing.');
      return;
    }
    if (!scheduleValidation.valid) {
      setActiveTab('schedule');
      toast.error(scheduleValidation.error || 'Please fix scheduling dates.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        eyebrowLabel: eyebrowLabel.trim() || null,
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        promotionalDescription: promotionalDescription.trim() || null,
        ctaText: ctaText.trim() || null,
        ctaUrl: ctaUrl.trim() || null,
        ctaOpenInNewTab,
        categoryId: categoryId || null,
        categoryName: selectedCategoryName,
        desktopImageUrl: desktopImageUrl.trim(),
        desktopImageMeta,
        mobileImageUrl: mobileImageUrl.trim() || null,
        mobileImageMeta,
        desktopConfig,
        mobileConfig,
        overlayStrength,
        textAlign,
        contentPosition,
        themeColor,
        featureTags: featureTagsInput
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
        displayOrder,
        isPublished: targetPublished,
        isActive,
        scheduleStartDate: startDate || null,
        scheduleStartTime: startDate ? startTime || '00:00' : null,
        scheduleEndDate: endDate || null,
        scheduleEndTime: endDate ? endTime || '23:59' : null,
        scheduleStartAt: startDate ? undefined : null,
        scheduleEndAt: endDate ? undefined : null,
      };

      if (banner) {
        await api.put(`/admin/slides-cms/banners/${banner.id}`, payload);
        toast.success(
          targetPublished ? 'Banner updated & published' : 'Banner saved as draft'
        );
      } else {
        await api.post('/admin/slides-cms/banners', payload);
        toast.success(
          targetPublished ? 'Banner created & published' : 'Banner saved as draft'
        );
      }

      await onSaved();
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save promotional banner');
    } finally {
      setSaving(false);
    }
  };

  const statusBadge = STATUS_BADGE_MAP[computedPreviewStatus];

  return (
    <Dialog open={open} onOpenChange={(v) => !saving && onOpenChange(v)}>
      <DialogContent className="max-w-6xl w-[96vw] max-h-[92vh] flex flex-col p-0 overflow-hidden rounded-2xl border border-[var(--border-default)] bg-[var(--modal-surface)]">
        {/* Header */}
        <DialogHeader className="p-4 sm:p-5 pr-12 border-b border-[var(--border-default)] bg-[var(--surface-secondary)] shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <DialogTitle className="text-base sm:text-lg font-extrabold text-[var(--text-primary)]">
                {banner ? `Edit Banner: ${banner.title}` : 'Create Promotional Banner'}
              </DialogTitle>
              <DialogDescription className="text-xs text-[var(--text-secondary)]">
                Configure copy, desktop &amp; mobile media, Nepal-time scheduling, and preview responsively before publishing.
              </DialogDescription>
            </div>
            <Badge className={cn('border font-bold text-xs px-2.5 py-1', statusBadge.className)}>
              Status: {statusBadge.label}
            </Badge>
          </div>

          {/* Section Step Tabs */}
          <div className="flex flex-wrap gap-1.5 pt-3">
            {(
              [
                { id: 'content', label: '1. Banner Content', icon: FileText },
                { id: 'media', label: '2. Desktop & Mobile Media', icon: ImageIcon },
                { id: 'schedule', label: '3. Schedule & Publish', icon: Calendar },
                { id: 'preview', label: '4. Live Preview', icon: Eye },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold border transition-colors cursor-pointer',
                    activeTab === tab.id
                      ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                      : 'bg-[var(--surface-primary)] text-[var(--text-secondary)] border-[var(--border-default)] hover:bg-[var(--surface-hover)]'
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </DialogHeader>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* SECTION 1: CONTENT & CTA */}
          {activeTab === 'content' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="banner-eyebrow" className="text-xs font-bold">
                    Eyebrow Label
                  </Label>
                  <Input
                    id="banner-eyebrow"
                    value={eyebrowLabel}
                    onChange={(e) => setEyebrowLabel(e.target.value)}
                    placeholder="e.g. PREMIUM SMARTPHONE REPAIR"
                    maxLength={80}
                    className="h-10 text-xs sm:text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="banner-title" className="text-xs font-bold">
                    Banner Title *
                  </Label>
                  <Input
                    id="banner-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Professional iPhone Display Replacement"
                    maxLength={180}
                    className="h-10 text-xs sm:text-sm font-semibold"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="banner-subtitle" className="text-xs font-bold">
                    Subtitle
                  </Label>
                  <Input
                    id="banner-subtitle"
                    value={subtitle}
                    onChange={(e) => setSubtitle(e.target.value)}
                    placeholder="e.g. Precision Repair. Reliable Results."
                    maxLength={240}
                    className="h-10 text-xs sm:text-sm"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="banner-desc" className="text-xs font-bold">
                      Promotional Description
                    </Label>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {promotionalDescription.length}/1200
                    </span>
                  </div>
                  <Textarea
                    id="banner-desc"
                    rows={4}
                    value={promotionalDescription}
                    onChange={(e) => setPromotionalDescription(e.target.value)}
                    placeholder="Professional smartphone screen repair using advanced tools and precision diagnostics."
                    maxLength={1200}
                    className="text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div className="space-y-4">
                {/* Category + Quick Add */}
                <div className="space-y-1.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="banner-category" className="text-xs font-bold">
                      Banner Category
                    </Label>
                    <button
                      type="button"
                      onClick={() => setShowNewCat((s) => !s)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--accent-primary)] hover:underline cursor-pointer"
                    >
                      <Plus className="h-3 w-3" />
                      {showNewCat ? 'Close' : 'New Category'}
                    </button>
                  </div>

                  <select
                    id="banner-category"
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs sm:text-sm font-medium text-[var(--text-primary)]"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>

                  {showNewCat && (
                    <div className="flex items-center gap-2 pt-2">
                      <Input
                        value={newCatName}
                        onChange={(e) => setNewCatName(e.target.value)}
                        placeholder="New category name"
                        className="h-9 text-xs"
                      />
                      <Button
                        type="button"
                        variant="accent"
                        size="sm"
                        disabled={creatingCat}
                        onClick={handleQuickCreateCategory}
                        className="h-9 px-3 rounded-xl text-xs font-bold cursor-pointer"
                      >
                        {creatingCat ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          'Add'
                        )}
                      </Button>
                    </div>
                  )}
                </div>

                {/* Optional CTA Config */}
                <div className="space-y-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--text-primary)]">
                      Call-to-Action Button (Optional)
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      Leave blank for no button
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <Label htmlFor="cta-text" className="text-[11px] font-semibold">
                        CTA Button Text
                      </Label>
                      <Input
                        id="cta-text"
                        value={ctaText}
                        onChange={(e) => setCtaText(e.target.value)}
                        placeholder="e.g. Explore Services"
                        maxLength={60}
                        className="h-9 text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="cta-url" className="text-[11px] font-semibold">
                        CTA Destination URL
                      </Label>
                      <Input
                        id="cta-url"
                        value={ctaUrl}
                        onChange={(e) => setCtaUrl(e.target.value)}
                        placeholder="/services or https://..."
                        className={cn(
                          'h-9 text-xs',
                          ctaUrlError && 'border-[var(--status-danger)]'
                        )}
                      />
                    </div>
                  </div>
                  {ctaUrlError && (
                    <p className="text-[11px] font-semibold text-[var(--status-danger)] flex items-center gap-1">
                      <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                      {ctaUrlError}
                    </p>
                  )}

                  <label className="flex items-center justify-between gap-2 pt-1 text-xs font-medium cursor-pointer">
                    <span>Open external link in new browser tab</span>
                    <Switch checked={ctaOpenInNewTab} onCheckedChange={setCtaOpenInNewTab} />
                  </label>
                </div>

                {/* Feature Tags & Accent */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1.5">
                    <Label htmlFor="feature-tags" className="text-xs font-bold">
                      Feature Highlight Tags (comma-separated)
                    </Label>
                    <Input
                      id="feature-tags"
                      value={featureTagsInput}
                      onChange={(e) => setFeatureTagsInput(e.target.value)}
                      placeholder="TrueTone Ready, Dust-Free Lab, Same-Day"
                      className="h-10 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="theme-color" className="text-xs font-bold">
                      Accent Color
                    </Label>
                    <div className="flex items-center gap-2 h-10">
                      <input
                        id="theme-color"
                        type="color"
                        value={themeColor}
                        onChange={(e) => setThemeColor(e.target.value)}
                        className="h-9 w-11 rounded-lg border border-[var(--border-default)] cursor-pointer bg-transparent"
                      />
                      <Input
                        value={themeColor}
                        onChange={(e) => setThemeColor(e.target.value)}
                        className="h-9 text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 2: MEDIA UPLOADS & DIMENSIONS/POSITIONING */}
          {activeTab === 'media' && (
            <div className="space-y-6">
              {/* Recommended Sizes Notice */}
              <div className="rounded-xl border border-[var(--status-info-border)] bg-[var(--status-info-bg)] p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-semibold text-[var(--status-info)]">
                  <Info className="h-4 w-4 shrink-0" />
                  <span>
                    Recommended Banner Dimensions — Desktop:{' '}
                    <strong>{RECOMMENDED_BANNER_DIMENSIONS.desktop.label}</strong> | Tablet:{' '}
                    <strong>{RECOMMENDED_BANNER_DIMENSIONS.tablet.label}</strong> | Smartphone:{' '}
                    <strong>{RECOMMENDED_BANNER_DIMENSIONS.mobile.label}</strong>
                  </span>
                </div>
                <span className="text-[11px] text-[var(--text-secondary)]">
                  JPG, PNG, WEBP, AVIF, GIF up to 8 MB
                </span>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* DESKTOP IMAGE CARD */}
                <ViewportMediaSection
                  viewport="desktop"
                  title="Desktop Banner Image *"
                  recommendedLabel={`Recommended: ${RECOMMENDED_BANNER_DIMENSIONS.desktop.label} (16:5)`}
                  imageUrl={desktopImageUrl}
                  imageMeta={desktopImageMeta}
                  config={desktopConfig}
                  uploadProgress={desktopUploadProgress}
                  uploadError={desktopUploadError}
                  advisories={desktopAdvisories}
                  fileInputRef={desktopFileRef}
                  onUrlChange={(url) => {
                    setDesktopImageUrl(url);
                    setDesktopImageMeta({});
                  }}
                  onFileSelected={(file) => handleUploadFile(file, 'desktop')}
                  onRemove={() => {
                    setDesktopImageUrl('');
                    setDesktopImageMeta({});
                  }}
                  onConfigChange={setDesktopConfig}
                />

                {/* MOBILE IMAGE CARD */}
                <ViewportMediaSection
                  viewport="mobile"
                  title="Smartphone / Mobile Banner Image (Optional)"
                  recommendedLabel={`Recommended: ${RECOMMENDED_BANNER_DIMENSIONS.mobile.label} (3:4 portrait)`}
                  imageUrl={mobileImageUrl}
                  imageMeta={mobileImageMeta}
                  config={mobileConfig}
                  uploadProgress={mobileUploadProgress}
                  uploadError={mobileUploadError}
                  advisories={mobileAdvisories}
                  fileInputRef={mobileFileRef}
                  onUrlChange={(url) => {
                    setMobileImageUrl(url);
                    setMobileImageMeta({});
                  }}
                  onFileSelected={(file) => handleUploadFile(file, 'mobile')}
                  onRemove={() => {
                    setMobileImageUrl('');
                    setMobileImageMeta({});
                  }}
                  onConfigChange={setMobileConfig}
                  emptyNotice={
                    !mobileImageUrl
                      ? 'Optional: If omitted, smartphones will automatically display the desktop image as a responsive fallback.'
                      : undefined
                  }
                />
              </div>

              {/* Typography Overlay & Alignment */}
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">Background Contrast Scrim</Label>
                  <select
                    value={overlayStrength}
                    onChange={(e) => setOverlayStrength(e.target.value as BannerOverlayStrength)}
                    className="w-full h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                  >
                    <option value="none">None (0%)</option>
                    <option value="subtle">Subtle Gradient</option>
                    <option value="medium">Medium Contrast (Recommended)</option>
                    <option value="strong">Strong High-Contrast</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">Content Block Position</Label>
                  <select
                    value={contentPosition}
                    onChange={(e) => setContentPosition(e.target.value as BannerContentPosition)}
                    className="w-full h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                  >
                    <option value="left">Left</option>
                    <option value="center">Center</option>
                    <option value="right">Right</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold">Text Alignment</Label>
                  <select
                    value={textAlign}
                    onChange={(e) => setTextAlign(e.target.value as BannerTextAlignment)}
                    className="w-full h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                  >
                    <option value="left">Left Aligned</option>
                    <option value="center">Centered</option>
                    <option value="right">Right Aligned</option>
                  </select>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 3: SCHEDULING & PUBLISHING */}
          {activeTab === 'schedule' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4 sm:p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
                      Scheduling Window
                    </h3>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Timezone enforced: <strong>Asia/Kathmandu (UTC+05:45 NPT)</strong>
                    </p>
                  </div>
                  {(startDate || endDate) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setStartDate('');
                        setStartTime('');
                        setEndDate('');
                        setEndTime('');
                      }}
                      className="h-8 text-xs text-[var(--status-danger)] cursor-pointer"
                    >
                      Clear Dates
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="sched-start-date" className="text-xs font-bold">
                      Start Date (NPT)
                    </Label>
                    <Input
                      id="sched-start-date"
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                      className="h-10 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sched-start-time" className="text-xs font-bold">
                      Start Time (NPT)
                    </Label>
                    <Input
                      id="sched-start-time"
                      type="time"
                      value={startTime}
                      disabled={!startDate}
                      onChange={(e) => setStartTime(e.target.value)}
                      className="h-10 text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="sched-end-date" className="text-xs font-bold">
                      End Date (NPT)
                    </Label>
                    <Input
                      id="sched-end-date"
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                      className="h-10 text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sched-end-time" className="text-xs font-bold">
                      End Time (NPT)
                    </Label>
                    <Input
                      id="sched-end-time"
                      type="time"
                      value={endTime}
                      disabled={!endDate}
                      onChange={(e) => setEndTime(e.target.value)}
                      className="h-10 text-xs"
                    />
                  </div>
                </div>

                {!scheduleValidation.valid && (
                  <div className="rounded-xl border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-3 text-xs font-semibold text-[var(--status-danger)] flex items-center gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0" />
                    <span>{scheduleValidation.error}</span>
                  </div>
                )}

                <p className="text-[11px] text-[var(--text-muted)]">
                  Leave start and end empty for an evergreen campaign. If a future start time is set, the banner enters <strong>Scheduled</strong> state and goes live automatically at that Kathmandu timestamp.
                </p>
              </div>

              <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4 sm:p-5 space-y-4">
                <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
                  Publishing, Activation &amp; Display Order
                </h3>

                <div className="space-y-3">
                  <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 cursor-pointer">
                    <div>
                      <p className="text-xs font-bold text-[var(--text-primary)]">
                        Publish Banner
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Turn off to keep as an unpublished Draft.
                      </p>
                    </div>
                    <Switch checked={isPublished} onCheckedChange={setIsPublished} />
                  </label>

                  <label className="flex items-center justify-between gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 cursor-pointer">
                    <div>
                      <p className="text-xs font-bold text-[var(--text-primary)]">
                        Active Status
                      </p>
                      <p className="text-[11px] text-[var(--text-muted)]">
                        Turn off to temporarily pause without deleting.
                      </p>
                    </div>
                    <Switch checked={isActive} onCheckedChange={setIsActive} />
                  </label>

                  <div className="space-y-1.5">
                    <Label htmlFor="banner-order" className="text-xs font-bold">
                      Display Order (1 = Shown First)
                    </Label>
                    <Input
                      id="banner-order"
                      type="number"
                      min={1}
                      value={displayOrder}
                      onChange={(e) =>
                        setDisplayOrder(Math.max(1, Math.floor(Number(e.target.value) || 1)))
                      }
                      className="h-10 w-36 text-xs font-bold"
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SECTION 4: LIVE INTERACTIVE PREVIEW */}
          {activeTab === 'preview' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={previewDevice === 'desktop' ? 'accent' : 'outline'}
                    onClick={() => setPreviewDevice('desktop')}
                    className="h-8 px-3 rounded-lg text-xs font-bold gap-1.5 cursor-pointer"
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    Desktop
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={previewDevice === 'tablet' ? 'accent' : 'outline'}
                    onClick={() => setPreviewDevice('tablet')}
                    className="h-8 px-3 rounded-lg text-xs font-bold gap-1.5 cursor-pointer"
                  >
                    <Tablet className="h-3.5 w-3.5" />
                    Tablet
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={previewDevice === 'mobile' ? 'accent' : 'outline'}
                    onClick={() => setPreviewDevice('mobile')}
                    className="h-8 px-3 rounded-lg text-xs font-bold gap-1.5 cursor-pointer"
                  >
                    <Smartphone className="h-3.5 w-3.5" />
                    Smartphone
                  </Button>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={previewTheme === 'light' ? 'accent' : 'outline'}
                    onClick={() => setPreviewTheme('light')}
                    className="h-8 px-2.5 rounded-lg text-xs font-bold gap-1 cursor-pointer"
                  >
                    <Sun className="h-3.5 w-3.5" />
                    Light
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={previewTheme === 'dark' ? 'accent' : 'outline'}
                    onClick={() => setPreviewTheme('dark')}
                    className="h-8 px-2.5 rounded-lg text-xs font-bold gap-1 cursor-pointer"
                  >
                    <Moon className="h-3.5 w-3.5" />
                    Dark
                  </Button>
                </div>
              </div>

              <div
                className={cn(
                  'rounded-2xl border border-[var(--border-default)] p-4 sm:p-6 flex items-center justify-center transition-colors',
                  previewTheme === 'dark' ? 'bg-slate-950' : 'bg-slate-100'
                )}
              >
                <div
                  className={cn(
                    'w-full transition-all duration-200',
                    previewDevice === 'desktop'
                      ? 'max-w-[1120px]'
                      : previewDevice === 'tablet'
                      ? 'max-w-[768px]'
                      : 'max-w-[375px]'
                  )}
                >
                  {desktopImageUrl || mobileImageUrl ? (
                    <PromotionalBannerSlideshow
                      banners={[previewBannerObject]}
                      settings={timingSettings}
                      forcedViewport={previewDevice}
                      forcedTheme={previewTheme}
                    />
                  ) : (
                    <div className="rounded-2xl border border-dashed border-slate-500/40 p-10 text-center text-xs text-slate-400">
                      Upload a Desktop image in Step 2 to render the live banner preview.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="p-4 sm:p-5 border-t border-[var(--border-default)] bg-[var(--surface-secondary)] flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-[var(--text-muted)]">
            {banner ? `Editing existing banner (#${banner.displayOrder})` : 'New promotional banner'}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={saving}
              onClick={() => onOpenChange(false)}
              className="h-10 px-4 rounded-xl text-xs font-bold cursor-pointer"
            >
              Cancel
            </Button>

            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() => handleSubmit(false)}
              className="h-10 px-4 rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save as Draft
            </Button>

            <Button
              type="button"
              variant="accent"
              disabled={saving}
              onClick={() => handleSubmit(true)}
              className="h-10 px-5 rounded-xl text-xs font-bold gap-1.5 cursor-pointer shadow-sm"
            >
              {saving ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <CheckCircle2 className="h-3.5 w-3.5" />
              )}
              {banner ? 'Save & Publish' : 'Publish Banner'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

interface ViewportMediaSectionProps {
  viewport: 'desktop' | 'mobile';
  title: string;
  recommendedLabel: string;
  imageUrl: string;
  imageMeta: BannerImageMeta;
  config: BannerViewportImageConfig;
  uploadProgress: number | null;
  uploadError: string | null;
  advisories: string[];
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  emptyNotice?: string;
  onUrlChange: (url: string) => void;
  onFileSelected: (file: File) => void;
  onRemove: () => void;
  onConfigChange: (next: BannerViewportImageConfig) => void;
}

function ViewportMediaSection({
  viewport,
  title,
  recommendedLabel,
  imageUrl,
  imageMeta,
  config,
  uploadProgress,
  uploadError,
  advisories,
  fileInputRef,
  emptyNotice,
  onUrlChange,
  onFileSelected,
  onRemove,
  onConfigChange,
}: ViewportMediaSectionProps) {
  const [showDimensionControls, setShowDimensionControls] = useState(false);

  return (
    <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4 space-y-3.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h4 className="text-xs sm:text-sm font-extrabold text-[var(--text-primary)] flex items-center gap-1.5">
            {viewport === 'desktop' ? (
              <Monitor className="h-4 w-4 text-[var(--accent-primary)]" />
            ) : (
              <Smartphone className="h-4 w-4 text-[var(--accent-primary)]" />
            )}
            {title}
          </h4>
          <p className="text-[11px] text-[var(--text-muted)]">{recommendedLabel}</p>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setShowDimensionControls((s) => !s)}
          className="h-8 px-2.5 rounded-lg text-[11px] font-bold gap-1 cursor-pointer"
        >
          <SlidersHorizontal className="h-3 w-3" />
          {showDimensionControls ? 'Hide Fit & Size' : 'Fit & Size'}
        </Button>
      </div>

      {/* Hidden File Input (always resets value after picking) */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/avif,image/gif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onFileSelected(f);
        }}
      />

      {/* Upload Dropzone / Preview */}
      {imageUrl ? (
        <div className="space-y-2">
          <div className="relative rounded-xl overflow-hidden border border-[var(--border-default)] bg-slate-900 h-44 flex items-center justify-center">
            <SafeImage
              src={imageUrl}
              optimize={{ width: 900 }}
              alt={`${viewport} banner preview`}
              className="h-full w-full"
              style={{
                objectFit: config.objectFit,
                objectPosition:
                  config.objectPosition === 'custom'
                    ? `${config.focalX}% ${config.focalY}%`
                    : config.objectPosition,
              }}
              fallback={
                <span className="text-xs text-slate-400 font-medium px-3 text-center">
                  Preview unavailable for this URL
                </span>
              }
            />
            <div className="absolute top-2 right-2 flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="secondary"
                onClick={() => fileInputRef.current?.click()}
                className="h-7 px-2.5 rounded-lg text-[11px] font-bold shadow cursor-pointer"
              >
                Replace
              </Button>
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={onRemove}
                aria-label={`Remove ${viewport} image`}
                className="h-7 px-2 rounded-lg text-[11px] font-bold shadow cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
            {imageMeta.width && imageMeta.height && (
              <span className="absolute bottom-2 left-2 rounded-md bg-black/70 px-2 py-0.5 text-[10px] font-mono text-white">
                {imageMeta.width} × {imageMeta.height} px
                {imageMeta.bytes ? ` · ${Math.round(imageMeta.bytes / 1024)} KB` : ''}
              </span>
            )}
          </div>
        </div>
      ) : (
        <div
          onClick={() => uploadProgress === null && fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const f = e.dataTransfer.files?.[0];
            if (f) onFileSelected(f);
          }}
          className="rounded-xl border-2 border-dashed border-[var(--border-default)] bg-[var(--surface-primary)] hover:border-[var(--accent-primary)] transition-colors p-6 text-center cursor-pointer space-y-2"
        >
          <UploadCloud className="h-7 w-7 mx-auto text-[var(--accent-primary)]" />
          <p className="text-xs font-bold text-[var(--text-primary)]">
            Click or Drag &amp; Drop {viewport === 'desktop' ? 'Desktop' : 'Mobile'} Image
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            JPG, PNG, WEBP, AVIF, GIF · Max 8 MB
          </p>
        </div>
      )}

      {/* Upload Progress */}
      {uploadProgress !== null && (
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] font-semibold text-[var(--text-secondary)]">
            <span>Uploading image...</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--border-default)] overflow-hidden">
            <div
              className="h-full bg-[var(--accent-primary)] transition-all duration-150"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Upload Error */}
      {uploadError && (
        <div className="rounded-lg border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] p-2.5 text-[11px] font-semibold text-[var(--status-danger)] flex items-center gap-1.5">
          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {/* Dimension Advisories */}
      {advisories.map((msg, i) => (
        <div
          key={i}
          className="rounded-lg border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] p-2.5 text-[11px] text-[var(--status-warning)] flex items-start gap-1.5"
        >
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span>{msg}</span>
        </div>
      ))}

      {/* Mobile Fallback Notice */}
      {emptyNotice && (
        <div className="rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] p-2.5 text-[11px] text-[var(--text-muted)]">
          {emptyNotice}
        </div>
      )}

      {/* Direct URL input */}
      <div className="space-y-1">
        <Label className="text-[11px] font-semibold text-[var(--text-secondary)]">
          Or Paste Image URL
        </Label>
        <Input
          value={imageUrl}
          onChange={(e) => onUrlChange(e.target.value)}
          placeholder="/assets/images/... or https://..."
          className="h-8 text-xs"
        />
      </div>

      {/* Configurable Image Dimensions & Framing */}
      {showDimensionControls && (
        <div className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3 space-y-3">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
            {viewport === 'desktop' ? 'Desktop' : 'Mobile'} Display Dimensions &amp; Fit
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="space-y-1">
              <Label className="text-[10px] font-bold">Aspect Ratio</Label>
              <select
                value={config.aspectRatio}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    aspectRatio: e.target.value as BannerAspectRatioPreset,
                  })
                }
                className="w-full h-8 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 text-[11px]"
              >
                <option value="16/5">16:5 (Hero Wide)</option>
                <option value="21/9">21:9 (Ultrawide)</option>
                <option value="2/1">2:1 (Tablet Wide)</option>
                <option value="16/9">16:9 (Widescreen)</option>
                <option value="4/3">4:3 (Standard)</option>
                <option value="3/4">3:4 (Mobile Portrait)</option>
                <option value="4/5">4:5 (Social Portrait)</option>
                <option value="9/16">9:16 (Tall Story)</option>
                <option value="1/1">1:1 (Square)</option>
                <option value="auto">Auto Height</option>
              </select>
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-bold">Width</Label>
              <Input
                value={config.width}
                onChange={(e) => onConfigChange({ ...config, width: e.target.value })}
                placeholder="100%"
                className="h-8 text-[11px]"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-bold">Height</Label>
              <Input
                value={config.height}
                onChange={(e) => onConfigChange({ ...config, height: e.target.value })}
                placeholder="420px"
                className="h-8 text-[11px]"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-bold">Max Width</Label>
              <Input
                value={config.maxWidth}
                onChange={(e) => onConfigChange({ ...config, maxWidth: e.target.value })}
                placeholder="100%"
                className="h-8 text-[11px]"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-bold">Max Height</Label>
              <Input
                value={config.maxHeight}
                onChange={(e) => onConfigChange({ ...config, maxHeight: e.target.value })}
                placeholder="560px"
                className="h-8 text-[11px]"
              />
            </div>

            <div className="space-y-1">
              <Label className="text-[10px] font-bold">Image Fit</Label>
              <select
                value={config.objectFit}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    objectFit: e.target.value as BannerObjectFit,
                  })
                }
                className="w-full h-8 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 text-[11px]"
              >
                <option value="cover">Cover (Fill Frame)</option>
                <option value="contain">Contain (Full Image)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <Label className="text-[10px] font-bold">Image Positioning</Label>
              <select
                value={config.objectPosition}
                onChange={(e) =>
                  onConfigChange({
                    ...config,
                    objectPosition: e.target.value as BannerObjectPosition,
                  })
                }
                className="w-full h-8 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] px-2 text-[11px]"
              >
                <option value="center">Center</option>
                <option value="top">Top</option>
                <option value="bottom">Bottom</option>
                <option value="left">Left</option>
                <option value="right">Right</option>
                <option value="custom">Custom Focal Point (%)</option>
              </select>
            </div>

            {config.objectPosition === 'custom' && (
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold">Focal X: {config.focalX}%</Label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={config.focalX}
                    onChange={(e) =>
                      onConfigChange({ ...config, focalX: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-[10px] font-bold">Focal Y: {config.focalY}%</Label>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={config.focalY}
                    onChange={(e) =>
                      onConfigChange({ ...config, focalY: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
