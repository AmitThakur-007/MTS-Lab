import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { PromotionalBannerSlideshow } from '@/components/slideshow/PromotionalBannerSlideshow';
import {
  formatKathmanduDateTimeLabel,
  PromotionalBannerRecord,
  SlideshowTimingSettings,
} from '@/types/promotionalBanner';
import { cn } from '@/lib/utils';
import { Laptop, Monitor, Moon, Smartphone, Sun, Tablet } from 'lucide-react';

export interface BannerLivePreviewModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  banners: PromotionalBannerRecord[];
  settings: SlideshowTimingSettings;
  mode: 'single' | 'carousel';
  initialDevice?: 'desktop' | 'tablet' | 'mobile';
}

export function BannerLivePreviewModal({
  open,
  onOpenChange,
  banners,
  settings,
  mode,
  initialDevice = 'desktop',
}: BannerLivePreviewModalProps) {
  const [device, setDevice] = useState<'desktop' | 'tablet' | 'mobile'>(initialDevice);
  const [themeMode, setThemeMode] = useState<'light' | 'dark'>('dark');

  const targetBanner = banners[0];

  const previewFrameWidth =
    device === 'desktop'
      ? 'w-full max-w-[1160px]'
      : device === 'tablet'
      ? 'w-full max-w-[768px]'
      : 'w-full max-w-[375px]';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-6xl w-[96vw] max-h-[92vh] overflow-y-auto p-0 rounded-2xl border border-[var(--border-default)] bg-[var(--modal-surface)]">
        <DialogHeader className="p-4 sm:p-5 pr-12 border-b border-[var(--border-default)] bg-[var(--surface-secondary)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <DialogTitle className="text-base sm:text-lg font-extrabold text-[var(--text-primary)] truncate">
              {mode === 'single' && targetBanner
                ? `Preview — ${targetBanner.title}`
                : `Slideshow Preview (${banners.length} banner${
                    banners.length === 1 ? '' : 's'
                  })`}
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--text-secondary)]">
              Preview desktop, tablet, and smartphone layouts across light and dark modes.
            </DialogDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex flex-wrap items-center rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-1 gap-0.5">
              <Button
                type="button"
                variant={device === 'desktop' ? 'accent' : 'ghost'}
                size="sm"
                onClick={() => setDevice('desktop')}
                className="h-8 px-2 sm:px-2.5 rounded-lg text-xs font-semibold gap-1.5 cursor-pointer"
              >
                <Monitor className="h-3.5 w-3.5" />
                <span>Desktop</span>
              </Button>
              <Button
                type="button"
                variant={device === 'tablet' ? 'accent' : 'ghost'}
                size="sm"
                onClick={() => setDevice('tablet')}
                className="h-8 px-2 sm:px-2.5 rounded-lg text-xs font-semibold gap-1.5 cursor-pointer"
              >
                <Tablet className="h-3.5 w-3.5" />
                <span>Tablet</span>
              </Button>
              <Button
                type="button"
                variant={device === 'mobile' ? 'accent' : 'ghost'}
                size="sm"
                onClick={() => setDevice('mobile')}
                className="h-8 px-2 sm:px-2.5 rounded-lg text-xs font-semibold gap-1.5 cursor-pointer"
              >
                <Smartphone className="h-3.5 w-3.5" />
                <span>Mobile</span>
              </Button>
            </div>

            <div className="inline-flex rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-1">
              <Button
                type="button"
                variant={themeMode === 'light' ? 'accent' : 'ghost'}
                size="sm"
                onClick={() => setThemeMode('light')}
                className="h-8 px-2.5 rounded-lg text-xs font-semibold gap-1 cursor-pointer"
              >
                <Sun className="h-3.5 w-3.5" />
                Light
              </Button>
              <Button
                type="button"
                variant={themeMode === 'dark' ? 'accent' : 'ghost'}
                size="sm"
                onClick={() => setThemeMode('dark')}
                className="h-8 px-2.5 rounded-lg text-xs font-semibold gap-1 cursor-pointer"
              >
                <Moon className="h-3.5 w-3.5" />
                Dark
              </Button>
            </div>
          </div>
        </DialogHeader>

        <div
          className={cn(
            'p-4 sm:p-6 transition-colors min-h-[360px] flex flex-col items-center justify-center gap-4',
            themeMode === 'dark' ? 'bg-[var(--brand-fill)] text-[var(--on-brand)]' : 'bg-[var(--raised)] text-[var(--ink)]'
          )}
        >
          <div className={cn('mx-auto transition-all duration-200', previewFrameWidth)}>
            <PromotionalBannerSlideshow
              banners={banners}
              settings={settings}
              forcedViewport={device}
              forcedTheme={themeMode}
            />
          </div>

          {targetBanner && (
            <div
              className={cn(
                'w-full max-w-4xl rounded-xl border p-3.5 text-xs flex flex-wrap items-center justify-between gap-2',
                themeMode === 'dark'
                  ? 'border-white/10 bg-slate-900/70 text-[var(--ink-3)]'
                  : 'border-[var(--line)] bg-[var(--surface)] text-[var(--ink-2)]'
              )}
            >
              <div className="flex flex-wrap items-center gap-3">
                <span className="inline-flex items-center gap-1 font-semibold">
                  <Laptop className="h-3.5 w-3.5" />
                  Fit ({device === 'mobile' ? 'Mobile' : 'Desktop'}):{' '}
                  {device === 'mobile'
                    ? `${targetBanner.mobileConfig.objectFit} (${targetBanner.mobileConfig.aspectRatio})`
                    : `${targetBanner.desktopConfig.objectFit} (${targetBanner.desktopConfig.aspectRatio})`}
                </span>
                {device === 'mobile' && !targetBanner.mobileImageUrl && (
                  <span className="text-[var(--warn)] font-semibold">
                    No separate smartphone image uploaded — displaying desktop image fallback.
                  </span>
                )}
              </div>
              <span className="text-[11px]">
                Schedule: {formatKathmanduDateTimeLabel(targetBanner.scheduleStartAt)} →{' '}
                {formatKathmanduDateTimeLabel(targetBanner.scheduleEndAt)}
              </span>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
