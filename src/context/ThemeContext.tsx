import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { api } from '@/services/api';
import { useRealtimeSync } from '@/services/realtime';
import { toast } from 'sonner';

export type ThemeId =
  | 'light'
  | 'dark'
  | 'night'
  | 'neutral-default'
  | 'dashain'
  | 'tihar'
  | 'holi'
  | 'nepali-new-year'
  | 'christmas'
  | 'international-new-year'
  | 'chhath';

export type ThemePreference = ThemeId | 'system' | 'global';

export type SidebarSurface = 'default' | 'black';

export type FestivalType =
  | 'dashain'
  | 'tihar'
  | 'holi'
  | 'nepali-new-year'
  | 'christmas'
  | 'international-new-year'
  | 'chhath';

export interface FestivalSchedule {
  enabled: boolean;
  themeId: ThemeId;
  startDate: string;
  endDate: string;
}

export interface GlobalThemeConfig {
  activeTheme: ThemeId;
  effectiveTheme: ThemeId;
  festivalGreeting: string;
  customMessage?: string;
  schedule?: FestivalSchedule;
  isScheduledActive: boolean;
  // Backward compatibility fields:
  festivalModeEnabled: boolean;
  activeFestival: FestivalType;
  updatedAt: string;
  updatedBy?: string | null;
  updatedByName?: string | null;
}

// ActiveTheme for backward compatibility with existing components
export type ActiveTheme =
  | 'light'
  | 'dark'
  | 'night'
  | 'neutral-default'
  | 'dashain'
  | 'tihar'
  | 'holi'
  | 'nepali-new-year'
  | 'christmas'
  | 'international-new-year'
  | 'chhath'
  | 'festival-holi'
  | 'festival-dashain'
  | 'festival-tihar'
  | 'festival-nepali-new-year'
  | 'festival-christmas'
  | 'festival-international-new-year'
  | 'festival-chhath';

interface ThemeContextType {
  userPreference: ThemePreference;
  sidebarSurface: SidebarSurface;
  setSidebarSurface: (surface: SidebarSurface) => void;
  showIdleSanta: boolean;
  setShowIdleSanta: (enabled: boolean) => void;
  globalTheme: GlobalThemeConfig;
  effectiveTheme: ThemeId;
  isDarkMode: boolean;
  isNightMode: boolean;
  supportsAppearanceSwitch: boolean;
  isFestivalEnforced: boolean;
  isScheduledActive: boolean;
  previewTheme: ThemeId | null;
  setPreviewTheme: (t: ThemeId | null) => void;
  // Legacy alias for compatibility:
  previewFestival: FestivalType | null;
  setPreviewFestival: (f: FestivalType | null) => void;
  setUserPreference: (preference: ThemePreference) => void;
  applyGlobalTheme: (
    themeId: ThemeId,
    options?: {
      festivalGreeting?: string;
      customMessage?: string;
      schedule?: FestivalSchedule;
    }
  ) => Promise<boolean>;
  resetToDefault: () => Promise<boolean>;
  cancelPreview: () => void;
  setGlobalFestival: (updates: Partial<GlobalThemeConfig>) => Promise<boolean>;
  refreshGlobalTheme: () => Promise<GlobalThemeConfig | null>;
  isThemeLoading: boolean;
  isThemeSaving: boolean;
  pendingTheme: ThemeId | null;
  themeError: string | null;
}

const DEFAULT_GLOBAL_THEME: GlobalThemeConfig = {
  activeTheme: 'neutral-default',
  effectiveTheme: 'neutral-default',
  festivalGreeting: 'Serving with Excellence & Precision at MTS Lab Kathmandu',
  customMessage: 'Mobile Technology Station — Chip-Level Smartphone Hardware Lab',
  schedule: {
    enabled: false,
    themeId: 'dashain',
    startDate: '',
    endDate: '',
  },
  isScheduledActive: false,
  festivalModeEnabled: false,
  activeFestival: 'dashain',
  updatedAt: '',
  updatedBy: null,
  updatedByName: null,
};

export const MTSLAB_GLOBAL_THEME_STORAGE_KEY = 'mtslab-global-theme';
export const MTSLAB_THEME_PREFERENCE_STORAGE_KEY = 'mtslab-theme-preference';
export const MTSLAB_SIDEBAR_SURFACE_STORAGE_KEY = 'mtslab-sidebar-surface';
export const MTSLAB_SHOW_IDLE_SANTA_STORAGE_KEY = 'mtslab-christmas-idle-santa';

