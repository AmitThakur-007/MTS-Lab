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
  ChristmasArtwork,
  InternationalNewYearArtwork,
  ChhathArtwork,
  FestivalDecorations,
} from '@/components/theme/FestivalDecorations';
import { ChristmasSnowfall } from '@/components/theme/ChristmasSnowfall';
import { triggerSantaTestFlyby } from '@/components/theme/santaFlightPaths';
import { Play } from 'lucide-react';

interface ThemeColorPreview {
  bg: string;
  sidebar: string;
  card: string;
  text: string;
  muted: string;
  accent: string;
  border: string;
}

interface ThemeDefinition {
  id: ThemeId;
  name: string;
  category: 'standard' | 'festival';
  polarity: 'light' | 'dark';
  supportsDualAppearance?: boolean;
  greeting?: string;
  description: string;
  colorPreview: ThemeColorPreview;
  alternateColorPreview?: ThemeColorPreview;
  artwork?: React.ReactNode;
}

const THEME_CATALOG: ThemeDefinition[] = [
  {
    id: 'neutral-default',
    name: 'Neutral Default',
    category: 'standard',
    polarity: 'light',
    description: 'Balanced slate surfaces with crisp borders.',
    colorPreview: {
      bg: '#F3F3F6',
      sidebar: '#FFFFFF',
      card: '#FFFFFF',
      text: '#181820',
      muted: '#5A5A6C',
      accent: '#3F3F46',
      border: '#D4D4DC',
    },
  },
  {
    id: 'light',
    name: 'Light Mode',
    category: 'standard',
    polarity: 'light',
    description: 'Bright high-contrast daytime workstation.',
    colorPreview: {
      bg: '#F8FAFC',
      sidebar: '#FFFFFF',
      card: '#FFFFFF',
      text: '#0F172A',
      muted: '#475569',
      accent: '#0F172A',
      border: '#CBD5E1',
    },
  },
  {
    id: 'dark',
    name: 'Dark Mode',
    category: 'standard',
    polarity: 'dark',
    description: 'Charcoal slate surfaces with low glare.',
    colorPreview: {
      bg: '#111116',
      sidebar: '#191920',
      card: '#191920',
      text: '#ECECF2',
      muted: '#A2A2B4',
      accent: '#64748B',
      border: '#2C2C38',
    },
  },
  {
    id: 'night',
    name: 'Night Mode',
    category: 'standard',
    polarity: 'dark',
    description: 'OLED-friendly near-black surfaces for dim rooms.',
    colorPreview: {
      bg: '#070709',
      sidebar: '#0E0E12',
      card: '#15151B',
      text: '#E6E6EE',
      muted: '#9B9BAE',
      accent: '#A89DF5',
      border: '#23232C',
    },
  },
  {
    id: 'dashain',
    name: 'Dashain Festival',
    category: 'festival',
    polarity: 'light',
    description: 'Warm cream surfaces with jamara accents.',
    colorPreview: {
      bg: '#FCF6EE',
      sidebar: '#FCF6EE',
      card: '#FFFFFF',
      text: '#1C1917',
      muted: '#57534E',
      accent: '#991B1B',
      border: '#E5CFB3',
    },
    artwork: <JamaraArtwork className="w-7 h-7" />,
  },
  {
    id: 'tihar',
    name: 'Tihar Festival',
    category: 'festival',
    polarity: 'dark',
    description: 'Deep night tones with clay diyo gold.',
    colorPreview: {
      bg: '#0B0F17',
      sidebar: '#0F1622',
      card: '#131B26',
      text: '#F8FAFC',
      muted: '#CBD5E1',
      accent: '#D97706',
      border: '#334155',
    },
    artwork: <DiyoArtwork className="w-7 h-7" />,
  },
  {
    id: 'holi',
    name: 'Holi Festival',
    category: 'festival',
    polarity: 'light',
    description: 'Soft light surfaces with gulal accents.',
    colorPreview: {
      bg: '#FDF6FA',
      sidebar: '#FDF6FA',
      card: '#FFFFFF',
      text: '#1C1917',
      muted: '#57534E',
      accent: '#BE185D',
      border: '#EAD3E0',
    },
    artwork: <GulalArtwork className="w-7 h-7" />,
  },
  {
    id: 'nepali-new-year',
    name: 'Nepali New Year',
    category: 'festival',
    polarity: 'light',
    description: 'Fresh spring ivory with emerald accents.',
    colorPreview: {
      bg: '#F7FAF5',
      sidebar: '#F7FAF5',
      card: '#FFFFFF',
      text: '#1C1917',
      muted: '#57534E',
      accent: '#047857',
      border: '#D6E2D1',
    },
    artwork: <NewYearArtwork className="w-7 h-7" />,
  },
  {
    id: 'christmas',
    name: 'Christmas Festival',
    category: 'festival',
    polarity: 'light',
    supportsDualAppearance: true,
    greeting: 'Merry Christmas',
    description: 'Celebrate the season',
    colorPreview: {
      bg: '#F7F9F7',
      sidebar: '#F1F6F2',
      card: '#FFFFFF',
      text: '#101813',
      muted: '#3D5244',
      accent: '#14532D',
      border: '#D4E0D6',
    },
    alternateColorPreview: {
      bg: '#101813',
      sidebar: '#0B2E20',
      card: '#15221A',
      text: '#FFFFFF',
      muted: '#C2D1C6',
      accent: '#D6B15E',
      border: '#294133',
    },
    artwork: <ChristmasArtwork className="w-7 h-7" />,
  },
  {
    id: 'international-new-year',
    name: 'International New Year',
    category: 'festival',
    polarity: 'dark',
    supportsDualAppearance: true,
    greeting: 'Happy New Year',
    description: 'Welcome the New Year',
    colorPreview: {
      bg: '#10131D',
      sidebar: '#10182B',
      card: '#171B26',
      text: '#FFFFFF',
      muted: '#CBD2E1',
      accent: '#D6B15E',
      border: '#2C3449',
    },
    alternateColorPreview: {
      bg: '#F7F7FA',
      sidebar: '#F1F2F7',
      card: '#FFFFFF',
      text: '#10182B',
      muted: '#434C63',
      accent: '#10182B',
      border: '#D8DCE8',
    },
    artwork: <InternationalNewYearArtwork className="w-7 h-7" />,
  },
  {
    id: 'chhath',
    name: 'Chhath Puja',
    category: 'festival',
    polarity: 'light',
    supportsDualAppearance: true,
    greeting: 'Happy Chhath Puja',
    description: 'Sunset orange & deep river blue',
    colorPreview: {
      bg: '#FFF7F0',
      sidebar: '#0F2E4D',
      card: '#FFFFFF',
      text: '#0F253D',
      muted: '#3F5870',
      accent: '#C2410C',
      border: '#EED8C5',
    },
    alternateColorPreview: {
      bg: '#0B1626',
      sidebar: '#08111E',
      card: '#112238',
      text: '#F4EFE9',
      muted: '#B9C8D9',
      accent: '#FB923C',
      border: '#233D5E',
    },
    artwork: <ChhathArtwork className="w-7 h-7" />,
  },
];

