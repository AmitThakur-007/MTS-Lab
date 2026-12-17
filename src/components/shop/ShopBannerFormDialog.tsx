import React, { useState, useEffect, useRef, useMemo } from 'react';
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
import { SafeImage } from '@/components/common/SafeImage';
import {
  clampBannerDimension,
  isStaticSlotPlacement,
  normalizeBannerLayoutConfig,
  resolveBannerDeviceConfig,
  resolveBannerImageForDevice,
  sanitizeBannerCssColor,
  sanitizeShopCtaUrl,
  SHOP_BANNER_PLACEMENT_LABELS,
  type ShopBannerAspectRatio,
  type ShopBannerBorderStyle,
  type ShopBannerDeviceConfigs,
  type ShopBannerDeviceViewport,
  type ShopBannerFocalPoint,
  type ShopBannerHorizontalAlign,
  type ShopBannerLayoutConfig,
  type ShopBannerOverlayIntensity,
  type ShopBannerPlacement,
  type ShopBannerRecord,
  type ShopBannerStatus,
  type ShopBannerTargetDevice,
  type ShopBannerTextPlacement,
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
  Trash2,
  Sun,
  Moon,
  Layers,
  Sliders,
  LayoutTemplate,
  Palette,
  FileText,
  Send,
  Save,
} from 'lucide-react';

interface ShopBannerFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  banner: ShopBannerRecord | null;
  defaultPlacement?: ShopBannerPlacement;
  categories: ShopCategoryRecord[];
  onSaved: (saved: ShopBannerRecord) => void;
}

type PreviewPresetKey = 'desktop' | 'tablet' | 'android' | 'iphone';

const PREVIEW_PRESETS: Array<{
  key: PreviewPresetKey;
  label: string;
  sublabel: string;
  viewport: ShopBannerDeviceViewport;
  icon: typeof Monitor;
}> = [
  { key: 'desktop', label: 'Windows', sublabel: '1366px', viewport: 'desktop', icon: Monitor },
  { key: 'tablet', label: 'Tablet', sublabel: '768px', viewport: 'tablet', icon: Tablet },
  { key: 'android', label: 'Android', sublabel: '360px', viewport: 'mobile', icon: Smartphone },
  { key: 'iphone', label: 'iPhone', sublabel: '390px', viewport: 'mobile', icon: Smartphone },
];

const DEFAULT_SLOT_PRESETS: Partial<
  Record<
    ShopBannerPlacement,
    {
      title: string;
      subtitle: string;
      badgeText?: string;
      ctaText: string;
      ctaUrl: string;
    }
  >
> = {
  SHOP_HERO: {
    title: 'Precision Mobile & Tablet Hardware Lab',
    subtitle: 'MTS LAB · NEW ROAD, KATHMANDU',
    ctaText: 'Browse Repair Services',
    ctaUrl: '/services',
  },
  SHOP_STATIC_1: {
    title: 'iPhone Repair & True Tone Lab',
    subtitle: 'IPHONE SERIES',
    badgeText: 'Apple Lab',
    ctaText: 'Explore iPhones',
    ctaUrl: '/shop?device=iphones',
  },
  SHOP_STATIC_2: {
    title: 'Android OLED & Battery Restoration',
    subtitle: 'ANDROID DEVICES',
    badgeText: 'Android Lab',
    ctaText: 'Explore Android',
    ctaUrl: '/shop?device=android',
  },
  SHOP_STATIC_3: {
    title: 'Advanced Micro-Soldering Lab',
    subtitle: 'IC & MOTHERBOARD',
    badgeText: 'Board Level',
    ctaText: 'Track Repair',
    ctaUrl: '/track',
  },
};

const FOCAL_TO_CSS: Record<ShopBannerFocalPoint, string> = {
  center: 'center center',
  top: 'center top',
  bottom: 'center bottom',
  left: 'left center',
  right: 'right center',
  'top-left': 'left top',
  'top-right': 'right top',
  'bottom-left': 'left bottom',
  'bottom-right': 'right bottom',
};

const ASPECT_CLASS_MAP: Record<string, string> = {
  auto: '',
  '21/9': 'aspect-[21/9]',
  '16/9': 'aspect-video',
  '16/10': 'aspect-[16/10]',
  '3/2': 'aspect-[3/2]',
  '4/3': 'aspect-[4/3]',
  '1/1': 'aspect-square',
  '4/5': 'aspect-[4/5]',
};

