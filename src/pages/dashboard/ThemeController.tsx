import React, { useState, useEffect, useMemo } from 'react';
import {
  Palette,
  Sun,
  Moon,
  Eye,
  EyeOff,
  RotateCcw,
  Save,
  X,
  Calendar,
  CalendarCheck2,
  Clock,
  ShieldCheck,
  CheckCircle2,
  RefreshCw,
  Loader2,
  Info,
  AlertTriangle,
  PanelLeft,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAppTheme, ThemeId, FestivalSchedule } from '@/context/ThemeContext';
import { useAuthStore } from '@/store/authStore';
import { normalizeRole } from '@/lib/roles';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { ThemeControllerSkeleton } from '@/components/common/SkeletonLoaders';
import { ErrorState } from '@/components/common/ErrorState';
import { DestructiveConfirmDialog } from '@/components/common/DestructiveConfirmDialog';
import {
  JamaraArtwork,
  DiyoArtwork,
  GulalArtwork,
  NewYearArtwork,
  FestivalDecorations,
} from '@/components/theme/FestivalDecorations';

interface ThemeDefinition {
  id: ThemeId;
  name: string;
  category: 'standard' | 'festival';
  description: string;
  colorPreview: {
    bg: string;
    sidebar: string;
    card: string;
    text: string;
    accent: string;
    border: string;
  };
  artwork?: React.ReactNode;
}

const THEME_CATALOG: ThemeDefinition[] = [
  {
    id: 'neutral-default',
    name: 'Neutral Default',
    category: 'standard',
    description: 'Balanced slate surfaces with crisp borders.',
    colorPreview: {
      bg: '#F3F3F6',
      sidebar: '#FFFFFF',
      card: '#FFFFFF',
      text: '#181820',
      accent: '#5645C0',
      border: '#E2E2EA',
    },
  },
  {
    id: 'light',
    name: 'Light Mode',
    category: 'standard',
    description: 'Bright high-contrast daytime workstation.',
    colorPreview: {
      bg: '#F8FAFC',
      sidebar: '#FFFFFF',
      card: '#FFFFFF',
      text: '#0F172A',
      accent: '#5645C0',
      border: '#E2E8F0',
    },
  },
  {
    id: 'dark',
    name: 'Dark Mode',
    category: 'standard',
    description: 'Charcoal slate surfaces with low glare.',
    colorPreview: {
      bg: '#111116',
      sidebar: '#191920',
      card: '#191920',
      text: '#ECECF2',
      accent: '#9A8DF2',
      border: '#2C2C38',
    },
  },
  {
    id: 'night',
    name: 'Night Mode',
    category: 'standard',
    description: 'Deep midnight contrast for dim rooms.',
    colorPreview: {
      bg: '#05070C',
      sidebar: '#070A11',
      card: '#0E131F',
      text: '#F3F5F8',
      accent: '#8B5CF6',
      border: 'rgba(255, 255, 255, 0.10)',
    },
  },
  {
    id: 'dashain',
    name: 'Dashain Festival',
    category: 'festival',
    description: 'Warm cream surfaces with jamara accents.',
    colorPreview: {
      bg: '#FCF6EE',
      sidebar: '#FCF6EE',
      card: '#FFFFFF',
      text: '#1C1917',
      accent: '#991B1B',
      border: '#EBD9C3',
    },
    artwork: <JamaraArtwork className="w-9 h-9" />,
  },
  {
    id: 'tihar',
    name: 'Tihar Festival',
    category: 'festival',
    description: 'Deep night tones with clay diyo gold.',
    colorPreview: {
      bg: '#0B0F17',
      sidebar: '#0F1622',
      card: '#131B26',
      text: '#F8FAFC',
      accent: '#F59E0B',
      border: '#334155',
    },
    artwork: <DiyoArtwork className="w-9 h-9" />,
  },
  {
    id: 'holi',
    name: 'Holi Festival',
    category: 'festival',
    description: 'Soft light surfaces with gulal accents.',
    colorPreview: {
      bg: '#FDF6FA',
      sidebar: '#FDF6FA',
      card: '#FFFFFF',
      text: '#1C1917',
      accent: '#BE185D',
      border: '#F2E1EA',
    },
    artwork: <GulalArtwork className="w-9 h-9" />,
  },
  {
    id: 'nepali-new-year',
    name: 'Nepali New Year',
    category: 'festival',
    description: 'Fresh spring ivory with emerald accents.',
    colorPreview: {
      bg: '#F7FAF5',
      sidebar: '#F7FAF5',
      card: '#FFFFFF',
      text: '#1C1917',
      accent: '#047857',
      border: '#E2E8DF',
    },
    artwork: <NewYearArtwork className="w-9 h-9" />,
  },
];

