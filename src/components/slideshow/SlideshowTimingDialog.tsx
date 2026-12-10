import React, { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { api } from '@/services/api';
import { toast } from 'sonner';
import {
  SLIDESHOW_DURATION_PRESETS,
  SlideshowTimingSettings,
  SlideshowTransitionStyle,
} from '@/types/promotionalBanner';
import { cn } from '@/lib/utils';
import { Clock, Loader2, PlayCircle, SlidersHorizontal } from 'lucide-react';

export interface SlideshowTimingDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: SlideshowTimingSettings;
  onSaved: (next: SlideshowTimingSettings) => void;
}

export function SlideshowTimingDialog({
  open,
  onOpenChange,
  settings,
  onSaved,
}: SlideshowTimingDialogProps) {
  const [form, setForm] = useState<SlideshowTimingSettings>(settings);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setForm(settings);
    }
  }, [open, settings]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.slideDurationSeconds < 1 || form.slideDurationSeconds > 120) {
      toast.error('Slide duration must be between 1 and 120 seconds.');
      return;
    }

    setSaving(true);
    try {
      const res = await api.put<{ settings: SlideshowTimingSettings }>(
        '/admin/slides-cms/settings',
        form
      );
      const updated = res.settings || form;
      toast.success('Slideshow playback & timing controls saved');
      onSaved(updated);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update slideshow settings');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl w-[95vw] max-h-[90vh] overflow-y-auto p-0 rounded-2xl border border-[var(--border-default)] bg-[var(--modal-surface)]">
        <DialogHeader className="p-4 sm:p-5 pr-12 border-b border-[var(--border-default)] bg-[var(--surface-secondary)]">
          <DialogTitle className="text-base sm:text-lg font-extrabold text-[var(--text-primary)] flex items-center gap-2">
            <Clock className="h-5 w-5 text-[var(--accent-primary)] shrink-0" />
            <span>Slideshow Timing &amp; Playback</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-[var(--text-secondary)]">
            Configure autoplay interval, transition animations, and pause behavior.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="p-5 space-y-5">
          {/* Autoplay Toggle */}
          <div className="flex items-center justify-between gap-4 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2">
                <PlayCircle className="h-4 w-4 text-[var(--accent-primary)]" />
                <Label htmlFor="autoplay-switch" className="text-xs sm:text-sm font-bold cursor-pointer">
                  Automatic Slide Rotation (Autoplay)
                </Label>
              </div>
              <p className="text-[11px] text-[var(--text-muted)]">
                Automatically advances to the next active banner on an interval.
              </p>
            </div>
            <Switch
              id="autoplay-switch"
              checked={form.autoplayEnabled}
              onCheckedChange={(checked) =>
                setForm((prev) => ({ ...prev, autoplayEnabled: checked }))
              }
            />
          </div>

          {/* Slide Duration Presets + Custom */}
          <div className="space-y-2.5">
            <Label className="text-xs font-bold text-[var(--text-primary)]">
              Slide Display Duration (Seconds)
            </Label>
            <div className="flex flex-wrap items-center gap-2">
              {SLIDESHOW_DURATION_PRESETS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => setForm((prev) => ({ ...prev, slideDurationSeconds: sec }))}
                  className={cn(
                    'h-9 px-3 rounded-xl border text-xs font-bold transition-colors cursor-pointer',
                    form.slideDurationSeconds === sec
                      ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                      : 'bg-[var(--surface-primary)] text-[var(--text-secondary)] border-[var(--border-default)] hover:bg-[var(--surface-hover)]'
                  )}
                >
                  {sec}s
                </button>
              ))}
              <div className="flex items-center gap-1.5 sm:ml-auto">
                <span className="text-[11px] text-[var(--text-muted)] font-semibold">Custom:</span>
                <Input
                  type="number"
                  min={1}
                  max={120}
                  value={form.slideDurationSeconds}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      slideDurationSeconds: Math.max(1, Math.min(120, Number(e.target.value) || 1)),
                    }))
                  }
                  className="h-9 w-20 text-xs text-center font-bold"
                />
                <span className="text-xs text-[var(--text-muted)]">sec</span>
              </div>
            </div>
          </div>

          {/* Transition Style & Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-xs font-bold text-[var(--text-primary)]">
                Transition Animation
              </Label>
              <div className="grid grid-cols-3 gap-1.5">
                {(['fade', 'slide', 'none'] as SlideshowTransitionStyle[]).map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => setForm((prev) => ({ ...prev, transitionStyle: style }))}
                    className={cn(
                      'h-9 rounded-xl border text-xs font-bold capitalize cursor-pointer transition-colors',
                      form.transitionStyle === style
                        ? 'bg-[var(--accent-primary)] text-white border-[var(--accent-primary)]'
                        : 'bg-[var(--surface-primary)] text-[var(--text-secondary)] border-[var(--border-default)]'
                    )}
                  >
                    {style}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="transition-ms" className="text-xs font-bold text-[var(--text-primary)]">
                Transition Speed (ms)
              </Label>
              <Input
                id="transition-ms"
                type="number"
                min={0}
                max={3000}
                step={50}
                value={form.transitionDurationMs}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    transitionDurationMs: Math.max(0, Math.min(3000, Number(e.target.value) || 0)),
                  }))
                }
                className="h-9 text-xs font-bold"
              />
            </div>
          </div>

          {/* Interaction & Accessibility Controls */}
          <div className="space-y-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3.5">
            <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
              <SlidersHorizontal className="h-3.5 w-3.5" />
              User Interaction &amp; Controls
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label className="flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer">
                <span>Pause on Hover</span>
                <Switch
                  checked={form.pauseOnHover}
                  onCheckedChange={(v) => setForm((prev) => ({ ...prev, pauseOnHover: v }))}
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer">
                <span>Pause on Keyboard Focus</span>
                <Switch
                  checked={form.pauseOnFocus}
                  onCheckedChange={(v) => setForm((prev) => ({ ...prev, pauseOnFocus: v }))}
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer">
                <span>Show Prev/Next Arrows</span>
                <Switch
                  checked={form.showControls}
                  onCheckedChange={(v) => setForm((prev) => ({ ...prev, showControls: v }))}
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer">
                <span>Show Slide Dots</span>
                <Switch
                  checked={form.showIndicators}
                  onCheckedChange={(v) => setForm((prev) => ({ ...prev, showIndicators: v }))}
                />
              </label>
              <label className="flex items-center justify-between gap-2 text-xs font-semibold cursor-pointer">
                <span>Loop Continuous Slides</span>
                <Switch
                  checked={form.loop}
                  onCheckedChange={(v) => setForm((prev) => ({ ...prev, loop: v }))}
                />
              </label>
            </div>
          </div>

          <DialogFooter className="pt-2 flex flex-row flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              className="rounded-xl text-xs font-bold cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="accent"
              disabled={saving}
              className="rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Save Timing Controls
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