function toDatetimeLocalValue(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function ShopBannerLivePreviewCard({
  banner,
  preset,
  theme,
}: {
  banner: Pick<
    ShopBannerRecord,
    | 'title'
    | 'subtitle'
    | 'badgeText'
    | 'promotionalDescription'
    | 'desktopImageUrl'
    | 'tabletImageUrl'
    | 'mobileImageUrl'
    | 'ctaText'
    | 'secondaryCtaText'
    | 'placement'
    | 'displayOrder'
    | 'targetDevice'
    | 'staticSlotConfig'
    | 'deviceConfigs'
  >;
  preset: PreviewPresetKey;
  theme: 'light' | 'dark';
}) {
  const meta = PREVIEW_PRESETS.find((p) => p.key === preset) || PREVIEW_PRESETS[0];
  const viewport = meta.viewport;
  const isStaticSlot = isStaticSlotPlacement(banner.placement);
  const cfg = resolveBannerDeviceConfig(banner, viewport);
  const imgUrl = resolveBannerImageForDevice(banner, viewport);
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [imgUrl, preset]);

  const showImg = Boolean(imgUrl) && !imgFailed;

  const frameBoxClass =
    preset === 'android'
      ? 'w-[172px]'
      : preset === 'iphone'
      ? 'w-[186px]'
      : preset === 'tablet'
      ? isStaticSlot
        ? 'w-[240px]'
        : 'w-full max-w-[520px]'
      : isStaticSlot
      ? 'w-[340px]'
      : 'w-full';

  const defaultHeightClass =
    cfg.minHeightPx || cfg.aspectRatio !== 'auto'
      ? ''
      : isStaticSlot
      ? preset === 'desktop'
        ? 'min-h-[126px]'
        : preset === 'tablet'
        ? 'min-h-[146px]'
        : 'min-h-[132px]'
      : preset === 'desktop'
      ? 'aspect-[16/7]'
      : preset === 'tablet'
      ? 'aspect-[16/9]'
      : 'aspect-[4/5]';

  const overlayClass =
    cfg.overlayIntensity === 'none'
      ? ''
      : cfg.overlayIntensity === 'light'
      ? 'bg-gradient-to-t from-zinc-950/65 via-zinc-950/20 to-transparent'
      : cfg.overlayIntensity === 'dark'
      ? 'bg-gradient-to-t from-zinc-950/95 via-zinc-950/70 to-zinc-950/25'
      : 'bg-gradient-to-t from-zinc-950/85 via-zinc-950/35 to-transparent';

  if (!cfg.visible) {
    return (
      <div
        className={cn(
          'mx-auto rounded-2xl border border-dashed p-5 text-center text-xs',
          theme === 'dark'
            ? 'border-zinc-700 bg-zinc-900/60 text-zinc-400'
            : 'border-zinc-300 bg-zinc-100 text-zinc-600'
        )}
      >
        Hidden on <strong>{meta.label}</strong> ({viewport}) by visibility settings.
      </div>
    );
  }

  return (
    <div
      className={cn(
        'w-full flex',
        cfg.horizontalAlign === 'center'
          ? 'justify-center'
          : cfg.horizontalAlign === 'right'
          ? 'justify-end'
          : 'justify-start'
      )}
    >
      <div
        style={{
          borderRadius: `${cfg.borderRadiusPx}px`,
          ...(cfg.backgroundColor ? { backgroundColor: cfg.backgroundColor } : {}),
          ...(cfg.minHeightPx ? { minHeight: `${cfg.minHeightPx}px` } : {}),
          ...(cfg.maxHeightPx ? { maxHeight: `${cfg.maxHeightPx}px` } : {}),
          ...(cfg.maxWidthPx ? { maxWidth: `${cfg.maxWidthPx}px` } : {}),
        }}
        className={cn(
          'relative overflow-hidden border transition-all shadow-xs',
          frameBoxClass,
          defaultHeightClass,
          ASPECT_CLASS_MAP[cfg.aspectRatio] || '',
          cfg.borderStyle === 'none'
            ? 'border-transparent'
            : cfg.borderStyle === 'solid'
            ? theme === 'dark'
              ? 'border-zinc-600'
              : 'border-zinc-300'
            : theme === 'dark'
            ? 'border-zinc-800'
            : 'border-zinc-200',
          !showImg && !cfg.backgroundColor
            ? theme === 'dark'
              ? 'bg-gradient-to-br from-zinc-900 via-zinc-900 to-slate-950'
              : 'bg-gradient-to-br from-zinc-100 via-white to-slate-100'
            : !cfg.backgroundColor && 'bg-zinc-900'
        )}
      >
        {showImg ? (
          <img
            src={imgUrl!}
            alt={banner.title || 'Banner preview'}
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            style={{ objectPosition: FOCAL_TO_CSS[cfg.focalPoint] || 'center center' }}
            className={cn(
              'absolute inset-0 w-full h-full',
              cfg.objectFit === 'contain' ? 'object-contain p-2' : 'object-cover'
            )}
          />
        ) : (
          <div className="absolute inset-0 flex items-start justify-end p-2.5 opacity-25 pointer-events-none">
            <Layers
              className={cn(
                'w-7 h-7',
                theme === 'dark' ? 'text-slate-400' : 'text-slate-500'
              )}
            />
          </div>
        )}

        <div
          style={{ padding: `${cfg.paddingPx}px` }}
          className={cn(
            'relative z-10 w-full h-full flex flex-col',
            cfg.textPlacement === 'top'
              ? 'justify-start'
              : cfg.textPlacement === 'center'
              ? 'justify-center'
              : 'justify-end',
            cfg.textPlacement === 'right' || cfg.textAlign === 'right'
              ? 'items-end text-right'
              : cfg.textAlign === 'center'
              ? 'items-center text-center'
              : 'items-start text-left',
            showImg ? overlayClass : ''
          )}
        >
          {banner.badgeText && (
            <span
              className={cn(
                'inline-flex items-center px-2 py-0.5 rounded text-[9px] font-bold uppercase tracking-wider mb-1',
                showImg || theme === 'dark'
                  ? 'bg-cyan-400/20 text-cyan-200 border border-cyan-300/30'
                  : 'bg-cyan-600/10 text-cyan-700 border border-cyan-500/25'
              )}
            >
              {banner.badgeText}
            </span>
          )}
          {banner.subtitle && (
            <p
              className={cn(
                'text-[10px] font-bold uppercase tracking-wider line-clamp-1',
                showImg || theme === 'dark' ? 'text-cyan-300' : 'text-cyan-700'
              )}
            >
              {banner.subtitle}
            </p>
          )}
          <h4
            className={cn(
              'font-extrabold leading-snug line-clamp-2 mt-0.5',
              isStaticSlot ? 'text-xs sm:text-sm' : 'text-base sm:text-lg',
              showImg || theme === 'dark' ? 'text-white' : 'text-zinc-900'
            )}
          >
            {banner.title || 'Banner Heading'}
          </h4>
          {banner.promotionalDescription && (
            <p
              className={cn(
                'text-[11px] line-clamp-2 mt-0.5',
                showImg || theme === 'dark' ? 'text-zinc-200' : 'text-zinc-600'
              )}
            >
              {banner.promotionalDescription}
            </p>
          )}
          {(banner.ctaText || banner.secondaryCtaText) && (
            <div className="pt-1.5 flex flex-wrap gap-1.5">
              {banner.ctaText && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-400 text-slate-950 text-[10px] font-extrabold">
                  {banner.ctaText}
                  <ArrowRight className="w-3 h-3" />
                </span>
              )}
              {banner.secondaryCtaText && (
                <span
                  className={cn(
                    'inline-flex items-center px-2.5 py-1 rounded-lg text-[10px] font-bold border',
                    showImg || theme === 'dark'
                      ? 'bg-white/15 border-white/25 text-white'
                      : 'bg-zinc-900/10 border-zinc-400/40 text-zinc-900'
                  )}
                >
                  {banner.secondaryCtaText}
                </span>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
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

  const [activeTab, setActiveTab] = useState<'content' | 'media' | 'layout' | 'appearance'>('content');
  const [submittingMode, setSubmittingMode] = useState<'draft' | 'publish' | null>(null);
  const [uploadingTarget, setUploadingTarget] = useState<'desktop' | 'tablet' | 'mobile' | null>(null);
  const [libraryTarget, setLibraryTarget] = useState<'desktop' | 'tablet' | 'mobile' | null>(null);
  const [libraryAssets, setLibraryAssets] = useState<ShopMediaRecord[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);

  const [previewPreset, setPreviewPreset] = useState<PreviewPresetKey>('desktop');
  const [previewTheme, setPreviewTheme] = useState<'light' | 'dark'>('light');
  const [configScope, setConfigScope] = useState<'base' | ShopBannerDeviceViewport>('base');
  const [isDirty, setIsDirty] = useState(false);

  const desktopFileRef = useRef<HTMLInputElement | null>(null);
  const tabletFileRef = useRef<HTMLInputElement | null>(null);
  const mobileFileRef = useRef<HTMLInputElement | null>(null);

  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [badgeText, setBadgeText] = useState('');
  const [promotionalDescription, setPromotionalDescription] = useState('');
  const [placement, setPlacement] = useState<ShopBannerPlacement>('SHOP_HERO');
  const [categoryId, setCategoryId] = useState<string>('');
  const [displayOrder, setDisplayOrder] = useState<string>('1');
  const [status, setStatus] = useState<ShopBannerStatus>('ACTIVE');
  const [targetDevice, setTargetDevice] = useState<ShopBannerTargetDevice>('all');
  const [ctaText, setCtaText] = useState('');
  const [ctaUrl, setCtaUrl] = useState('');
  const [secondaryCtaText, setSecondaryCtaText] = useState('');
  const [secondaryCtaUrl, setSecondaryCtaUrl] = useState('');
  const [desktopImageUrl, setDesktopImageUrl] = useState('');
  const [tabletImageUrl, setTabletImageUrl] = useState('');
  const [mobileImageUrl, setMobileImageUrl] = useState('');
  const [startsAtLocal, setStartsAtLocal] = useState('');
  const [endsAtLocal, setEndsAtLocal] = useState('');

  const [staticSlotConfig, setStaticSlotConfig] = useState<ShopBannerLayoutConfig>({});
  const [deviceConfigs, setDeviceConfigs] = useState<ShopBannerDeviceConfigs>({});

  const initializedSessionKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open) {
      initializedSessionKeyRef.current = null;
      return;
    }

    const nextSessionKey = banner?.id
      ? `edit:${banner.id}`
      : `create:${defaultPlacement || 'SHOP_HERO'}`;
    if (initializedSessionKeyRef.current === nextSessionKey) {
      return;
    }
    initializedSessionKeyRef.current = nextSessionKey;

    setLibraryTarget(null);
    setActiveTab('content');
    setConfigScope('base');
    setPreviewPreset('desktop');
    setIsDirty(false);

    if (banner) {
      setTitle(banner.title || '');
      setSubtitle(banner.subtitle || '');
      setBadgeText(banner.badgeText || '');
      setPromotionalDescription(banner.promotionalDescription || '');
      setPlacement(banner.placement || 'SHOP_HERO');
      setCategoryId(banner.categoryId || '');
      setDisplayOrder(String(banner.displayOrder ?? 1));
      setStatus(banner.status || 'ACTIVE');
      setTargetDevice(banner.targetDevice || 'all');
      setCtaText(banner.ctaText || '');
      setCtaUrl(banner.ctaUrl || '');
      setSecondaryCtaText(banner.secondaryCtaText || '');
      setSecondaryCtaUrl(banner.secondaryCtaUrl || '');
      setDesktopImageUrl(banner.desktopImageUrl || '');
      setTabletImageUrl(banner.tabletImageUrl || '');
      setMobileImageUrl(banner.mobileImageUrl || '');
      setStartsAtLocal(toDatetimeLocalValue(banner.startsAt));
      setEndsAtLocal(toDatetimeLocalValue(banner.endsAt));
      setStaticSlotConfig(banner.staticSlotConfig ? { ...banner.staticSlotConfig } : {});
      setDeviceConfigs(banner.deviceConfigs ? { ...banner.deviceConfigs } : {});
    } else {
      const targetPlacement = defaultPlacement || 'SHOP_HERO';
      const preset = DEFAULT_SLOT_PRESETS[targetPlacement];
      setTitle(preset?.title || '');
      setSubtitle(preset?.subtitle || '');
      setBadgeText(preset?.badgeText || '');
      setPromotionalDescription('');
      setPlacement(targetPlacement);
      setCategoryId('');
      setDisplayOrder(
        targetPlacement === 'SHOP_STATIC_1'
          ? '1'
          : targetPlacement === 'SHOP_STATIC_2'
          ? '2'
          : targetPlacement === 'SHOP_STATIC_3'
          ? '3'
          : '1'
      );
      setStatus('ACTIVE');
      setTargetDevice('all');
      setCtaText(preset?.ctaText || 'Explore Services');
      setCtaUrl(preset?.ctaUrl || '/shop');
      setSecondaryCtaText('');
      setSecondaryCtaUrl('');
      setDesktopImageUrl('');
      setTabletImageUrl('');
      setMobileImageUrl('');
      setStartsAtLocal('');
      setEndsAtLocal('');
      setStaticSlotConfig({});
      setDeviceConfigs({});
    }
  }, [open, banner, defaultPlacement]);

  const markDirty = () => setIsDirty(true);

  const currentScopeConfig: ShopBannerLayoutConfig = useMemo(() => {
    if (configScope === 'base') return staticSlotConfig;
    return deviceConfigs[configScope] || {};
  }, [configScope, staticSlotConfig, deviceConfigs]);

  const updateScopedConfig = (patch: Partial<ShopBannerLayoutConfig>) => {
    markDirty();
    if (configScope === 'base') {
      setStaticSlotConfig((prev) => ({ ...prev, ...patch }));
    } else {
      setDeviceConfigs((prev) => ({
        ...prev,
        [configScope]: {
          ...(prev[configScope] || {}),
          ...patch,
        },
      }));
    }
  };

  const resetCurrentDeviceOverride = () => {
    if (configScope === 'base') return;
    markDirty();
    setDeviceConfigs((prev) => {
      const next = { ...prev };
      delete next[configScope];
      return next;
    });
  };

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
      markDirty();
      if (target === 'desktop') setDesktopImageUrl(media.url);
      else if (target === 'tablet') setTabletImageUrl(media.url);
      else setMobileImageUrl(media.url);
      toast.success(`${target.charAt(0).toUpperCase() + target.slice(1)} image uploaded to Media Library`);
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

  const isStaticSlot = isStaticSlotPlacement(placement);

  const dimensionValidationErrors = useMemo(() => {
    const errs: string[] = [];
    const checkScope = (label: string, cfg?: ShopBannerLayoutConfig) => {
      if (!cfg) return;
      if (
        cfg.minHeightPx !== undefined &&
        cfg.minHeightPx !== null &&
        cfg.maxHeightPx !== undefined &&
        cfg.maxHeightPx !== null &&
        cfg.maxHeightPx < cfg.minHeightPx
      ) {
        errs.push(`${label}: Max height cannot be less than min height.`);
      }
      if (cfg.backgroundColor && !sanitizeBannerCssColor(cfg.backgroundColor)) {
        errs.push(`${label}: Background color must be a valid #hex or rgb() value.`);
      }
    };
    checkScope('Base layout', staticSlotConfig);
    checkScope('Desktop override', deviceConfigs.desktop);
    checkScope('Tablet override', deviceConfigs.tablet);
    checkScope('Mobile override', deviceConfigs.mobile);
    return errs;
  }, [staticSlotConfig, deviceConfigs]);

  const handleSave = async (saveMode: 'draft' | 'publish') => {
    if (!title.trim()) {
      setActiveTab('content');
      toast.error('Banner title is required.');
      return;
    }

    const trimmedDesktop = desktopImageUrl.trim();
    if (
      !trimmedDesktop &&
      !isStaticSlot &&
      saveMode === 'publish' &&
      !sanitizeBannerCssColor(staticSlotConfig.backgroundColor)
    ) {
      setActiveTab('media');
      toast.error('Main Hero banners require either an image or a background color before publishing.');
      return;
    }

    const trimmedCtaUrl = ctaUrl.trim();
    if (trimmedCtaUrl && !sanitizeShopCtaUrl(trimmedCtaUrl)) {
      setActiveTab('content');
      toast.error('Primary CTA destination must start with / or https://');
      return;
    }

    const trimmedSecondaryUrl = secondaryCtaUrl.trim();
    if (trimmedSecondaryUrl && !sanitizeShopCtaUrl(trimmedSecondaryUrl)) {
      setActiveTab('content');
      toast.error('Secondary CTA destination must start with / or https://');
      return;
    }

    if (startsAtLocal && endsAtLocal) {
      const startMs = new Date(startsAtLocal).getTime();
      const endMs = new Date(endsAtLocal).getTime();
      if (!Number.isNaN(startMs) && !Number.isNaN(endMs) && endMs < startMs) {
        setActiveTab('content');
        toast.error('Schedule end date/time cannot be earlier than start date/time.');
        return;
      }
    }

    if (dimensionValidationErrors.length > 0) {
      setActiveTab('appearance');
      toast.error(dimensionValidationErrors[0]);
      return;
    }

    const selectedCategory = categories.find((c) => c.id === categoryId);

    setSubmittingMode(saveMode);
    try {
      const cleanBaseCfg = normalizeBannerLayoutConfig(staticSlotConfig);
      const cleanDeviceCfgs: ShopBannerDeviceConfigs = {};
      for (const dev of ['desktop', 'tablet', 'mobile'] as const) {
        if (deviceConfigs[dev]) {
          const norm = normalizeBannerLayoutConfig(deviceConfigs[dev]);
          if (Object.keys(norm).length > 0) {
            cleanDeviceCfgs[dev] = norm;
          }
        }
      }

      const payload = {
        title: title.trim(),
        subtitle: subtitle.trim() || null,
        badgeText: badgeText.trim() || null,
        promotionalDescription: promotionalDescription.trim() || null,
        desktopImageUrl: trimmedDesktop,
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
        targetDevice,
        staticSlotConfig: Object.keys(cleanBaseCfg).length > 0 ? cleanBaseCfg : null,
        deviceConfigs: Object.keys(cleanDeviceCfgs).length > 0 ? cleanDeviceCfgs : null,
        startsAt: startsAtLocal ? new Date(startsAtLocal).toISOString() : null,
        endsAt: endsAtLocal ? new Date(endsAtLocal).toISOString() : null,
        saveMode,
      };

      const res =
        isEditing && banner
          ? await api.put<{ banner?: ShopBannerRecord } & ShopBannerRecord>(
              `/shop/banners/${banner.id}`,
              payload
            )
          : await api.post<{ banner?: ShopBannerRecord } & ShopBannerRecord>(
              '/shop/banners',
              payload
            );

      const saved = (res.banner || res) as ShopBannerRecord;
      toast.success(
        saveMode === 'draft'
          ? 'Draft saved (live /shop unchanged until published)'
          : isEditing
          ? 'Banner saved & published live'
          : 'Banner created & published live'
      );
      setIsDirty(false);
      onSaved(saved);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save banner');
    } finally {
      setSubmittingMode(null);
    }
  };

  const livePreviewDraftBanner = useMemo(
    () => ({
      title,
      subtitle,
      badgeText,
      promotionalDescription,
      desktopImageUrl,
      tabletImageUrl: tabletImageUrl || null,
      mobileImageUrl: mobileImageUrl || null,
      ctaText: ctaText || null,
      secondaryCtaText: secondaryCtaText || null,
      placement,
      displayOrder: Number(displayOrder) || 1,
      targetDevice,
      staticSlotConfig,
      deviceConfigs,
    }),
    [
      title,
      subtitle,
      badgeText,
      promotionalDescription,
      desktopImageUrl,
      tabletImageUrl,
      mobileImageUrl,
      ctaText,
      secondaryCtaText,
      placement,
      displayOrder,
      targetDevice,
      staticSlotConfig,
      deviceConfigs,
    ]
  );

  const handleCloseAttempt = (nextOpen: boolean) => {
    if (!nextOpen && isDirty && submittingMode === null) {
      onOpenChange(false);
      return;
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleCloseAttempt}>
      <DialogContent className="w-[calc(100vw-20px)] max-w-5xl max-h-[92dvh] flex flex-col p-0 overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[var(--modal-surface)]">
        <DialogHeader className="px-5 py-3.5 border-b border-[var(--border-default)] bg-[var(--surface-secondary)] shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
            <div>
              <DialogTitle className="text-base sm:text-lg font-extrabold text-[var(--text-primary)] flex items-center gap-2">
                <span>{isEditing ? `Edit Banner · ${banner?.title}` : 'Create Storefront Banner'}</span>
                {isDirty && (
                  <Badge className="bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/40 text-[10px]">
                    Unsaved changes
                  </Badge>
                )}
                {banner?.hasUnpublishedChanges && (
                  <Badge className="bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/40 text-[10px]">
                    Draft pending publish
                  </Badge>
                )}
              </DialogTitle>
              <DialogDescription className="text-xs text-[var(--text-muted)]">
                Configure responsive images, layout positioning, per-device visibility, appearance styling, and CTAs. Save as Draft to preview safely or Publish Live immediately.
              </DialogDescription>
            </div>
          </div>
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

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-5">
          {/* Interactive Multi-Device Live Banner Preview */}
          <div
            className={cn(
              'rounded-2xl border p-3.5 space-y-3 transition-colors',
              previewTheme === 'dark'
                ? 'border-slate-800 bg-slate-950 text-white'
                : 'border-zinc-200 bg-zinc-50 text-zinc-900'
            )}
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-bold">
                <ImageIcon className="w-3.5 h-3.5 text-cyan-500" />
                <span>Live Banner Preview</span>
                <span className="text-[11px] font-medium opacity-70">
                  · {SHOP_BANNER_PLACEMENT_LABELS[placement]}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPreviewTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
                  className={cn(
                    'inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer',
                    previewTheme === 'dark'
                      ? 'bg-slate-900 border-slate-700 text-slate-200'
                      : 'bg-white border-zinc-300 text-zinc-800'
                  )}
                >
                  {previewTheme === 'dark' ? (
                    <>
                      <Moon className="w-3 h-3 text-cyan-400" />
                      <span>Dark</span>
                    </>
                  ) : (
                    <>
                      <Sun className="w-3 h-3 text-amber-500" />
                      <span>Light</span>
                    </>
                  )}
                </button>

                <div
                  className={cn(
                    'inline-flex items-center gap-1 p-1 rounded-xl border',
                    previewTheme === 'dark'
                      ? 'bg-slate-900 border-slate-800'
                      : 'bg-white border-zinc-200'
                  )}
                >
                  {PREVIEW_PRESETS.map((p) => {
                    const Icon = p.icon;
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => setPreviewPreset(p.key)}
                        className={cn(
                          'flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer',
                          previewPreset === p.key
                            ? 'bg-cyan-500 text-slate-950'
                            : previewTheme === 'dark'
                            ? 'text-slate-300 hover:text-white'
                            : 'text-zinc-600 hover:text-zinc-900'
                        )}
                      >
                        <Icon className="w-3 h-3" />
                        <span>{p.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="py-1">
              <ShopBannerLivePreviewCard
                banner={livePreviewDraftBanner}
                preset={previewPreset}
                theme={previewTheme}
              />
            </div>
          </div>

          {/* Section Navigation Tabs */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-default)] pb-2">
            {[
              { id: 'content' as const, label: 'Content & CTAs', icon: FileText },
              { id: 'media' as const, label: 'Images & Media', icon: Images },
              { id: 'layout' as const, label: 'Positioning & Devices', icon: LayoutTemplate },
              { id: 'appearance' as const, label: 'Dimensions & Styling', icon: Palette },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer',
                    activeTab === tab.id
                      ? 'bg-[var(--accent-primary)] text-white shadow-2xs'
                      : 'text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)]'
                  )}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* TAB 1: CONTENT & CTAs */}
          {activeTab === 'content' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="banner-title" className="text-xs font-bold">
                  Banner Heading <span className="text-rose-500">*</span>
                </Label>
                <Input
                  id="banner-title"
                  value={title}
                  onChange={(e) => {
                    markDirty();
                    setTitle(e.target.value);
                  }}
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
                  onChange={(e) => {
                    markDirty();
                    setSubtitle(e.target.value);
                  }}
                  placeholder="e.g. APPLE SPECIALIST"
                  className="h-10 rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="banner-badge" className="text-xs font-bold">
                  Badge / Tag Pill (Optional)
                </Label>
                <Input
                  id="banner-badge"
                  value={badgeText}
                  onChange={(e) => {
                    markDirty();
                    setBadgeText(e.target.value);
                  }}
                  placeholder="e.g. Featured Lab, OEM Grade"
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
                  onChange={(e) => {
                    markDirty();
                    setPlacement(e.target.value as ShopBannerPlacement);
                  }}
                  className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium text-[var(--text-primary)]"
                >
                  {(Object.keys(SHOP_BANNER_PLACEMENT_LABELS) as ShopBannerPlacement[]).map((key) => (
                    <option key={key} value={key}>
                      {SHOP_BANNER_PLACEMENT_LABELS[key]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="banner-category" className="text-xs font-bold">
                  Linked Category {placement === 'CATEGORY_PROMO' ? '(Recommended)' : '(Optional)'}
                </Label>
                <select
                  id="banner-category"
                  value={categoryId}
                  onChange={(e) => {
                    markDirty();
                    setCategoryId(e.target.value);
                  }}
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

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="banner-desc" className="text-xs font-bold">
                  Short Description (Optional)
                </Label>
                <Textarea
                  id="banner-desc"
                  value={promotionalDescription}
                  onChange={(e) => {
                    markDirty();
                    setPromotionalDescription(e.target.value);
                  }}
                  placeholder="Concise highlight about repair standards, device coverage, or component grade."
                  rows={2}
                  className="rounded-xl text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="banner-order" className="text-xs font-bold">
                  Display Order
                </Label>
                <Input
                  id="banner-order"
                  type="number"
                  min={1}
                  value={displayOrder}
                  onChange={(e) => {
                    markDirty();
                    setDisplayOrder(e.target.value);
                  }}
                  className="h-10 rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="banner-status" className="text-xs font-bold">
                  Availability Status
                </Label>
                <select
                  id="banner-status"
                  value={status}
                  onChange={(e) => {
                    markDirty();
                    setStatus(e.target.value as ShopBannerStatus);
                  }}
                  className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium text-[var(--text-primary)]"
                >
                  <option value="ACTIVE">Active (Shown when published &amp; in schedule)</option>
                  <option value="INACTIVE">Inactive (Hidden)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="banner-cta-text" className="text-xs font-bold">
                  Primary Button / CTA Text
                </Label>
                <Input
                  id="banner-cta-text"
                  value={ctaText}
                  onChange={(e) => {
                    markDirty();
                    setCtaText(e.target.value);
                  }}
                  placeholder="e.g. Explore iPhones"
                  className="h-10 rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="banner-cta-url" className="text-xs font-bold">
                  Primary Destination URL
                </Label>
                <Input
                  id="banner-cta-url"
                  value={ctaUrl}
                  onChange={(e) => {
                    markDirty();
                    setCtaUrl(e.target.value);
                  }}
                  placeholder="/shop?device=iphones or https://..."
                  className="h-10 rounded-xl"
                />
                {ctaUrl.trim() && !sanitizeShopCtaUrl(ctaUrl) && (
                  <p className="text-[11px] text-rose-500 flex items-center gap-1">
                    <AlertCircle className="w-3 h-3 shrink-0" />
                    Must start with / or https://
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="banner-secondary-cta-text" className="text-xs font-bold">
                  Secondary Button Text (Optional)
                </Label>
                <Input
                  id="banner-secondary-cta-text"
                  value={secondaryCtaText}
                  onChange={(e) => {
                    markDirty();
                    setSecondaryCtaText(e.target.value);
                  }}
                  placeholder="e.g. Track Repair"
                  className="h-10 rounded-xl"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="banner-secondary-cta-url" className="text-xs font-bold">
                  Secondary Destination URL
                </Label>
                <Input
                  id="banner-secondary-cta-url"
                  value={secondaryCtaUrl}
                  onChange={(e) => {
                    markDirty();
                    setSecondaryCtaUrl(e.target.value);
                  }}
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

              <div className="space-y-1.5">
                <Label htmlFor="banner-starts" className="text-xs font-bold flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                  Schedule Start (Optional)
                </Label>
                <Input
                  id="banner-starts"
                  type="datetime-local"
                  value={startsAtLocal}
                  onChange={(e) => {
                    markDirty();
                    setStartsAtLocal(e.target.value);
                  }}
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
                  onChange={(e) => {
                    markDirty();
                    setEndsAtLocal(e.target.value);
                  }}
                  className="h-10 rounded-xl text-xs"
                />
              </div>
            </div>
          )}

          {/* TAB 2: IMAGES & MEDIA */}
          {activeTab === 'media' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[
                  {
                    key: 'desktop' as const,
                    label: 'Desktop Image',
                    hint: 'Recommended 16:9 or 21:9 (Windows / Desktop >= 1280px). Leave blank for neutral styled card.',
                    icon: Monitor,
                    value: desktopImageUrl,
                    setter: setDesktopImageUrl,
                    fileRef: desktopFileRef,
                    badge: 'Desktop',
                  },
                  {
                    key: 'tablet' as const,
                    label: 'Tablet Image',
                    hint: 'Optional iPad/tablet image (768px–1279px). Falls back to Desktop image when blank.',
                    icon: Tablet,
                    value: tabletImageUrl,
                    setter: setTabletImageUrl,
                    fileRef: tabletFileRef,
                    badge: 'Tablet',
                  },
                  {
                    key: 'mobile' as const,
                    label: 'Mobile Image',
                    hint: 'Optional phone crop (<768px Android & iPhone). Falls back to Tablet/Desktop when blank.',
                    icon: Smartphone,
                    value: mobileImageUrl,
                    setter: setMobileImageUrl,
                    fileRef: mobileFileRef,
                    badge: 'Mobile',
                  },
                ].map((slot) => {
                  const Icon = slot.icon;
                  return (
                    <div
                      key={slot.key}
                      className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5 space-y-2.5 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <Label className="text-xs font-bold flex items-center gap-1.5">
                            <Icon className="w-3.5 h-3.5 text-[var(--accent-primary)]" />
                            {slot.label}
                          </Label>
                          <Badge variant="outline" className="text-[10px] font-bold">
                            {slot.badge}
                          </Badge>
                        </div>

                        <div className="relative h-24 rounded-xl overflow-hidden border border-[var(--border-default)] bg-[var(--surface-primary)] flex items-center justify-center">
                          <SafeImage
                            src={slot.value}
                            optimize={{ width: 420 }}
                            alt={`${slot.label} thumbnail`}
                            className="w-full h-full object-cover"
                            fallback={
                              <div className="text-center px-3 text-[10px] text-[var(--text-muted)]">
                                {slot.value
                                  ? 'Image preview unavailable'
                                  : slot.key === 'desktop'
                                  ? 'No image (neutral container fallback)'
                                  : 'Using fallback image'}
                              </div>
                            }
                          />
                        </div>

                        <p className="text-[11px] text-[var(--text-muted)] leading-snug">
                          {slot.hint}
                        </p>

                        <Input
                          value={slot.value}
                          onChange={(e) => {
                            markDirty();
                            slot.setter(e.target.value);
                          }}
                          placeholder="Upload or select from Media Library"
                          className="h-9 rounded-xl text-xs bg-[var(--surface-primary)]"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={uploadingTarget === slot.key}
                          onClick={() => slot.fileRef.current?.click()}
                          className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                        >
                          {uploadingTarget === slot.key ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          Upload
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => openLibraryPicker(slot.key)}
                          className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                        >
                          <Images className="w-3.5 h-3.5" />
                          Library
                        </Button>
                        {slot.value && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              markDirty();
                              slot.setter('');
                            }}
                            className="h-8 rounded-xl text-xs font-bold gap-1 text-rose-500 hover:text-rose-600 cursor-pointer ml-auto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Remove
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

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
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-h-52 overflow-y-auto pr-1">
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
                              markDirty();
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
                            <div className="aspect-video bg-zinc-900 flex items-center justify-center">
                              <SafeImage
                                src={asset.url}
                                optimize={{ width: 320 }}
                                alt={asset.altText || asset.fileName || 'Shop asset'}
                                className="w-full h-full object-cover"
                                fallback={<Images className="w-5 h-5 text-slate-500" />}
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
            </div>
          )}

          {/* Scope Selector shared across Layout & Appearance tabs */}
          {(activeTab === 'layout' || activeTab === 'appearance') && (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[var(--text-primary)]">
                  <Sliders className="w-4 h-4 text-[var(--accent-primary)]" />
                  <span>Editing Scope:</span>
                  <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-[var(--surface-primary)] border border-[var(--border-default)]">
                    {(
                      [
                        { id: 'base' as const, label: 'All Devices (Base)' },
                        { id: 'desktop' as const, label: 'Desktop Override' },
                        { id: 'tablet' as const, label: 'Tablet Override' },
                        { id: 'mobile' as const, label: 'Mobile Override' },
                      ] as const
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => setConfigScope(s.id)}
                        className={cn(
                          'px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer',
                          configScope === s.id
                            ? 'bg-[var(--accent-primary)] text-white'
                            : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        )}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>
                {configScope !== 'base' && deviceConfigs[configScope] && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={resetCurrentDeviceOverride}
                    className="h-7 px-2 text-[11px] text-rose-500 cursor-pointer"
                  >
                    Clear {configScope} overrides
                  </Button>
                )}
              </div>

              {activeTab === 'layout' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Banner Target Device</Label>
                    <select
                      value={targetDevice}
                      onChange={(e) => {
                        markDirty();
                        setTargetDevice(e.target.value as ShopBannerTargetDevice);
                      }}
                      className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                    >
                      <option value="all">All Devices (Responsive)</option>
                      <option value="desktop">Desktop Only (&gt;=1280px)</option>
                      <option value="tablet">Tablet Only (768px–1279px)</option>
                      <option value="mobile">Mobile Only (&lt;768px)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">
                      Visibility ({configScope === 'base' ? 'Default' : configScope})
                    </Label>
                    <select
                      value={
                        currentScopeConfig.visible === undefined
                          ? 'inherit'
                          : currentScopeConfig.visible
                          ? 'true'
                          : 'false'
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        updateScopedConfig({
                          visible: val === 'inherit' ? undefined : val === 'true',
                        });
                      }}
                      className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                    >
                      <option value="inherit">
                        {configScope === 'base' ? 'Visible (Default)' : 'Inherit Base Visibility'}
                      </option>
                      <option value="true">Visible</option>
                      <option value="false">Hidden on this screen size</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Static Slot Position</Label>
                    <select
                      value={currentScopeConfig.slotPosition ?? ''}
                      onChange={(e) => {
                        const v = e.target.value ? (Number(e.target.value) as 1 | 2 | 3) : null;
                        updateScopedConfig({ slotPosition: v });
                      }}
                      className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                    >
                      <option value="">Auto (Follow Placement)</option>
                      <option value="1">Slot 1 (Top / Left Card)</option>
                      <option value="2">Slot 2 (Middle Card)</option>
                      <option value="3">Slot 3 (Bottom / Right Card)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Grid Column Span</Label>
                    <select
                      value={currentScopeConfig.gridColSpan ?? ''}
                      onChange={(e) =>
                        updateScopedConfig({
                          gridColSpan: e.target.value
                            ? (Number(e.target.value) as 1 | 2 | 3)
                            : null,
                        })
                      }
                      className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                    >
                      <option value="">Auto Responsive Span</option>
                      <option value="1">1 Column</option>
                      <option value="2">2 Columns (Wide Mobile/Tablet)</option>
                      <option value="3">3 Columns (Full Tablet Row)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Horizontal Alignment</Label>
                    <select
                      value={currentScopeConfig.horizontalAlign || ''}
                      onChange={(e) =>
                        updateScopedConfig({
                          horizontalAlign: (e.target.value || undefined) as
                            | ShopBannerHorizontalAlign
                            | undefined,
                        })
                      }
                      className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                    >
                      <option value="">Left (Default)</option>
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Image Focal Point</Label>
                    <select
                      value={currentScopeConfig.focalPoint || ''}
                      onChange={(e) =>
                        updateScopedConfig({
                          focalPoint: (e.target.value || undefined) as
                            | ShopBannerFocalPoint
                            | undefined,
                        })
                      }
                      className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                    >
                      <option value="">Center (Default)</option>
                      <option value="center">Center</option>
                      <option value="top">Top</option>
                      <option value="bottom">Bottom</option>
                      <option value="left">Left</option>
                      <option value="right">Right</option>
                      <option value="top-left">Top Left</option>
                      <option value="top-right">Top Right</option>
                      <option value="bottom-left">Bottom Left</option>
                      <option value="bottom-right">Bottom Right</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Text Placement</Label>
                    <select
                      value={currentScopeConfig.textPlacement || ''}
                      onChange={(e) =>
                        updateScopedConfig({
                          textPlacement: (e.target.value || undefined) as
                            | ShopBannerTextPlacement
                            | undefined,
                        })
                      }
                      className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                    >
                      <option value="">Bottom (Default)</option>
                      <option value="bottom">Bottom</option>
                      <option value="center">Center</option>
                      <option value="top">Top</option>
                      <option value="left">Left</option>
                      <option value="right">Right</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-bold">Text Alignment</Label>
                    <select
                      value={currentScopeConfig.textAlign || ''}
                      onChange={(e) =>
                        updateScopedConfig({
                          textAlign: (e.target.value || undefined) as
                            | ShopBannerHorizontalAlign
                            | undefined,
                        })
                      }
                      className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                    >
                      <option value="">Left (Default)</option>
                      <option value="left">Left</option>
                      <option value="center">Center</option>
                      <option value="right">Right</option>
                    </select>
                  </div>
                </div>
              )}

              {activeTab === 'appearance' && (
                <div className="space-y-4">
                  {dimensionValidationErrors.length > 0 && (
                    <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-600 dark:text-rose-300 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{dimensionValidationErrors[0]}</span>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Aspect Ratio</Label>
                      <select
                        value={currentScopeConfig.aspectRatio || ''}
                        onChange={(e) =>
                          updateScopedConfig({
                            aspectRatio: (e.target.value || undefined) as
                              | ShopBannerAspectRatio
                              | undefined,
                          })
                        }
                        className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                      >
                        <option value="">Auto Responsive</option>
                        <option value="21/9">21:9 (Ultra-Wide)</option>
                        <option value="16/9">16:9 (Widescreen)</option>
                        <option value="16/10">16:10 (Balanced)</option>
                        <option value="3/2">3:2 (Standard)</option>
                        <option value="4/3">4:3 (Compact)</option>
                        <option value="1/1">1:1 (Square)</option>
                        <option value="4/5">4:5 (Portrait)</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Image Object Fit</Label>
                      <select
                        value={currentScopeConfig.objectFit || ''}
                        onChange={(e) =>
                          updateScopedConfig({
                            objectFit: (e.target.value || undefined) as 'cover' | 'contain' | undefined,
                          })
                        }
                        className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                      >
                        <option value="">Cover (Default)</option>
                        <option value="cover">Cover (Fill frame cleanly)</option>
                        <option value="contain">Contain (Show full image uncropped)</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Overlay Intensity</Label>
                      <select
                        value={currentScopeConfig.overlayIntensity || ''}
                        onChange={(e) =>
                          updateScopedConfig({
                            overlayIntensity: (e.target.value || undefined) as
                              | ShopBannerOverlayIntensity
                              | undefined,
                          })
                        }
                        className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                      >
                        <option value="">Medium (Default)</option>
                        <option value="none">None</option>
                        <option value="light">Light Scrim</option>
                        <option value="medium">Medium Scrim</option>
                        <option value="dark">Dark Scrim</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Min Height (px · 72–600)</Label>
                      <Input
                        type="number"
                        min={72}
                        max={600}
                        value={currentScopeConfig.minHeightPx ?? ''}
                        onChange={(e) =>
                          updateScopedConfig({
                            minHeightPx:
                              e.target.value === ''
                                ? null
                                : clampBannerDimension(e.target.value, 72, 600),
                          })
                        }
                        placeholder="Auto"
                        className="h-10 rounded-xl text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Max Height (px · 84–800)</Label>
                      <Input
                        type="number"
                        min={84}
                        max={800}
                        value={currentScopeConfig.maxHeightPx ?? ''}
                        onChange={(e) =>
                          updateScopedConfig({
                            maxHeightPx:
                              e.target.value === ''
                                ? null
                                : clampBannerDimension(e.target.value, 84, 800),
                          })
                        }
                        placeholder="Auto"
                        className="h-10 rounded-xl text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Max Width (px · 140–1600)</Label>
                      <Input
                        type="number"
                        min={140}
                        max={1600}
                        value={currentScopeConfig.maxWidthPx ?? ''}
                        onChange={(e) =>
                          updateScopedConfig({
                            maxWidthPx:
                              e.target.value === ''
                                ? null
                                : clampBannerDimension(e.target.value, 140, 1600),
                          })
                        }
                        placeholder="Full container width"
                        className="h-10 rounded-xl text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Border Radius (px · 0–40)</Label>
                      <Input
                        type="number"
                        min={0}
                        max={40}
                        value={currentScopeConfig.borderRadiusPx ?? ''}
                        onChange={(e) =>
                          updateScopedConfig({
                            borderRadiusPx:
                              e.target.value === ''
                                ? null
                                : clampBannerDimension(e.target.value, 0, 40),
                          })
                        }
                        placeholder="16"
                        className="h-10 rounded-xl text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Inner Padding (px · 0–40)</Label>
                      <Input
                        type="number"
                        min={0}
                        max={40}
                        value={currentScopeConfig.paddingPx ?? ''}
                        onChange={(e) =>
                          updateScopedConfig({
                            paddingPx:
                              e.target.value === ''
                                ? null
                                : clampBannerDimension(e.target.value, 0, 40),
                          })
                        }
                        placeholder="14"
                        className="h-10 rounded-xl text-xs"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-bold">Border Style</Label>
                      <select
                        value={currentScopeConfig.borderStyle || ''}
                        onChange={(e) =>
                          updateScopedConfig({
                            borderStyle: (e.target.value || undefined) as
                              | ShopBannerBorderStyle
                              | undefined,
                          })
                        }
                        className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium"
                      >
                        <option value="">Subtle (Default)</option>
                        <option value="subtle">Subtle Border</option>
                        <option value="solid">Solid Contrast Border</option>
                        <option value="none">No Border</option>
                      </select>
                    </div>

                    <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                      <Label className="text-xs font-bold">Container Background Color (Fallback / Letterbox)</Label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="color"
                          aria-label="Pick container background color"
                          value={
                            currentScopeConfig.backgroundColor &&
                            /^#[0-9a-fA-F]{6}$/.test(currentScopeConfig.backgroundColor)
                              ? currentScopeConfig.backgroundColor
                              : '#0f172a'
                          }
                          onChange={(e) =>
                            updateScopedConfig({ backgroundColor: e.target.value })
                          }
                          className="h-10 w-12 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-1 cursor-pointer"
                        />
                        <Input
                          value={currentScopeConfig.backgroundColor || ''}
                          onChange={(e) =>
                            updateScopedConfig({ backgroundColor: e.target.value || null })
                          }
                          placeholder="#0f172a or transparent"
                          className="h-10 rounded-xl text-xs max-w-[200px]"
                        />
                        {currentScopeConfig.backgroundColor && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => updateScopedConfig({ backgroundColor: null })}
                            className="h-9 text-xs text-[var(--text-muted)] cursor-pointer"
                          >
                            Reset to Theme Neutral
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          <DialogFooter className="pt-3 border-t border-[var(--border-default)] flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleCloseAttempt(false)}
              className="rounded-xl h-10 px-4 text-xs font-bold cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={submittingMode !== null}
              onClick={() => handleSave('draft')}
              className="rounded-xl h-10 px-4 text-xs font-bold gap-1.5 cursor-pointer"
            >
              {submittingMode === 'draft' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              Save Draft
            </Button>
            <Button
              type="button"
              variant="accent"
              disabled={submittingMode !== null}
              onClick={() => handleSave('publish')}
              className="rounded-xl h-10 px-5 text-xs font-bold gap-1.5 cursor-pointer"
            >
              {submittingMode === 'publish' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Send className="w-4 h-4" />
              )}
              {isEditing ? 'Save & Publish Live' : 'Create & Publish'}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