export const VALID_THEME_IDS: readonly ThemeId[] = [
  'light',
  'dark',
  'night',
  'neutral-default',
  'dashain',
  'tihar',
  'holi',
  'nepali-new-year',
  'christmas',
  'international-new-year',
  'chhath',
] as const;

export const FESTIVAL_THEME_IDS: readonly ThemeId[] = [
  'dashain',
  'tihar',
  'holi',
  'nepali-new-year',
  'christmas',
  'international-new-year',
  'chhath',
] as const;

export const DUAL_APPEARANCE_FESTIVAL_THEMES: readonly ThemeId[] = [
  'dashain',
  'tihar',
  'holi',
  'nepali-new-year',
  'christmas',
  'international-new-year',
  'chhath',
] as const;

export function resolveThemeIsDark(
  themeId: ThemeId,
  userPreference: ThemePreference,
  systemIsDark: boolean
): boolean {
  if (DUAL_APPEARANCE_FESTIVAL_THEMES.includes(themeId)) {
    if (userPreference === 'dark' || userPreference === 'night') return true;
    if (userPreference === 'light' || userPreference === 'neutral-default') return false;
    if (userPreference === 'system') return systemIsDark;
    return themeId === 'tihar' || themeId === 'international-new-year';
  }
  return themeId === 'dark' || themeId === 'night';
}

function normalizeClientSchedule(raw: any): FestivalSchedule {
  const themeId: ThemeId = raw?.themeId && VALID_THEME_IDS.includes(raw.themeId)
    ? raw.themeId
    : 'dashain';
  return {
    enabled: Boolean(raw?.enabled),
    themeId,
    startDate: typeof raw?.startDate === 'string' ? raw.startDate : '',
    endDate: typeof raw?.endDate === 'string' ? raw.endDate : '',
  };
}

function normalizeClientThemeConfig(data: any): GlobalThemeConfig {
  const activeTheme: ThemeId = (data?.activeTheme && VALID_THEME_IDS.includes(data.activeTheme))
    ? data.activeTheme
    : ((data?.festivalModeEnabled && data?.activeFestival && VALID_THEME_IDS.includes(data.activeFestival))
      ? data.activeFestival
      : 'neutral-default');
  const effectiveTheme: ThemeId = (data?.effectiveTheme && VALID_THEME_IDS.includes(data.effectiveTheme))
    ? data.effectiveTheme
    : activeTheme;
  const isFestival = FESTIVAL_THEME_IDS.includes(effectiveTheme);

  return {
    activeTheme,
    effectiveTheme,
    festivalGreeting: typeof data?.festivalGreeting === 'string' && data.festivalGreeting.trim()
      ? data.festivalGreeting
      : DEFAULT_GLOBAL_THEME.festivalGreeting,
    customMessage: typeof data?.customMessage === 'string' && data.customMessage.trim()
      ? data.customMessage
      : DEFAULT_GLOBAL_THEME.customMessage,
    schedule: normalizeClientSchedule(data?.schedule),
    isScheduledActive: Boolean(data?.isScheduledActive),
    festivalModeEnabled: isFestival,
    activeFestival: (isFestival ? effectiveTheme : 'dashain') as FestivalType,
    updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : '',
    updatedBy: typeof data?.updatedBy === 'string' ? data.updatedBy : null,
    updatedByName: typeof data?.updatedByName === 'string' ? data.updatedByName : null,
  };
}

function hasCachedGlobalTheme(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Boolean(localStorage.getItem(MTSLAB_GLOBAL_THEME_STORAGE_KEY));
  } catch {
    return false;
  }
}

function getCachedGlobalTheme(): GlobalThemeConfig {
  if (typeof window === 'undefined') return DEFAULT_GLOBAL_THEME;
  try {
    const raw = localStorage.getItem(MTSLAB_GLOBAL_THEME_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        return normalizeClientThemeConfig(parsed);
      }
    }
  } catch (e) {
    console.warn('[THEME HYDRATION PARSE WARN]', e);
  }
  return DEFAULT_GLOBAL_THEME;
}