const FESTIVAL_IDS: readonly ThemeId[] = [
  'dashain',
  'tihar',
  'holi',
  'nepali-new-year',
  'christmas',
  'international-new-year',
  'chhath',
];

const KNOWN_DEFAULT_GREETINGS = new Set<string>([
  'Serving with Excellence & Precision at MTS Lab Kathmandu',
  'बडा दशैंको हार्दिक मंगलमय शुभकामना | Happy Dashain - Celebrating Prosperity & Renewal',
  'शुभ दीपावली तथा तिहारको हार्दिक शुभकामना | Happy Tihar & Deepawali - Festival of Lights',
  'होली पर्वको हार्दिक शुभकामना | Happy Holi - Festival of Vibrant Colors & Joy',
  'नयाँ वर्षको हार्दिक मंगलमय शुभकामना | Happy Nepali New Year - Fresh Beginnings',
  'Merry Christmas | Celebrate the Season with Excellence at MTS Lab Kathmandu',
  'Happy New Year | Welcome the New Year with Precision & Growth at MTS Lab Kathmandu',
  'छठ पर्वको शुभकामना | Happy Chhath Puja — Warmth & Gratitude',
]);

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
      return <Sun className="w-4 h-4 shrink-0" strokeWidth={1.75} />;
    case 'dark':
    case 'night':
      return <Moon className="w-4 h-4 shrink-0" strokeWidth={1.75} />;
    default:
      return <Palette className="w-4 h-4 shrink-0" strokeWidth={1.75} />;
  }
}