const FESTIVAL_IDS: readonly ThemeId[] = ['dashain', 'tihar', 'holi', 'nepali-new-year'];

function extractDateInputValue(isoValue?: string): string {
  if (!isoValue) return '';
  const match = String(isoValue).match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : '';
}

function toKathmanduStartIso(dateOnly: string): string {
  return dateOnly ? `${dateOnly}T00:00:00+05:45` : '';
}

function toKathmanduEndIso(dateOnly: string): string {
  return dateOnly ? `${dateOnly}T23:59:59+05:45` : '';
}

function parseKathmanduMs(value?: string): number {
  if (!value) return NaN;
  const trimmed = value.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}T00:00:00+05:45`).getTime();
  }
  if (/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(trimmed)) {
    return new Date(trimmed).getTime();
  }
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2})?$/.test(trimmed)) {
    return new Date(`${trimmed.replace(' ', 'T')}+05:45`).getTime();
  }
  return new Date(trimmed).getTime();
}

function formatUpdatedTimestamp(isoValue?: string): string {
  if (!isoValue) return 'Not updated yet';
  const parsed = new Date(isoValue);
  if (isNaN(parsed.getTime())) return 'Not updated yet';
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatScheduleWindow(start?: string, end?: string): string {
  const s = extractDateInputValue(start);
  const e = extractDateInputValue(end);
  if (!s || !e) return '';
  return `${s} to ${e} (NPT)`;
}

function getThemeIcon(id: ThemeId) {
  switch (id) {
    case 'light':
      return <Sun className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />;
    case 'dark':
    case 'night':
      return <Moon className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />;
    default:
      return <Palette className="w-[18px] h-[18px] shrink-0" strokeWidth={1.75} />;
  }
}

export default function ThemeController() {
  const { user, hasHydrated } = useAuthStore();
  const navigate = useNavigate();

  const {
    globalTheme,
    effectiveTheme,
    previewTheme,
    setPreviewTheme,
    sidebarSurface,
    setSidebarSurface,
    applyGlobalTheme,
    resetToDefault,
    cancelPreview,
    refreshGlobalTheme,
    isThemeLoading,
    isThemeSaving,
    pendingTheme,
    themeError,
  } = useAppTheme();

  const isSuperAdmin = normalizeRole(user?.role) === 'SUPER_ADMIN';

  // Strict Super Admin Access Guard
  useEffect(() => {
    if (hasHydrated && user && !isSuperAdmin) {
      toast.error('Access denied. Only Super Admin can manage global themes.');
      navigate('/dashboard', { replace: true });
    }
  }, [hasHydrated, user, isSuperAdmin, navigate]);

  const [customGreeting, setCustomGreeting] = useState<string>(globalTheme.festivalGreeting || '');
  const [scheduleEnabled, setScheduleEnabled] = useState<boolean>(Boolean(globalTheme.schedule?.enabled));
  const [scheduleThemeId, setScheduleThemeId] = useState<ThemeId>(globalTheme.schedule?.themeId || 'dashain');
  const [scheduleStart, setScheduleStart] = useState<string>(globalTheme.schedule?.startDate || '');
  const [scheduleEnd, setScheduleEnd] = useState<string>(globalTheme.schedule?.endDate || '');

  const [isRefreshing, setIsRefreshing] = useState(false);
  const [resetDialogOpen, setResetDialogOpen] = useState(false);

  // Sync form controls strictly with authoritative server theme config when updated
  useEffect(() => {
    setCustomGreeting(globalTheme.festivalGreeting || '');
    setScheduleEnabled(Boolean(globalTheme.schedule?.enabled));
    setScheduleThemeId(globalTheme.schedule?.themeId || 'dashain');
    setScheduleStart(globalTheme.schedule?.startDate || '');
    setScheduleEnd(globalTheme.schedule?.endDate || '');
  }, [
    globalTheme.festivalGreeting,
    globalTheme.schedule?.enabled,
    globalTheme.schedule?.themeId,
    globalTheme.schedule?.startDate,
    globalTheme.schedule?.endDate,
  ]);

  // Clear preview on unmount so leaving Theme Controller never strands an unapplied theme preview
  useEffect(() => {
    return () => {
      setPreviewTheme(null);
    };
  }, [setPreviewTheme]);

  const hasFormChanges = useMemo(() => {
    if (customGreeting !== (globalTheme.festivalGreeting || '')) return true;
    if (scheduleEnabled !== Boolean(globalTheme.schedule?.enabled)) return true;
    if (scheduleEnabled) {
      if (scheduleThemeId !== (globalTheme.schedule?.themeId || 'dashain')) return true;
      if (extractDateInputValue(scheduleStart) !== extractDateInputValue(globalTheme.schedule?.startDate)) return true;
      if (extractDateInputValue(scheduleEnd) !== extractDateInputValue(globalTheme.schedule?.endDate)) return true;
    }
    return false;
  }, [customGreeting, scheduleEnabled, scheduleThemeId, scheduleStart, scheduleEnd, globalTheme]);

  const validateScheduleForm = (): boolean => {
    if (!scheduleEnabled) return true;
    if (!extractDateInputValue(scheduleStart) || !extractDateInputValue(scheduleEnd)) {
      toast.error('Select both start and end dates for the schedule.');
      return false;
    }
    const startMs = parseKathmanduMs(scheduleStart);
    const endMs = parseKathmanduMs(scheduleEnd);
    if (isNaN(startMs) || isNaN(endMs) || startMs >= endMs) {
      toast.error('Start date must be earlier than end date.');
      return false;
    }
    return true;
  };

  const buildSchedulePayload = (): FestivalSchedule => ({
    enabled: scheduleEnabled,
    themeId: scheduleThemeId,
    startDate: scheduleEnabled ? toKathmanduStartIso(extractDateInputValue(scheduleStart)) : '',
    endDate: scheduleEnabled ? toKathmanduEndIso(extractDateInputValue(scheduleEnd)) : '',
  });

  // Preview ONLY toggles local preview state — never mutates activeTheme, updatedAt, or server
  const handleTogglePreview = (themeId: ThemeId) => {
    if (previewTheme === themeId) {
      cancelPreview();
      return;
    }
    setPreviewTheme(themeId);
    const meta = THEME_CATALOG.find((t) => t.id === themeId);
    if (meta) {
      toast.info(`Previewing ${meta.name}. Changes are not saved.`);
    }
  };

  // Apply commits the specified themeId (plus current greeting/schedule edits) to the server
  const handleApplyTheme = async (targetThemeId: ThemeId) => {
    if (!isSuperAdmin || isThemeSaving) return;
    if (!validateScheduleForm()) return;

    await applyGlobalTheme(targetThemeId, {
      festivalGreeting: customGreeting.trim(),
      schedule: buildSchedulePayload(),
    });
  };

  // Reset restores Neutral Default on the server and clears preview
  const handleConfirmReset = async () => {
    if (!isSuperAdmin || isThemeSaving) return;
    await resetToDefault();
  };

  // Refresh reloads authoritative state from server (bypasses 15s client cache)
  const handleRefresh = async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    try {
      const updated = await refreshGlobalTheme();
      if (updated) {
        toast.success('Theme status refreshed.');
      } else {
        toast.error('Unable to refresh theme status.');
      }
    } finally {
      setIsRefreshing(false);
    }
  };

  const activeBaseMeta = THEME_CATALOG.find((t) => t.id === globalTheme.activeTheme) || THEME_CATALOG[0];
  const scheduledMeta = globalTheme.schedule?.enabled
    ? THEME_CATALOG.find((t) => t.id === globalTheme.schedule?.themeId)
    : undefined;
  const effectiveMeta = THEME_CATALOG.find((t) => t.id === globalTheme.effectiveTheme) || activeBaseMeta;
  const previewMeta = previewTheme ? THEME_CATALOG.find((t) => t.id === previewTheme) : undefined;
  const sandboxMeta = previewMeta || effectiveMeta;
  const isDarkAppearance = effectiveTheme === 'dark' || effectiveTheme === 'night' || effectiveTheme === 'tihar';
  const scheduleStatusText = globalTheme.isScheduledActive
    ? `Active: ${scheduledMeta?.name || globalTheme.schedule?.themeId}`
    : globalTheme.schedule?.enabled
      ? `Upcoming: ${scheduledMeta?.name || globalTheme.schedule?.themeId}`
      : 'Off';

  if (!hasHydrated || isThemeLoading) {
    return <ThemeControllerSkeleton />;
  }

  if (!isSuperAdmin) {
    return null;
  }

  if (themeError && !globalTheme.updatedAt && globalTheme.activeTheme === 'neutral-default') {
    return (
      <div className="max-w-4xl mx-auto py-8">
        <ErrorState
          title="Unable to load theme settings"
          message={themeError}
          onRetry={handleRefresh}
          isRetrying={isRefreshing}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-7xl 2xl:max-w-[1600px] min-[2560px]:max-w-[2000px] mx-auto pb-12 w-full min-w-0 overflow-x-clip">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-[var(--line)] min-w-0">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-xl bg-[var(--surface)] border border-[var(--line)] text-[var(--ink-2)] flex items-center justify-center shrink-0">
            <Palette className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h1 className="text-xl sm:text-2xl min-[2560px]:text-3xl font-bold tracking-tight text-[var(--ink)]">
                Theme Controller
              </h1>
              <Badge
                variant="outline"
                className="shrink-0 bg-[var(--raised)] text-[var(--ink-2)] border-[var(--line-strong)] text-xs font-medium px-2 py-0.5 rounded-md inline-flex items-center gap-1"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                Super Admin
              </Badge>
            </div>
            <p className="text-sm min-[2560px]:text-base text-[var(--ink-2)] leading-snug">
              Manage workspace appearance, festival schedules, and sidebar contrast.
            </p>
          </div>
        </div>

        {/* Global Actions */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefresh}
            disabled={isRefreshing || isThemeSaving}
            className="mts-btn-secondary min-h-[44px] sm:min-h-[38px] px-3.5 text-xs sm:text-sm font-medium rounded-lg cursor-pointer"
          >
            <RefreshCw className={cn('w-4 h-4 mr-1.5 shrink-0', isRefreshing && 'animate-spin')} strokeWidth={1.75} />
            Refresh
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setResetDialogOpen(true)}
            disabled={isThemeSaving}
            className="min-h-[44px] sm:min-h-[38px] px-3.5 text-xs sm:text-sm font-medium rounded-lg border-[var(--line-strong)] text-[var(--bad)] hover:bg-[var(--bad-soft)] bg-[var(--surface)] cursor-pointer"
          >
            <RotateCcw className="w-4 h-4 mr-1.5 shrink-0" strokeWidth={1.75} />
            Reset
          </Button>

          {previewTheme && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={cancelPreview}
              disabled={isThemeSaving}
              className="min-h-[44px] sm:min-h-[38px] px-3.5 text-xs sm:text-sm font-medium rounded-lg border-[var(--line-strong)] text-[var(--ink)] bg-[var(--surface)] hover:bg-[var(--raised)] cursor-pointer"
            >
              <X className="w-4 h-4 mr-1.5 shrink-0" strokeWidth={1.75} />
              Exit Preview
            </Button>
          )}

          {hasFormChanges && !previewTheme && (
            <Button
              type="button"
              size="sm"
              onClick={() => handleApplyTheme(globalTheme.activeTheme)}
              disabled={isThemeSaving}
              className="mts-btn-primary min-h-[44px] sm:min-h-[38px] px-4 text-xs sm:text-sm font-medium rounded-lg cursor-pointer"
            >
              {isThemeSaving ? (
                <Loader2 className="w-4 h-4 mr-1.5 animate-spin shrink-0" />
              ) : (
                <Save className="w-4 h-4 mr-1.5 shrink-0" strokeWidth={1.75} />
              )}
              Save Settings
            </Button>
          )}
        </div>
      </div>

      {/* Preview Mode Notice (Strictly Local) */}
      {previewMeta && (
        <div
          role="status"
          aria-live="polite"
          className="p-4 rounded-xl bg-[var(--surface)] border border-[var(--brand)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Eye className="w-4 h-4 text-[var(--brand)] shrink-0 mt-0.5" strokeWidth={1.75} />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--ink)]">
                Previewing {previewMeta.name}
              </p>
              <p className="text-xs text-[var(--ink-2)] mt-0.5">
                Visible only in this tab. Active theme remains {activeBaseMeta.name}.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={cancelPreview}
              disabled={isThemeSaving}
              className="min-h-[44px] sm:min-h-[36px] text-xs font-medium rounded-lg border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--raised)] cursor-pointer"
            >
              Exit Preview
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => handleApplyTheme(previewMeta.id)}
              disabled={isThemeSaving}
              className="mts-btn-primary min-h-[44px] sm:min-h-[36px] text-xs font-medium rounded-lg cursor-pointer"
            >
              {isThemeSaving && pendingTheme === previewMeta.id && (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin shrink-0" />
              )}
              Apply
            </Button>
          </div>
        </div>
      )}

      {/* Status Summary Strip */}
      <Card className="mts-surface-card rounded-xl border border-[var(--line)] bg-[var(--surface)]">
        <CardContent className="p-4 sm:p-5">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 md:gap-0 divide-y md:divide-y-0 md:divide-x divide-[var(--line)] min-w-0">
            {/* Active Theme */}
            <div className="md:pr-5 min-w-0 space-y-1">
              <span className="text-xs font-medium text-[var(--ink-2)] block">
                Active Theme
              </span>
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span
                  className="w-3.5 h-3.5 rounded-full border border-[var(--line-strong)] shrink-0"
                  style={{ backgroundColor: activeBaseMeta.colorPreview.accent }}
                  aria-hidden="true"
                />
                <span className="text-base min-[2560px]:text-lg font-semibold text-[var(--ink)] break-words">
                  {activeBaseMeta.name}
                </span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ok)] bg-[var(--ok-soft)] px-2 py-0.5 rounded-md shrink-0">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                  Active
                </span>
              </div>
              {globalTheme.isScheduledActive && (
                <p className="text-xs text-[var(--warn)]">
                  Overridden right now by {scheduledMeta?.name || 'scheduled theme'}.
                </p>
              )}
            </div>

            {/* Schedule */}
            <div className="pt-4 md:pt-0 md:px-5 min-w-0 space-y-1">
              <span className="text-xs font-medium text-[var(--ink-2)] block">
                Schedule
              </span>
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Calendar className="w-4 h-4 text-[var(--ink-2)] shrink-0" strokeWidth={1.75} />
                <span
                  className={cn(
                    'text-sm min-[2560px]:text-base font-semibold break-words',
                    globalTheme.isScheduledActive
                      ? 'text-[var(--ok)]'
                      : globalTheme.schedule?.enabled
                        ? 'text-[var(--warn)]'
                        : 'text-[var(--ink)]'
                  )}
                >
                  {scheduleStatusText}
                </span>
              </div>
              {globalTheme.schedule?.enabled && formatScheduleWindow(globalTheme.schedule.startDate, globalTheme.schedule.endDate) && (
                <p className="text-xs text-[var(--ink-2)] break-words">
                  {formatScheduleWindow(globalTheme.schedule.startDate, globalTheme.schedule.endDate)}
                </p>
              )}
            </div>

            {/* Updated */}
            <div className="pt-4 md:pt-0 md:pl-5 min-w-0 space-y-1">
              <span className="text-xs font-medium text-[var(--ink-2)] block">
                Updated
              </span>
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Clock className="w-4 h-4 text-[var(--ink-2)] shrink-0" strokeWidth={1.75} />
                <span className="text-sm min-[2560px]:text-base font-semibold text-[var(--ink)] break-words">
                  {formatUpdatedTimestamp(globalTheme.updatedAt)}
                </span>
              </div>
              {globalTheme.updatedByName && (
                <p className="text-xs text-[var(--ink-2)] break-words">
                  By {globalTheme.updatedByName}
                </p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Theme Selection Grid — container-safe auto-fit tracks */}
      <section aria-labelledby="themes-heading" className="space-y-4 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <h2
              id="themes-heading"
              className="text-base sm:text-lg min-[2560px]:text-xl font-semibold text-[var(--ink)]"
            >
              Themes ({THEME_CATALOG.length})
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-2)] mt-0.5">
              Preview locally in this tab or apply globally to all workspaces.
            </p>
          </div>

          {/* Dark Mode Pure Black Sidebar Surface Control */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-[var(--ink-2)] inline-flex items-center gap-1.5">
              <PanelLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              Sidebar
            </span>
            <div
              role="group"
              aria-label="Dark mode sidebar surface"
              className="inline-flex rounded-lg border border-[var(--line-strong)] bg-[var(--raised)] p-0.5"
            >
              <button
                type="button"
                onClick={() => setSidebarSurface('default')}
                aria-pressed={sidebarSurface === 'default'}
                className={cn(
                  'min-h-[38px] sm:min-h-[30px] px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer',
                  sidebarSurface === 'default'
                    ? 'bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)]'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink)] border border-transparent'
                )}
              >
                Default
              </button>
              <button
                type="button"
                onClick={() => setSidebarSurface('black')}
                aria-pressed={sidebarSurface === 'black'}
                className={cn(
                  'min-h-[38px] sm:min-h-[30px] px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5',
                  sidebarSurface === 'black'
                    ? 'bg-[#000000] text-[#FFFFFF] border border-[#2C2C38]'
                    : 'text-[var(--ink-2)] hover:text-[var(--ink)] border border-transparent'
                )}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full bg-[#000000] border border-[#42424F] shrink-0"
                  aria-hidden="true"
                />
                Black
              </button>
            </div>
            {!isDarkAppearance && sidebarSurface === 'black' && (
              <span className="text-xs text-[var(--ink-2)]">Applies in dark modes</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,260px),1fr))] gap-4 items-stretch min-w-0">
          {THEME_CATALOG.map((theme) => {
            const isActiveBase = globalTheme.activeTheme === theme.id;
            const isScheduledOverride =
              globalTheme.isScheduledActive && globalTheme.schedule?.themeId === theme.id;
            const isPreviewing = previewTheme === theme.id;
            const isPendingThis = isThemeSaving && pendingTheme === theme.id;
            const isApplyDisabled = isThemeSaving || (isActiveBase && !hasFormChanges);

            return (
              <article
                key={theme.id}
                data-theme-card={theme.id}
                className={cn(
                  'flex flex-col h-full min-w-0 max-w-full rounded-xl border bg-[var(--surface)] transition-colors',
                  isActiveBase
                    ? 'border-[var(--ok)]'
                    : isPreviewing
                      ? 'border-[var(--brand)]'
                      : 'border-[var(--line)] hover:border-[var(--line-strong)]'
                )}
              >
                {/* Miniature Surface Preview Header */}
                <div
                  className="p-3 rounded-t-[11px] border-b flex items-center gap-2 min-w-0 overflow-hidden"
                  style={{
                    backgroundColor: theme.colorPreview.bg,
                    borderColor: theme.colorPreview.border,
                  }}
                >
                  <div
                    className="w-5 h-10 rounded-md border shrink-0"
                    style={{
                      backgroundColor:
                        sidebarSurface === 'black' &&
                        (theme.id === 'dark' || theme.id === 'night' || theme.id === 'tihar')
                          ? '#000000'
                          : theme.colorPreview.sidebar,
                      borderColor: theme.colorPreview.border,
                    }}
                    aria-hidden="true"
                  />
                  <div
                    className="flex-1 min-w-0 h-10 rounded-md border px-2.5 flex items-center justify-between gap-2"
                    style={{
                      backgroundColor: theme.colorPreview.card,
                      borderColor: theme.colorPreview.border,
                    }}
                  >
                    <div className="min-w-0 space-y-1.5 flex-1">
                      <div
                        className="h-2 w-3/5 rounded-sm opacity-85"
                        style={{ backgroundColor: theme.colorPreview.text }}
                      />
                      <div
                        className="h-1.5 w-2/5 rounded-sm opacity-35"
                        style={{ backgroundColor: theme.colorPreview.text }}
                      />
                    </div>
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-black/10"
                      style={{ backgroundColor: theme.colorPreview.accent }}
                      aria-hidden="true"
                    />
                  </div>
                </div>

                {/* Card Body */}
                <div className="p-4 flex-1 flex flex-col gap-3 min-w-0">
                  <div className="flex items-start gap-3 min-w-0">
                    {theme.artwork ? (
                      <div className="w-10 h-10 rounded-lg border border-[var(--line)] bg-[var(--raised)] flex items-center justify-center shrink-0 overflow-hidden">
                        {theme.artwork}
                      </div>
                    ) : (
                      <div className="w-10 h-10 rounded-lg border border-[var(--line)] bg-[var(--raised)] text-[var(--ink-2)] flex items-center justify-center shrink-0">
                        {getThemeIcon(theme.id)}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <h3 className="text-sm sm:text-[15px] min-[2560px]:text-lg font-semibold text-[var(--ink)] leading-snug break-words">
                        {theme.name}
                      </h3>
                      <p className="text-xs min-[2560px]:text-sm text-[var(--ink-2)] leading-snug break-words">
                        {theme.description}
                      </p>
                    </div>
                  </div>

                  {/* Status Row (wraps cleanly, zero overlap or card bleed) */}
                  <div className="flex flex-wrap items-center gap-1.5 min-h-[24px] min-w-0">
                    {isActiveBase && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--ok)] bg-[var(--ok-soft)] px-2 py-0.5 rounded-md shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        Active
                      </span>
                    )}
                    {isScheduledOverride && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--warn)] bg-[var(--warn-soft)] px-2 py-0.5 rounded-md shrink-0">
                        <CalendarCheck2 className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        Scheduled
                      </span>
                    )}
                    {isPreviewing && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--brand)] bg-[var(--brand-soft)] px-2 py-0.5 rounded-md shrink-0">
                        <Eye className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                        Previewing
                      </span>
                    )}
                    {!isActiveBase && !isScheduledOverride && !isPreviewing && (
                      <span className="text-xs text-[var(--ink-2)]">
                        {theme.category === 'festival' ? 'Festival' : 'Standard'}
                      </span>
                    )}
                  </div>

                  {/* Actions Footer (uniformly aligned across every card row) */}
                  <div className="mt-auto pt-3 border-t border-[var(--line)] flex flex-wrap items-center gap-2 min-w-0">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleApplyTheme(theme.id)}
                      disabled={isApplyDisabled}
                      aria-busy={isPendingThis}
                      className={cn(
                        'flex-1 min-w-[96px] min-h-[44px] sm:min-h-[36px] text-xs font-medium rounded-lg cursor-pointer',
                        isActiveBase && !hasFormChanges
                          ? 'bg-[var(--raised)] text-[var(--ink-2)] border border-[var(--line)] hover:bg-[var(--raised)]'
                          : 'mts-btn-primary'
                      )}
                    >
                      {isPendingThis ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin shrink-0" />
                          Applying
                        </>
                      ) : isActiveBase && !hasFormChanges ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1.5 shrink-0" strokeWidth={1.75} />
                          Applied
                        </>
                      ) : (
                        'Apply'
                      )}
                    </Button>

                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleTogglePreview(theme.id)}
                      disabled={isThemeSaving}
                      aria-pressed={isPreviewing}
                      className={cn(
                        'flex-1 min-w-[96px] min-h-[44px] sm:min-h-[36px] text-xs font-medium rounded-lg border-[var(--line-strong)] cursor-pointer',
                        isPreviewing
                          ? 'bg-[var(--brand-soft)] text-[var(--brand)] border-[var(--brand)]'
                          : 'bg-[var(--surface)] text-[var(--ink)] hover:bg-[var(--raised)]'
                      )}
                    >
                      {isPreviewing ? (
                        <>
                          <EyeOff className="w-3.5 h-3.5 mr-1.5 shrink-0" strokeWidth={1.75} />
                          Exit
                        </>
                      ) : (
                        <>
                          <Eye className="w-3.5 h-3.5 mr-1.5 shrink-0" strokeWidth={1.75} />
                          Preview
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Preview Surface Sample */}
      <Card className="mts-surface-card rounded-xl border border-[var(--line)] bg-[var(--surface)] min-w-0">
        <CardHeader className="p-4 sm:p-5 border-b border-[var(--line)]">
          <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <CardTitle className="text-sm sm:text-base font-semibold text-[var(--ink)]">
                Preview: {sandboxMeta.name}
              </CardTitle>
              <CardDescription className="text-xs sm:text-sm text-[var(--ink-2)] mt-0.5">
                {previewMeta ? 'Temporary preview of selected palette.' : 'Current workspace palette.'}
              </CardDescription>
            </div>
            <Badge
              variant="outline"
              className="shrink-0 text-xs font-medium border-[var(--line-strong)] bg-[var(--raised)] text-[var(--ink-2)] rounded-md"
            >
              {previewMeta ? 'Preview Only' : 'Current Theme'}
            </Badge>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-5 space-y-4 min-w-0">
          {FESTIVAL_IDS.includes(sandboxMeta.id) && (
            <FestivalDecorations forcedTheme={sandboxMeta.id} customGreeting={customGreeting} />
          )}

          <div
            className="rounded-xl border p-4 grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-0"
            style={{
              backgroundColor: sandboxMeta.colorPreview.bg,
              borderColor: sandboxMeta.colorPreview.border,
              color: sandboxMeta.colorPreview.text,
            }}
          >
            {[
              { label: 'Queue', value: '42 Units' },
              { label: 'Completed', value: '18 Today' },
              { label: 'Pending', value: '6 Urgent' },
            ].map((sample) => (
              <div
                key={sample.label}
                className="p-3.5 rounded-lg border min-w-0"
                style={{
                  backgroundColor: sandboxMeta.colorPreview.card,
                  borderColor: sandboxMeta.colorPreview.border,
                }}
              >
                <span className="text-xs font-medium opacity-75 block">{sample.label}</span>
                <p className="text-lg font-semibold mt-1">{sample.value}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Festival Greeting & Scheduler */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 min-w-0">
        {/* Greeting Message */}
        <Card className="mts-surface-card rounded-xl border border-[var(--line)] bg-[var(--surface)] min-w-0">
          <CardHeader className="p-4 sm:p-5 border-b border-[var(--line)]">
            <CardTitle className="text-sm sm:text-base font-semibold flex items-center gap-2 text-[var(--ink)]">
              <Calendar className="w-4 h-4 text-[var(--ink-2)] shrink-0" strokeWidth={1.75} />
              Festival Greeting
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm text-[var(--ink-2)] mt-0.5">
              Header message shown during festival themes.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 sm:p-5 space-y-3 min-w-0">
            <div className="space-y-1.5">
              <Label htmlFor="festival-greeting-input" className="text-xs font-medium text-[var(--ink)]">
                Greeting Text
              </Label>
              <Input
                id="festival-greeting-input"
                value={customGreeting}
                onChange={(e) => setCustomGreeting(e.target.value)}
                placeholder="Happy Dashain"
                className="mts-input-surface text-sm h-11 sm:h-10 rounded-lg"
              />
            </div>
            <p className="text-xs text-[var(--ink-2)] flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>Leave blank to use the default festival greeting.</span>
            </p>
          </CardContent>
        </Card>

        {/* Festival Scheduler */}
        <Card className="mts-surface-card rounded-xl border border-[var(--line)] bg-[var(--surface)] min-w-0">
          <CardHeader className="p-4 sm:p-5 border-b border-[var(--line)]">
            <div className="flex flex-wrap items-start justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <CardTitle className="text-sm sm:text-base font-semibold flex items-center gap-2 text-[var(--ink)]">
                  <CalendarCheck2 className="w-4 h-4 text-[var(--ink-2)] shrink-0" strokeWidth={1.75} />
                  Schedule
                </CardTitle>
                <CardDescription className="text-xs sm:text-sm text-[var(--ink-2)] mt-0.5">
                  Automate a festival theme in Asia/Kathmandu time.
                </CardDescription>
              </div>
              <label className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[32px] px-2 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={scheduleEnabled}
                  onChange={(e) => setScheduleEnabled(e.target.checked)}
                  className="w-4 h-4 rounded accent-[var(--brand-fill)] cursor-pointer"
                />
                <span className="text-xs font-medium text-[var(--ink)]">Enabled</span>
              </label>
            </div>
          </CardHeader>

          <CardContent className="p-4 sm:p-5 space-y-3 min-w-0">
            {scheduleEnabled ? (
              <>
                {globalTheme.isScheduledActive && (
                  <div className="p-3 rounded-lg bg-[var(--warn-soft)] text-[var(--warn)] text-xs flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                    <span>
                      Scheduled theme overrides manual selection until the end date.
                    </span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="schedule-theme-select" className="text-xs font-medium text-[var(--ink)]">
                    Festival Theme
                  </Label>
                  <select
                    id="schedule-theme-select"
                    value={scheduleThemeId}
                    onChange={(e) => setScheduleThemeId(e.target.value as ThemeId)}
                    className="mts-input-surface w-full text-sm h-11 sm:h-10 px-3 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] text-[var(--ink)]"
                  >
                    <option value="dashain">Dashain Festival</option>
                    <option value="tihar">Tihar Festival</option>
                    <option value="holi">Holi Festival</option>
                    <option value="nepali-new-year">Nepali New Year</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="schedule-start-input" className="text-xs font-medium text-[var(--ink)]">
                      Start Date (NPT)
                    </Label>
                    <Input
                      id="schedule-start-input"
                      type="date"
                      value={extractDateInputValue(scheduleStart)}
                      onChange={(e) => setScheduleStart(toKathmanduStartIso(e.target.value))}
                      className="mts-input-surface text-sm h-11 sm:h-10 rounded-lg font-mono"
                    />
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="schedule-end-input" className="text-xs font-medium text-[var(--ink)]">
                      End Date (NPT)
                    </Label>
                    <Input
                      id="schedule-end-input"
                      type="date"
                      value={extractDateInputValue(scheduleEnd)}
                      onChange={(e) => setScheduleEnd(toKathmanduEndIso(e.target.value))}
                      className="mts-input-surface text-sm h-11 sm:h-10 rounded-lg font-mono"
                    />
                  </div>
                </div>

                <p className="text-xs text-[var(--ink-2)]">
                  Reverts to {activeBaseMeta.name} automatically after the window ends.
                </p>
              </>
            ) : (
              <div className="p-4 rounded-lg bg-[var(--raised)] border border-[var(--line)] text-center">
                <Clock className="w-5 h-5 mx-auto mb-1.5 text-[var(--ink-2)]" strokeWidth={1.75} />
                <p className="text-xs font-medium text-[var(--ink)]">Schedule Off</p>
                <p className="text-xs text-[var(--ink-2)] mt-0.5">
                  Manual theme stays active until changed.
                </p>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Reset Confirmation Dialog */}
      <DestructiveConfirmDialog
        open={resetDialogOpen}
        onOpenChange={setResetDialogOpen}
        title="Reset to Neutral Default?"
        description="This sets the global theme to Neutral Default, disables any festival schedule, and clears any local preview."
        confirmButtonText="Reset"
        destructiveActionLabel="Reset Theme"
        onConfirm={handleConfirmReset}
      />
    </div>
  );
}