function persistGlobalThemeCache(config: GlobalThemeConfig): void {
  try {
    localStorage.setItem(MTSLAB_GLOBAL_THEME_STORAGE_KEY, JSON.stringify(config));
  } catch (_) {}
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isMountedRef = useRef(true);
  const refreshSeqRef = useRef(0);
  const mutationVersionRef = useRef(0);
  const isMutatingRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // 1. User's personal preference (stored locally per browser/profile)
  const [userPreference, setUserPreferenceState] = useState<ThemePreference>(() => {
    if (typeof window === 'undefined') return 'global';
    try {
      const saved = localStorage.getItem(MTSLAB_THEME_PREFERENCE_STORAGE_KEY) as ThemePreference;
      if (saved && [
        'light', 'dark', 'night', 'neutral-default', 'dashain', 'tihar', 'holi', 'nepali-new-year', 'christmas', 'international-new-year', 'system', 'global'
      ].includes(saved)) {
        return saved;
      }
    } catch (_) {}
    return 'global';
  });

  // Optional pure black sidebar surface preference (dark modes only)
  const [sidebarSurface, setSidebarSurfaceState] = useState<SidebarSurface>(() => {
    if (typeof window === 'undefined') return 'default';
    try {
      const saved = localStorage.getItem(MTSLAB_SIDEBAR_SURFACE_STORAGE_KEY);
      if (saved === 'black' || saved === 'default') return saved;
    } catch (_) {}
    return 'default';
  });

  const setSidebarSurface = useCallback((surface: SidebarSurface) => {
    const next: SidebarSurface = surface === 'black' ? 'black' : 'default';
    setSidebarSurfaceState(next);
    try {
      localStorage.setItem(MTSLAB_SIDEBAR_SURFACE_STORAGE_KEY, next);
    } catch (_) {}
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    if (sidebarSurface === 'black') {
      root.setAttribute('data-sidebar-surface', 'black');
    } else {
      root.removeAttribute('data-sidebar-surface');
    }
  }, [sidebarSurface]);

  // Individual user preference: show idle Santa flyby animation during Christmas (default enabled)
  const [showIdleSanta, setShowIdleSantaState] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    try {
      const saved = localStorage.getItem(MTSLAB_SHOW_IDLE_SANTA_STORAGE_KEY);
      if (saved === 'false') return false;
      if (saved === 'true') return true;
    } catch (_) {}
    return true;
  });

  const setShowIdleSanta = useCallback((enabled: boolean) => {
    const next = Boolean(enabled);
    setShowIdleSantaState(next);
    try {
      localStorage.setItem(MTSLAB_SHOW_IDLE_SANTA_STORAGE_KEY, String(next));
    } catch (_) {}
  }, []);

  // Real-time Operating System Color-Scheme Tracking for System Preference
  const [systemIsDark, setSystemIsDark] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    const handleSystemChange = (e: MediaQueryListEvent) => {
      setSystemIsDark(e.matches);
    };
    mediaQuery.addEventListener('change', handleSystemChange);
    return () => mediaQuery.removeEventListener('change', handleSystemChange);
  }, []);

  // 2. Authoritative Global Theme Configuration from server, pre-hydrated from localStorage to prevent FOUC
  const [globalTheme, setGlobalTheme] = useState<GlobalThemeConfig>(() => getCachedGlobalTheme());
  const [isThemeLoading, setIsThemeLoading] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return !hasCachedGlobalTheme();
  });
  const [isThemeSaving, setIsThemeSaving] = useState(false);
  const [pendingTheme, setPendingTheme] = useState<ThemeId | null>(null);
  const [themeError, setThemeError] = useState<string | null>(null);

  // 3. Super Admin local preview state (NEVER persists, NEVER mutates globalTheme or updatedAt)
  const [previewTheme, setPreviewTheme] = useState<ThemeId | null>(null);

  // Fetch authoritative global theme config from server (always bypasses 15s client GET cache)
  const refreshGlobalTheme = useCallback(async (): Promise<GlobalThemeConfig | null> => {
    const requestSeq = ++refreshSeqRef.current;
    const observedMutationVersion = mutationVersionRef.current;
    try {
      const data = await api.get('/public/system-theme', { forceFresh: true });
      // Drop stale response if a newer refresh started or a mutation succeeded while in flight
      if (
        !isMountedRef.current ||
        requestSeq !== refreshSeqRef.current ||
        observedMutationVersion !== mutationVersionRef.current
      ) {
        return null;
      }
      if (data && typeof data === 'object') {
        const newConfig = normalizeClientThemeConfig(data);
        setGlobalTheme(newConfig);
        setThemeError(null);
        persistGlobalThemeCache(newConfig);
        return newConfig;
      }
      return null;
    } catch (err: any) {
      if (
        !isMountedRef.current ||
        requestSeq !== refreshSeqRef.current ||
        observedMutationVersion !== mutationVersionRef.current
      ) {
        return null;
      }
      console.warn('[THEME HYDRATION NOTICE] Server unreachable; maintaining persisted local theme:', err);
      if (!hasCachedGlobalTheme()) {
        setThemeError(err?.message || 'Unable to load system theme configuration.');
      }
      return null;
    } finally {
      if (isMountedRef.current && requestSeq === refreshSeqRef.current) {
        setIsThemeLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    refreshGlobalTheme();

    // Periodic safety check every 45s on visible tabs to keep staff workstations synchronized
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (isMutatingRef.current) return;
      refreshGlobalTheme();
    }, 45000);
    return () => clearInterval(interval);
  }, [refreshGlobalTheme]);

  // Real-time synchronization: when Super Admin updates theme, all connected clients update immediately
  useRealtimeSync(['system_theme', 'systemtheme', 'appsetting'], () => {
    if (isMutatingRef.current) return;
    refreshGlobalTheme();
  });

  // Determine effective theme with strict priority:
  // 1. Preview mode (Super Admin only, local testing in current tab)
  // 2. User's personal preference if explicitly opted-in (and not festival enforced)
  // 3. Super Admin Authoritative Global Theme (if festival theme is active or default)
  const isFestivalEnforced = globalTheme.festivalModeEnabled || FESTIVAL_THEME_IDS.includes(globalTheme.effectiveTheme);
  const isScheduledActive = globalTheme.isScheduledActive;

  const effectiveTheme: ThemeId = useMemo(() => {
    // 1. Super Admin local preview overrides everything in current tab
    if (previewTheme) {
      return previewTheme;
    }

    // 2. If user selected a personal override AND festival is not actively enforced
    if (userPreference !== 'global' && !isFestivalEnforced) {
      if (userPreference === 'system') {
        return systemIsDark ? 'dark' : 'light';
      }
      if (['light', 'dark', 'night', 'neutral-default'].includes(userPreference)) {
        return userPreference as ThemeId;
      }
    }

    // 3. Default: authoritatively follow global theme configured by Super Admin
    return globalTheme.effectiveTheme || globalTheme.activeTheme || 'neutral-default';
  }, [previewTheme, globalTheme, userPreference, isFestivalEnforced, systemIsDark]);

  const supportsAppearanceSwitch = useMemo(() => {
    return (
      DUAL_APPEARANCE_FESTIVAL_THEMES.includes(effectiveTheme) ||
      !isFestivalEnforced
    );
  }, [effectiveTheme, isFestivalEnforced]);

  const isDarkMode = useMemo(
    () => resolveThemeIsDark(effectiveTheme, userPreference, systemIsDark),
    [effectiveTheme, userPreference, systemIsDark]
  );

  const isNightMode = useMemo(
    () =>
      effectiveTheme === 'night' ||
      (DUAL_APPEARANCE_FESTIVAL_THEMES.includes(effectiveTheme) && userPreference === 'night'),
    [effectiveTheme, userPreference]
  );

  // Apply theme classes to <html> root element
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;

    root.classList.remove(
      'dark',
      'theme-light',
      'theme-night',
      'theme-neutral-default',
      'theme-festival',
      'theme-festival-dashain',
      'theme-festival-tihar',
      'theme-festival-holi',
      'theme-festival-nepali-new-year',
      'theme-festival-christmas',
      'theme-festival-international-new-year',
      'theme-festival-chhath'
    );

    const resolvedMode = isNightMode ? 'night' : isDarkMode ? 'dark' : 'light';
    root.setAttribute('data-theme', resolvedMode);
    root.setAttribute('data-theme-id', effectiveTheme);
    root.style.colorScheme = isDarkMode ? 'dark' : 'light';

    const metaThemeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (metaThemeColor) {
      let metaHex = isDarkMode ? '#111116' : '#F3F3F6';
      if (effectiveTheme === 'night') metaHex = '#070709';
      else if (effectiveTheme === 'dashain') metaHex = isNightMode ? '#090707' : isDarkMode ? '#141010' : '#FCF6EE';
      else if (effectiveTheme === 'tihar') metaHex = isNightMode ? '#06080D' : isDarkMode ? '#0B0F17' : '#FCF8F0';
      else if (effectiveTheme === 'holi') metaHex = isNightMode ? '#090609' : isDarkMode ? '#140F14' : '#FDF6FA';
      else if (effectiveTheme === 'nepali-new-year') metaHex = isNightMode ? '#060A08' : isDarkMode ? '#0D1411' : '#F7FAF5';
      else if (effectiveTheme === 'christmas') metaHex = isNightMode ? '#070B08' : isDarkMode ? '#101813' : '#F7F9F7';
      else if (effectiveTheme === 'international-new-year') metaHex = isNightMode ? '#07090F' : isDarkMode ? '#10182B' : '#F7F7FA';
      else if (effectiveTheme === 'chhath') metaHex = isNightMode ? '#060B12' : isDarkMode ? '#0B1626' : '#FFF7F0';
      metaThemeColor.setAttribute('content', metaHex);
    }

    switch (effectiveTheme) {
      case 'light':
        root.classList.add('theme-light');
        break;
      case 'dark':
        root.classList.add('dark');
        break;
      case 'night':
        root.classList.add('dark', 'theme-night');
        break;
      case 'neutral-default':
        root.classList.add('theme-neutral-default');
        break;
      case 'dashain':
      case 'tihar':
      case 'holi':
      case 'nepali-new-year':
      case 'christmas':
      case 'international-new-year':
      case 'chhath':
        root.classList.add('theme-festival', `theme-festival-${effectiveTheme}`);
        if (isNightMode) {
          root.classList.add('dark', 'theme-night');
        } else if (isDarkMode) {
          root.classList.add('dark');
        } else {
          root.classList.add('theme-light');
        }
        break;
      default:
        root.classList.add('theme-neutral-default');
        break;
    }
  }, [effectiveTheme, isDarkMode, isNightMode]);

  // User preference setter with persistent storage
  const setUserPreference = useCallback((preference: ThemePreference) => {
    const isDualActive = DUAL_APPEARANCE_FESTIVAL_THEMES.includes(effectiveTheme);
    if (isFestivalEnforced && preference !== 'global') {
      if (!isDualActive) {
        toast.info('Festival theme is active globally. Personal preferences resume when it ends.');
        return;
      }
      if (!['light', 'dark', 'night', 'system'].includes(preference)) {
        toast.info('Seasonal festival stays active. Choose Light, Dark, Night, or System appearance.');
        return;
      }
    }
    setUserPreferenceState(preference);
    try {
      localStorage.setItem(MTSLAB_THEME_PREFERENCE_STORAGE_KEY, preference);
    } catch (_) {}
  }, [isFestivalEnforced, effectiveTheme]);

  // Super Admin action: persist theme strictly from authoritative server response (no premature optimistic write)
  const applyGlobalTheme = useCallback(async (
    themeId: ThemeId,
    options?: {
      festivalGreeting?: string;
      customMessage?: string;
      schedule?: FestivalSchedule;
    }
  ): Promise<boolean> => {
    if (!VALID_THEME_IDS.includes(themeId)) {
      toast.error(`Invalid theme '${themeId}'.`);
      return false;
    }

    if (isMutatingRef.current) {
      return false;
    }

    isMutatingRef.current = true;
    if (isMountedRef.current) {
      setIsThemeSaving(true);
      setPendingTheme(themeId);
    }

    try {
      const payload: Record<string, any> = {
        activeTheme: themeId,
      };
      if (options?.festivalGreeting !== undefined) {
        payload.festivalGreeting = options.festivalGreeting;
      }
      if (options?.customMessage !== undefined) {
        payload.customMessage = options.customMessage;
      }
      if (options?.schedule !== undefined) {
        payload.schedule = options.schedule;
      }

      const res: any = await api.post('/admin/system-theme', payload);
      if (res && res.themeConfig) {
        const persisted = normalizeClientThemeConfig(res.themeConfig);
        mutationVersionRef.current += 1;
        refreshSeqRef.current += 1;
        persistGlobalThemeCache(persisted);
        if (isMountedRef.current) {
          setGlobalTheme(persisted);
          setThemeError(null);
          setPreviewTheme(null);
        }
        toast.success(res.message || 'Global theme updated.');
        return true;
      }
      throw new Error(res?.error || 'Failed to update theme configuration.');
    } catch (err: any) {
      console.error('[APPLY GLOBAL THEME ERROR]', err);
      toast.error(err?.message || 'Failed to apply theme. Previous theme remains active.');
      return false;
    } finally {
      isMutatingRef.current = false;
      if (isMountedRef.current) {
        setIsThemeSaving(false);
        setPendingTheme(null);
      }
    }
  }, []);

  // Super Admin action: reset to Neutral Default and disable festival schedule
  const resetToDefault = useCallback(async (): Promise<boolean> => {
    if (isMutatingRef.current) {
      return false;
    }

    isMutatingRef.current = true;
    if (isMountedRef.current) {
      setIsThemeSaving(true);
      setPendingTheme('neutral-default');
    }

    try {
      const res: any = await api.post('/admin/system-theme', {
        activeTheme: 'neutral-default',
        festivalGreeting: DEFAULT_GLOBAL_THEME.festivalGreeting,
        schedule: { enabled: false, themeId: 'dashain', startDate: '', endDate: '' },
      });
      if (res && res.themeConfig) {
        const persisted = normalizeClientThemeConfig(res.themeConfig);
        mutationVersionRef.current += 1;
        refreshSeqRef.current += 1;
        persistGlobalThemeCache(persisted);
        if (isMountedRef.current) {
          setGlobalTheme(persisted);
          setThemeError(null);
          setPreviewTheme(null);
        }
        toast.success('Theme reset to Neutral Default.');
        return true;
      }
      throw new Error(res?.error || 'Failed to reset theme.');
    } catch (err: any) {
      console.error('[RESET GLOBAL THEME ERROR]', err);
      toast.error(err?.message || 'Failed to reset theme.');
      return false;
    } finally {
      isMutatingRef.current = false;
      if (isMountedRef.current) {
        setIsThemeSaving(false);
        setPendingTheme(null);
      }
    }
  }, []);

  // Cancel local preview without affecting server state or updated timestamp
  const cancelPreview = useCallback(() => {
    setPreviewTheme(null);
    toast.info('Preview exited.');
  }, []);

  // Legacy setGlobalFestival adapter
  const setGlobalFestival = useCallback(async (updates: Partial<GlobalThemeConfig>): Promise<boolean> => {
    return applyGlobalTheme(
      updates.activeTheme || (updates.festivalModeEnabled && updates.activeFestival ? updates.activeFestival : 'neutral-default'),
      {
        festivalGreeting: updates.festivalGreeting,
        customMessage: updates.customMessage,
        schedule: updates.schedule,
      }
    );
  }, [applyGlobalTheme]);

  // Legacy previewFestival adapter
  const previewFestival = useMemo<FestivalType | null>(() => {
    if (previewTheme && FESTIVAL_THEME_IDS.includes(previewTheme)) {
      return previewTheme as FestivalType;
    }
    return null;
  }, [previewTheme]);

  const setPreviewFestival = useCallback((f: FestivalType | null) => {
    setPreviewTheme(f as ThemeId | null);
  }, []);

  const contextValue = useMemo<ThemeContextType>(
    () => ({
      userPreference,
      sidebarSurface,
      setSidebarSurface,
      showIdleSanta,
      setShowIdleSanta,
      globalTheme,
      effectiveTheme,
      isDarkMode,
      isNightMode,
      supportsAppearanceSwitch,
      isFestivalEnforced,
      isScheduledActive,
      previewTheme,
      setPreviewTheme,
      previewFestival,
      setPreviewFestival,
      setUserPreference,
      applyGlobalTheme,
      resetToDefault,
      cancelPreview,
      setGlobalFestival,
      refreshGlobalTheme,
      isThemeLoading,
      isThemeSaving,
      pendingTheme,
      themeError,
    }),
    [
      userPreference,
      sidebarSurface,
      setSidebarSurface,
      showIdleSanta,
      setShowIdleSanta,
      globalTheme,
      effectiveTheme,
      isDarkMode,
      isNightMode,
      supportsAppearanceSwitch,
      isFestivalEnforced,
      isScheduledActive,
      previewTheme,
      previewFestival,
      setPreviewFestival,
      setUserPreference,
      applyGlobalTheme,
      resetToDefault,
      cancelPreview,
      setGlobalFestival,
      refreshGlobalTheme,
      isThemeLoading,
      isThemeSaving,
      pendingTheme,
      themeError,
    ]
  );

  return (
    <ThemeContext.Provider value={contextValue}>
      {children}
    </ThemeContext.Provider>
  );
};

export function useAppTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useAppTheme must be used within a ThemeProvider');
  }
  return context;
}

export const useTheme = useAppTheme;