export default function ThemeController() {
  const { user, hasHydrated } = useAuthStore();
  const navigate = useNavigate();

  const {
    globalTheme,
    effectiveTheme,
    isDarkMode,
    previewTheme,
    setPreviewTheme,
    sidebarSurface,
    setSidebarSurface,
    showIdleSanta,
    setShowIdleSanta,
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

    const trimmedGreeting = customGreeting.trim();
    const isSwitchingThemes = targetThemeId !== globalTheme.activeTheme;
    const effectiveGreetingToSend =
      isSwitchingThemes && KNOWN_DEFAULT_GREETINGS.has(trimmedGreeting)
        ? ''
        : trimmedGreeting;

    await applyGlobalTheme(targetThemeId, {
      festivalGreeting: effectiveGreetingToSend,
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
  const isDarkAppearance = isDarkMode;
  const resolvedSandboxPolarity: 'light' | 'dark' = sandboxMeta.supportsDualAppearance
    ? (isDarkMode ? 'dark' : 'light')
    : sandboxMeta.polarity;
  const sandboxColors: ThemeColorPreview =
    sandboxMeta.supportsDualAppearance && resolvedSandboxPolarity !== sandboxMeta.polarity
      ? (sandboxMeta.alternateColorPreview || sandboxMeta.colorPreview)
      : sandboxMeta.colorPreview;
  const isSimulatedContrastFrame =
    (resolvedSandboxPolarity === 'light' && isDarkAppearance) ||
    (resolvedSandboxPolarity === 'dark' && !isDarkAppearance);
  const sandboxSidebarColor =
    sidebarSurface === 'black' && resolvedSandboxPolarity === 'dark'
      ? '#000000'
      : sandboxColors.sidebar;
  const scheduleStatusText = globalTheme.isScheduledActive
    ? `Active: ${scheduledMeta?.name || globalTheme.schedule?.themeId}`
    : globalTheme.schedule?.enabled
      ? `Upcoming: ${scheduledMeta?.name || globalTheme.schedule?.themeId}`
      : 'Off';

  // High-contrast grounded enterprise primary button style (replaces soft purple/periwinkle fills)
  const enterprisePrimaryBtnClass =
    'bg-[var(--text-primary)] text-[var(--surface-primary)] hover:opacity-90 border border-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-primary)]';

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
    <div className="space-y-5 sm:space-y-6 max-w-7xl 2xl:max-w-[1440px] mx-auto pb-12 w-full min-w-0 overflow-x-clip">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[var(--border-default)] min-w-0">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-lg bg-[var(--surface-primary)] border border-[var(--border-default)] text-[var(--text-primary)] flex items-center justify-center shrink-0">
            <Palette className="w-[18px] h-[18px]" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--text-primary)]">
                Theme Controller
              </h1>
              <Badge
                variant="outline"
                className="shrink-0 bg-[var(--surface-secondary)] text-[var(--text-secondary)] border-[var(--border-default)] text-[11px] font-medium px-2 py-0.5 rounded-md inline-flex items-center gap-1"
              >
                <ShieldCheck className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                Super Admin
              </Badge>
            </div>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-snug">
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
            aria-label="Refresh theme status"
            className="min-h-[40px] sm:min-h-[36px] px-3 text-xs font-medium rounded-lg border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
          >
            <RefreshCw className={cn('w-3.5 h-3.5 sm:mr-1.5 shrink-0', isRefreshing && 'animate-spin')} strokeWidth={1.75} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setResetDialogOpen(true)}
            disabled={isThemeSaving}
            aria-label="Reset theme to Neutral Default"
            className="min-h-[40px] sm:min-h-[36px] px-3 text-xs font-medium rounded-lg border-[var(--border-default)] text-[var(--bad)] hover:bg-[var(--bad-soft)] bg-[var(--surface-primary)] cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 sm:mr-1.5 shrink-0" strokeWidth={1.75} />
            <span className="hidden sm:inline">Reset</span>
          </Button>

          {previewTheme && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={cancelPreview}
              disabled={isThemeSaving}
              className="min-h-[40px] sm:min-h-[36px] px-3 text-xs font-medium rounded-lg border-[var(--border-default)] text-[var(--text-primary)] bg-[var(--surface-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5 mr-1.5 shrink-0" strokeWidth={1.75} />
              Exit Preview
            </Button>
          )}

          {hasFormChanges && !previewTheme && (
            <Button
              type="button"
              size="sm"
              onClick={() => handleApplyTheme(globalTheme.activeTheme)}
              disabled={isThemeSaving}
              className={cn(
                enterprisePrimaryBtnClass,
                'min-h-[40px] sm:min-h-[36px] px-3.5 text-xs font-medium rounded-lg cursor-pointer'
              )}
            >
              {isThemeSaving ? (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin shrink-0" />
              ) : (
                <Save className="w-3.5 h-3.5 mr-1.5 shrink-0" strokeWidth={1.75} />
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
          className="p-3.5 sm:p-4 rounded-xl bg-[var(--surface-primary)] border border-[var(--text-primary)] flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <Eye className="w-4 h-4 text-[var(--text-primary)] shrink-0 mt-0.5" strokeWidth={1.75} />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--text-primary)]">
                Previewing {previewMeta.name}
              </p>
              <p className="text-xs text-[var(--text-secondary)] mt-0.5">
                Visible only in this tab. Saved global theme remains {activeBaseMeta.name}.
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
              className="min-h-[40px] sm:min-h-[34px] text-xs font-medium rounded-lg border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
            >
              Exit Preview
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => handleApplyTheme(previewMeta.id)}
              disabled={isThemeSaving}
              className={cn(
                enterprisePrimaryBtnClass,
                'min-h-[40px] sm:min-h-[34px] text-xs font-medium rounded-lg cursor-pointer'
              )}
            >
              {isThemeSaving && pendingTheme === previewMeta.id && (
                <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin shrink-0" />
              )}
              Apply
            </Button>
          </div>
        </div>
      )}

      {/* Summary Strip — responsive 1 / 2 / 3 layout */}
      <Card className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] shadow-[var(--shadow)] min-w-0">
        <CardContent className="p-0">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 min-w-0">
            {/* Active Theme */}
            <div className="p-4 sm:p-5 min-w-0 space-y-1.5 border-b sm:border-r lg:border-b-0 border-[var(--border-default)]">
              <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-secondary)] block">
                Active Theme
              </span>
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span
                  className="w-3 h-3 rounded-full border border-[var(--border-strong)] shrink-0"
                  style={{ backgroundColor: activeBaseMeta.colorPreview.accent }}
                  aria-hidden="true"
                />
                <span className="text-sm sm:text-base font-semibold text-[var(--text-primary)] break-words">
                  {activeBaseMeta.name}
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ok)] bg-[var(--ok-soft)] px-2 py-0.5 rounded-md shrink-0">
                  <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={2} />
                  Active
                </span>
              </div>
              {globalTheme.isScheduledActive && (
                <p className="text-xs text-[var(--warn)]">
                  Overridden now by {scheduledMeta?.name || 'scheduled theme'}.
                </p>
              )}
            </div>

            {/* Schedule */}
            <div className="p-4 sm:p-5 min-w-0 space-y-1.5 border-b lg:border-b-0 lg:border-r border-[var(--border-default)]">
              <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-secondary)] block">
                Schedule
              </span>
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Calendar className="w-4 h-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.75} />
                <span
                  className={cn(
                    'text-sm sm:text-base font-semibold break-words tabular-nums',
                    globalTheme.isScheduledActive
                      ? 'text-[var(--ok)]'
                      : globalTheme.schedule?.enabled
                        ? 'text-[var(--warn)]'
                        : 'text-[var(--text-primary)]'
                  )}
                >
                  {scheduleStatusText}
                </span>
              </div>
              {globalTheme.schedule?.enabled && formatScheduleWindow(globalTheme.schedule.startDate, globalTheme.schedule.endDate) && (
                <p className="text-xs text-[var(--text-secondary)] tabular-nums break-words">
                  {formatScheduleWindow(globalTheme.schedule.startDate, globalTheme.schedule.endDate)}
                </p>
              )}
            </div>

            {/* Updated */}
            <div className="p-4 sm:p-5 min-w-0 space-y-1.5 sm:col-span-2 lg:col-span-1">
              <span className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-secondary)] block">
                Updated
              </span>
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Clock className="w-4 h-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.75} />
                <span className="text-sm sm:text-base font-semibold text-[var(--text-primary)] tabular-nums break-words">
                  {formatUpdatedTimestamp(globalTheme.updatedAt)}
                </span>
              </div>
              {globalTheme.updatedByName && (
                <p className="text-xs text-[var(--text-secondary)] break-words">
                  By {globalTheme.updatedByName}
                </p>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Theme Selection Grid — 1 col mobile / 2 col tablet / 4 col desktop (4x2) */}
      <section aria-labelledby="themes-heading" className="space-y-4 min-w-0">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 min-w-0">
          <div className="min-w-0">
            <h2
              id="themes-heading"
              className="text-base font-semibold text-[var(--text-primary)] tabular-nums"
            >
              Themes ({THEME_CATALOG.length})
            </h2>
            <p className="text-xs text-[var(--text-secondary)] mt-0.5">
              Preview locally in this tab or apply globally to all workspaces.
            </p>
          </div>

          {/* Dark Mode Pure Black Sidebar Surface Control */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="text-xs font-medium text-[var(--text-secondary)] inline-flex items-center gap-1.5">
              <PanelLeft className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
              Sidebar
            </span>
            <div
              role="group"
              aria-label="Dark mode sidebar surface"
              className="inline-flex rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] p-0.5"
            >
              <button
                type="button"
                onClick={() => setSidebarSurface('default')}
                aria-pressed={sidebarSurface === 'default'}
                className={cn(
                  'min-h-[36px] sm:min-h-[30px] px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-primary)]',
                  sidebarSurface === 'default'
                    ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] border border-[var(--border-default)]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
                )}
              >
                Default
              </button>
              <button
                type="button"
                onClick={() => setSidebarSurface('black')}
                aria-pressed={sidebarSurface === 'black'}
                className={cn(
                  'min-h-[36px] sm:min-h-[30px] px-2.5 text-xs font-medium rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-primary)]',
                  sidebarSurface === 'black'
                    ? 'bg-[#000000] text-[#FFFFFF] border border-[#2C2C38]'
                    : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
                )}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full bg-[#000000] border border-[#52525B] shrink-0"
                  aria-hidden="true"
                />
                Black
              </button>
            </div>
            {!isDarkAppearance && sidebarSurface === 'black' && (
              <span className="text-[11px] text-[var(--text-secondary)]">Dark modes only</span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch min-w-0">
          {THEME_CATALOG.map((theme) => {
            const isActiveBase = globalTheme.activeTheme === theme.id;
            const isScheduledOverride =
              globalTheme.isScheduledActive && globalTheme.schedule?.themeId === theme.id;
            const isPreviewing = previewTheme === theme.id;
            const isPendingThis = isThemeSaving && pendingTheme === theme.id;
            const isApplyDisabled = isThemeSaving || (isActiveBase && !hasFormChanges);
            const cardColors =
              theme.supportsDualAppearance && isDarkMode !== (theme.polarity === 'dark')
                ? (theme.alternateColorPreview || theme.colorPreview)
                : theme.colorPreview;
            const sidebarSwatch =
              sidebarSurface === 'black' && (theme.polarity === 'dark' || (theme.supportsDualAppearance && isDarkMode))
                ? '#000000'
                : cardColors.sidebar;

            return (
              <article
                key={theme.id}
                data-theme-card={theme.id}
                className={cn(
                  'flex flex-col h-full min-w-0 max-w-full rounded-xl border bg-[var(--surface-primary)] shadow-[var(--shadow)] transition-colors',
                  isActiveBase
                    ? 'border-[var(--ok)]'
                    : isPreviewing
                      ? 'border-[var(--text-primary)]'
                      : 'border-[var(--border-default)] hover:border-[var(--border-strong)]'
                )}
              >
                {/* Clean 4px Top Accent Bar (Zero fake skeleton bars) */}
                <div
                  className="h-1.5 w-full rounded-t-[11px]"
                  style={{ backgroundColor: cardColors.accent }}
                  aria-hidden="true"
                />

                {/* Card Body */}
                <div className="p-4 flex-1 flex flex-col gap-3 min-w-0">
                  {/* Compact Mode & Real Color Swatch Strip */}
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-[var(--border-default)] min-w-0">
                    <span className="text-[11px] font-medium text-[var(--text-secondary)] uppercase tracking-wide truncate">
                      {theme.category === 'festival' ? 'Festival' : 'Standard'} ·{' '}
                      {theme.supportsDualAppearance
                        ? 'Light / Dark'
                        : theme.polarity === 'dark'
                          ? 'Dark'
                          : 'Light'}
                    </span>
                    <div
                      className="flex items-center gap-1 shrink-0"
                      aria-label={`${theme.name} color swatches`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-[var(--border-strong)]"
                        style={{ backgroundColor: cardColors.bg }}
                        title="Background"
                      />
                      <span
                        className="w-3 h-3 rounded-full border border-[var(--border-strong)]"
                        style={{ backgroundColor: sidebarSwatch }}
                        title={sidebarSurface === 'black' && theme.polarity === 'dark' ? 'Sidebar (Black #000000)' : 'Sidebar'}
                      />
                      <span
                        className="w-3 h-3 rounded-full border border-[var(--border-strong)]"
                        style={{ backgroundColor: cardColors.accent }}
                        title="Accent"
                      />
                    </div>
                  </div>

                  {/* Icon / Artwork + Title + Description */}
                  <div className="flex items-start gap-3 min-w-0">
                    {theme.artwork ? (
                      <div className="w-9 h-9 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] flex items-center justify-center shrink-0 overflow-hidden">
                        {theme.artwork}
                      </div>
                    ) : (
                      <div
                        className="w-9 h-9 rounded-lg border flex items-center justify-center shrink-0"
                        style={{
                          backgroundColor: cardColors.bg,
                          borderColor: cardColors.border,
                          color: cardColors.text,
                        }}
                      >
                        {getThemeIcon(theme.id)}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-0.5">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)] leading-snug break-words">
                        {theme.name}
                      </h3>
                      {theme.greeting && (
                        <p className="text-[11px] font-medium text-[var(--text-primary)] opacity-85 leading-snug break-words">
                          {theme.greeting}
                        </p>
                      )}
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed break-words">
                        {theme.description}
                      </p>
                    </div>
                  </div>

                  {/* Status Pill Row */}
                  <div className="flex flex-wrap items-center gap-1.5 min-h-[22px] min-w-0">
                    {isActiveBase && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--ok)] bg-[var(--ok-soft)] px-2 py-0.5 rounded-md shrink-0">
                        <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={2} />
                        Active
                      </span>
                    )}
                    {isScheduledOverride && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--warn)] bg-[var(--warn-soft)] px-2 py-0.5 rounded-md shrink-0">
                        <CalendarCheck2 className="w-3 h-3 shrink-0" strokeWidth={2} />
                        Scheduled
                      </span>
                    )}
                    {isPreviewing && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium bg-[var(--text-primary)] text-[var(--surface-primary)] px-2 py-0.5 rounded-md shrink-0">
                        <Eye className="w-3 h-3 shrink-0" strokeWidth={2} />
                        Previewing
                      </span>
                    )}
                  </div>

                  {/* Uniformly Aligned Action Footer */}
                  <div className="mt-auto pt-3 border-t border-[var(--border-default)] flex items-center gap-2 min-w-0">
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => handleApplyTheme(theme.id)}
                      disabled={isApplyDisabled}
                      aria-busy={isPendingThis}
                      className={cn(
                        'flex-1 min-w-0 min-h-[40px] sm:min-h-[34px] text-xs font-medium rounded-lg cursor-pointer transition-colors',
                        isActiveBase && !hasFormChanges
                          ? 'bg-[var(--surface-secondary)] text-[var(--text-secondary)] border border-[var(--border-default)] hover:bg-[var(--surface-secondary)] disabled:opacity-100'
                          : enterprisePrimaryBtnClass
                      )}
                    >
                      {isPendingThis ? (
                        <>
                          <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin shrink-0" />
                          Applying
                        </>
                      ) : isActiveBase && !hasFormChanges ? (
                        <>
                          <CheckCircle2 className="w-3.5 h-3.5 mr-1.5 text-[var(--ok)] shrink-0" strokeWidth={2} />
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
                        'flex-1 min-w-0 min-h-[40px] sm:min-h-[34px] text-xs font-medium rounded-lg border-[var(--border-default)] cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--text-primary)]',
                        isPreviewing
                          ? 'bg-[var(--surface-secondary)] text-[var(--text-primary)] border-[var(--text-primary)]'
                          : 'bg-[var(--surface-primary)] text-[var(--text-primary)] hover:bg-[var(--surface-secondary)]'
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

      {/* Live Preview Metrics Frame — realistically bordered when simulating contrasting mode */}
      <Card className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] shadow-[var(--shadow)] min-w-0">
        <CardHeader className="p-4 sm:p-5 border-b border-[var(--border-default)]">
          <div className="flex flex-wrap items-center justify-between gap-3 min-w-0">
            <div className="min-w-0">
              <CardTitle className="text-sm sm:text-base font-semibold text-[var(--text-primary)]">
                Preview: {sandboxMeta.name}
              </CardTitle>
              <CardDescription className="text-xs text-[var(--text-secondary)] mt-0.5">
                {previewMeta
                  ? 'Local tab preview of the selected theme palette.'
                  : 'Live rendering of the active workspace theme.'}
              </CardDescription>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {isSimulatedContrastFrame && (
                <Badge
                  variant="outline"
                  className="text-[11px] font-medium border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-secondary)] rounded-md"
                >
                  Simulated {resolvedSandboxPolarity === 'dark' ? 'Dark' : 'Light'} Frame
                </Badge>
              )}
              <Badge
                variant="outline"
                className="text-[11px] font-medium border-[var(--border-default)] bg-[var(--surface-secondary)] text-[var(--text-primary)] rounded-md"
              >
                {previewMeta ? 'Preview Only' : 'Current Theme'}
              </Badge>
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-4 sm:p-5 space-y-4 min-w-0">
          {FESTIVAL_IDS.includes(sandboxMeta.id) && (
            <FestivalDecorations
              forcedTheme={sandboxMeta.id}
              forcedDarkMode={resolvedSandboxPolarity === 'dark'}
              customGreeting={customGreeting}
            />
          )}

          {sandboxMeta.id === 'christmas' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] min-w-0">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  Full-Screen Santa Flyby
                </p>
                <p className="text-[11px] text-[var(--text-secondary)] mt-0.5 leading-snug">
                  Flies across the entire viewport on diagonal, zigzag, and curved paths after 3 minutes of inactivity.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <label className="inline-flex items-center gap-2 min-h-[40px] sm:min-h-[34px] px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={showIdleSanta}
                    onChange={(e) => setShowIdleSanta(e.target.checked)}
                    aria-label="Show idle Santa animation"
                    className="w-4 h-4 rounded accent-[var(--text-primary)] cursor-pointer"
                  />
                  <span className="text-xs font-medium text-[var(--text-primary)] whitespace-nowrap">
                    Show idle Santa animation
                  </span>
                </label>

                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    const launched = triggerSantaTestFlyby();
                    if (launched) {
                      toast.info('Launching full-screen Santa flyby test.');
                    } else {
                      toast.error('Santa overlay is unavailable right now. Please refresh or disable reduced motion.');
                    }
                  }}
                  className="min-h-[40px] sm:min-h-[34px] px-3 text-xs font-medium rounded-lg border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Play className="w-3.5 h-3.5 mr-1.5 shrink-0" strokeWidth={1.75} />
                  Test Flyby
                </Button>
              </div>
            </div>
          )}

          {/* Framed Browser / Workspace Preview Viewport */}
          <div
            className="relative rounded-xl border overflow-hidden min-w-0"
            style={{
              backgroundColor: sandboxColors.bg,
              borderColor: sandboxColors.border,
              color: sandboxColors.text,
            }}
          >
            {sandboxMeta.id === 'christmas' && (
              <ChristmasSnowfall
                forceActive
                forceDarkMode={resolvedSandboxPolarity === 'dark'}
                maxParticles={24}
              />
            )}

            {/* Preview Window Chrome */}
            <div
              className="relative z-10 px-3.5 py-2 border-b flex items-center justify-between gap-2 min-w-0"
              style={{
                backgroundColor: sandboxSidebarColor,
                borderColor: sandboxColors.border,
                color: resolvedSandboxPolarity === 'dark' ? '#E2E8F0' : '#334155',
              }}
            >
              <div className="flex items-center gap-2 min-w-0">
                <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
                  <span className="w-2 h-2 rounded-full bg-current opacity-25" />
                  <span className="w-2 h-2 rounded-full bg-current opacity-25" />
                  <span className="w-2 h-2 rounded-full bg-current opacity-25" />
                </div>
                <span className="text-[11px] font-medium truncate">
                  MTS Lab · {sandboxMeta.name}
                  {sidebarSurface === 'black' && resolvedSandboxPolarity === 'dark' ? ' · Sidebar Black' : ''}
                </span>
              </div>
              <span
                className="text-[10px] font-medium uppercase tracking-wide shrink-0 opacity-75"
              >
                {resolvedSandboxPolarity === 'dark' ? 'Dark' : 'Light'}
              </span>
            </div>

            {/* Simulated Workspace Metrics */}
            <div className="relative z-10 p-3.5 sm:p-4 flex gap-3 min-w-0">
              {/* Compact Sidebar Swatch Rail */}
              <div
                className="hidden sm:flex w-10 shrink-0 rounded-lg border flex-col items-center py-2.5 gap-2"
                style={{
                  backgroundColor: sandboxSidebarColor,
                  borderColor: sandboxColors.border,
                }}
                aria-hidden="true"
              >
                <span
                  className="w-4 h-4 rounded-md"
                  style={{ backgroundColor: sandboxColors.accent }}
                />
                <span className="w-2.5 h-2.5 rounded-full bg-current opacity-25" />
                <span className="w-2.5 h-2.5 rounded-full bg-current opacity-25" />
              </div>

              {/* Queue / Completed / Pending Live Metrics */}
              <div className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  { label: 'Queue', value: '42 Units' },
                  { label: 'Completed', value: '18 Today' },
                  { label: 'Pending', value: '6 Urgent' },
                ].map((sample) => (
                  <div
                    key={sample.label}
                    className="p-3.5 rounded-lg border min-w-0"
                    style={{
                      backgroundColor: sandboxColors.card,
                      borderColor: sandboxColors.border,
                    }}
                  >
                    <span
                      className="text-xs font-medium block"
                      style={{ color: sandboxColors.muted }}
                    >
                      {sample.label}
                    </span>
                    <p
                      className="text-lg font-semibold mt-1 tabular-nums"
                      style={{ color: sandboxColors.text }}
                    >
                      {sample.value}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Festival Greeting & Scheduler — identical card rhythm & tokens */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 min-w-0">
        {/* Greeting Message */}
        <Card className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] shadow-[var(--shadow)] min-w-0 flex flex-col">
          <CardHeader className="p-4 sm:p-5 border-b border-[var(--border-default)]">
            <CardTitle className="text-sm sm:text-base font-semibold flex items-center gap-2 text-[var(--text-primary)]">
              <Calendar className="w-4 h-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.75} />
              Festival Greeting
            </CardTitle>
            <CardDescription className="text-xs text-[var(--text-secondary)] mt-0.5">
              Header message shown during active festival themes.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-4 sm:p-5 space-y-3 flex-1 min-w-0">
            <div className="space-y-1.5">
              <Label htmlFor="festival-greeting-input" className="text-xs font-medium text-[var(--text-primary)]">
                Greeting Text
              </Label>
              <Input
                id="festival-greeting-input"
                value={customGreeting}
                onChange={(e) => setCustomGreeting(e.target.value)}
                placeholder="Serving with Excellence & Precision at MTS Lab Kathmandu"
                className="mts-input-surface text-sm h-10 rounded-lg border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-primary)]"
              />
            </div>
            <p className="text-xs text-[var(--text-secondary)] flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>Leave blank to use the default festival greeting.</span>
            </p>
          </CardContent>
        </Card>

        {/* Festival Scheduler */}
        <Card className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] shadow-[var(--shadow)] min-w-0 flex flex-col">
          <CardHeader className="p-4 sm:p-5 border-b border-[var(--border-default)]">
            <div className="flex flex-wrap items-start justify-between gap-3 min-w-0">
              <div className="min-w-0">
                <CardTitle className="text-sm sm:text-base font-semibold flex items-center gap-2 text-[var(--text-primary)]">
                  <CalendarCheck2 className="w-4 h-4 text-[var(--text-secondary)] shrink-0" strokeWidth={1.75} />
                  Schedule
                </CardTitle>
                <CardDescription className="text-xs text-[var(--text-secondary)] mt-0.5">
                  Automate a festival theme in Asia/Kathmandu time.
                </CardDescription>
              </div>
              <label className="inline-flex items-center gap-2 min-h-[36px] sm:min-h-[30px] px-2.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={scheduleEnabled}
                  onChange={(e) => setScheduleEnabled(e.target.checked)}
                  className="w-4 h-4 rounded accent-[var(--text-primary)] cursor-pointer"
                />
                <span className="text-xs font-medium text-[var(--text-primary)]">Enabled</span>
              </label>
            </div>
          </CardHeader>

          <CardContent className="p-4 sm:p-5 space-y-3 flex-1 min-w-0">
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
                  <Label htmlFor="schedule-theme-select" className="text-xs font-medium text-[var(--text-primary)]">
                    Festival Theme
                  </Label>
                  <select
                    id="schedule-theme-select"
                    value={scheduleThemeId}
                    onChange={(e) => setScheduleThemeId(e.target.value as ThemeId)}
                    className="mts-input-surface w-full text-sm h-10 px-3 rounded-lg border border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-primary)]"
                  >
                    <option value="dashain">Dashain Festival</option>
                    <option value="tihar">Tihar Festival</option>
                    <option value="holi">Holi Festival</option>
                    <option value="nepali-new-year">Nepali New Year</option>
                    <option value="christmas">Christmas Festival</option>
                    <option value="international-new-year">International New Year</option>
                    <option value="chhath">Chhath Puja</option>
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="schedule-start-input" className="text-xs font-medium text-[var(--text-primary)]">
                      Start Date (NPT)
                    </Label>
                    <Input
                      id="schedule-start-input"
                      type="date"
                      value={extractDateInputValue(scheduleStart)}
                      onChange={(e) => setScheduleStart(toKathmanduStartIso(e.target.value))}
                      className="mts-input-surface text-sm h-10 rounded-lg font-mono tabular-nums border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-primary)]"
                    />
                  </div>

                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="schedule-end-input" className="text-xs font-medium text-[var(--text-primary)]">
                      End Date (NPT)
                    </Label>
                    <Input
                      id="schedule-end-input"
                      type="date"
                      value={extractDateInputValue(scheduleEnd)}
                      onChange={(e) => setScheduleEnd(toKathmanduEndIso(e.target.value))}
                      className="mts-input-surface text-sm h-10 rounded-lg font-mono tabular-nums border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-primary)]"
                    />
                  </div>
                </div>

                <p className="text-xs text-[var(--text-secondary)]">
                  Reverts to {activeBaseMeta.name} automatically after the window ends.
                </p>
              </>
            ) : (
              <div className="p-4 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border-default)] text-center h-full flex flex-col items-center justify-center">
                <Clock className="w-5 h-5 mb-1.5 text-[var(--text-secondary)]" strokeWidth={1.75} />
                <p className="text-xs font-medium text-[var(--text-primary)]">Schedule Off</p>
                <p className="text-xs text-[var(--text-secondary)] mt-0.5">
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
