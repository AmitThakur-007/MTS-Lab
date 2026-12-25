import fs from 'fs';
import path from 'path';
import { broadcastServerChange } from './realtimeSync';
import { serverCache } from './serverCache';
import { supabaseAdmin } from '../config/supabase';
import { isLocalSnapshotEnabled } from '../utils/localSnapshot';

export type GlobalThemeId =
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

export const VALID_THEMES: readonly GlobalThemeId[] = [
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

export const FESTIVAL_THEMES: readonly GlobalThemeId[] = [
  'dashain',
  'tihar',
  'holi',
  'nepali-new-year',
  'christmas',
  'international-new-year',
  'chhath',
] as const;

export interface FestivalSchedule {
  enabled: boolean;
  themeId: GlobalThemeId;
  startDate: string; // ISO string (Asia/Kathmandu)
  endDate: string;   // ISO string (Asia/Kathmandu)
}

export interface SystemThemeConfig {
  activeTheme: GlobalThemeId;
  effectiveTheme: GlobalThemeId;
  festivalGreeting: string;
  customMessage?: string;
  schedule?: FestivalSchedule;
  isScheduledActive: boolean;
  // Backward compatibility fields:
  festivalModeEnabled: boolean;
  activeFestival: 'dashain' | 'tihar' | 'holi' | 'nepali-new-year' | 'christmas' | 'international-new-year' | 'chhath';
  updatedAt: string;
  updatedBy?: string | null;
  updatedByName?: string | null;
}

export const DEFAULT_FESTIVAL_GREETINGS: Record<string, string> = {
  dashain: 'बडा दशैंको हार्दिक मंगलमय शुभकामना | Happy Dashain - Celebrating Prosperity & Renewal',
  tihar: 'शुभ दीपावली तथा तिहारको हार्दिक शुभकामना | Happy Tihar & Deepawali - Festival of Lights',
  holi: 'होली पर्वको हार्दिक शुभकामना | Happy Holi - Festival of Vibrant Colors & Joy',
  'nepali-new-year': 'नयाँ वर्षको हार्दिक मंगलमय शुभकामना | Happy Nepali New Year - Fresh Beginnings',
  christmas: 'Merry Christmas | Celebrate the Season with Excellence at MTS Lab Kathmandu',
  'international-new-year': 'Happy New Year | Welcome the New Year with Precision & Growth at MTS Lab Kathmandu',
  chhath: 'छठ पर्वको शुभकामना | Happy Chhath Puja — Warmth & Gratitude',
};

const DEFAULT_CONFIG: SystemThemeConfig = {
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

let cachedConfig: SystemThemeConfig | null = null;
let systemThemeTableSupported: boolean | null = null;

function isMissingTableError(err: any): boolean {
  if (!err) return false;
  const code = String(err.code || '').toUpperCase();
  const msg = String(err.message || err.details || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    (msg.includes('relation') && msg.includes('does not exist'))
  );
}

function getConfigCandidatePaths(): string[] {
  if (!isLocalSnapshotEnabled()) {
    return [];
  }
  const paths: string[] = [];
  try {
    paths.push(path.join(process.cwd(), 'data', 'system_theme.json'));
  } catch (_) {}
  try {
    const tmpDir = process.env.TEMP || process.env.TMPDIR || '/tmp';
    paths.push(path.join(tmpDir, 'system_theme.json'));
  } catch (_) {}
  return paths;
}

function persistToFile(config: SystemThemeConfig): void {
  if (!isLocalSnapshotEnabled()) {
    return;
  }
  const candidates = getConfigCandidatePaths();
  for (const filePath of candidates) {
    try {
      const dir = path.dirname(filePath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(filePath, JSON.stringify(config, null, 2), 'utf-8');
    } catch (_) {
      // Continue to next candidate if directory is read-only
    }
  }
}

function readFromFile(): Partial<SystemThemeConfig> | null {
  if (!isLocalSnapshotEnabled()) {
    return null;
  }
  const candidates = getConfigCandidatePaths();
  for (const filePath of candidates) {
    try {
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    } catch (_) {}
  }
  return null;
}

/**
 * Parses an ISO or date-only string using Asia/Kathmandu (+05:45) when no explicit
 * timezone offset is present, preventing UTC drift on cloud containers.
 */
export function parseKathmanduTimestamp(value?: string | null): number {
  if (!value) return NaN;
  const trimmed = String(value).trim();
  if (!trimmed) return NaN;

  // Date-only (YYYY-MM-DD): treat as start of day in Asia/Kathmandu (+05:45)
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(`${trimmed}T00:00:00+05:45`).getTime();
  }

  // Already carries explicit timezone designator (Z or +/-HH:MM or +/-HHMM)
  if (/(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(trimmed)) {
    return new Date(trimmed).getTime();
  }

  // Naive datetime (e.g. 2026-10-15T00:00:00 or 2026-10-15T23:59:59): anchor to Asia/Kathmandu
  if (/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/.test(trimmed)) {
    return new Date(`${trimmed.replace(' ', 'T')}+05:45`).getTime();
  }

  return new Date(trimmed).getTime();
}

/**
 * Checks if a schedule interval is currently active using Asia/Kathmandu authoritative time.
 * Interval rule: Start-inclusive [start, end) End-exclusive.
 */
export function isScheduleActiveNow(schedule?: FestivalSchedule, nowMs: number = Date.now()): boolean {
  if (!schedule || !schedule.enabled || !schedule.startDate || !schedule.endDate) {
    return false;
  }

  try {
    const start = parseKathmanduTimestamp(schedule.startDate);
    const end = parseKathmanduTimestamp(schedule.endDate);
    if (isNaN(start) || isNaN(end) || start >= end) {
      return false;
    }

    return nowMs >= start && nowMs < end;
  } catch {
    return false;
  }
}

function resolveEffectiveTheme(
  baseTheme: GlobalThemeId,
  schedule?: FestivalSchedule
): { effectiveTheme: GlobalThemeId; isScheduledActive: boolean } {
  if (isScheduleActiveNow(schedule)) {
    return { effectiveTheme: schedule!.themeId, isScheduledActive: true };
  }
  return { effectiveTheme: baseTheme, isScheduledActive: false };
}

function normalizeThemeConfig(parsed: any): SystemThemeConfig {
  let activeTheme: GlobalThemeId = 'neutral-default';
  if (parsed.activeTheme && VALID_THEMES.includes(parsed.activeTheme)) {
    activeTheme = parsed.activeTheme;
  } else if (parsed.festivalModeEnabled && parsed.activeFestival && VALID_THEMES.includes(parsed.activeFestival)) {
    activeTheme = parsed.activeFestival;
  }

  const rawSchedule = parsed.schedule ?? parsed.scheduleJson;
  const schedule: FestivalSchedule = {
    enabled: Boolean(rawSchedule?.enabled),
    themeId: rawSchedule?.themeId && VALID_THEMES.includes(rawSchedule.themeId)
      ? rawSchedule.themeId
      : 'dashain',
    startDate: rawSchedule?.startDate ? String(rawSchedule.startDate) : '',
    endDate: rawSchedule?.endDate ? String(rawSchedule.endDate) : '',
  };

  const { effectiveTheme, isScheduledActive } = resolveEffectiveTheme(activeTheme, schedule);
  const isFestival = FESTIVAL_THEMES.includes(effectiveTheme);

  return {
    activeTheme,
    effectiveTheme,
    festivalGreeting: parsed.festivalGreeting || (isFestival ? DEFAULT_FESTIVAL_GREETINGS[effectiveTheme] : DEFAULT_CONFIG.festivalGreeting),
    customMessage: parsed.customMessage || DEFAULT_CONFIG.customMessage,
    schedule,
    isScheduledActive,
    festivalModeEnabled: isFestival,
    activeFestival: (isFestival ? effectiveTheme : 'dashain') as any,
    updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : '',
    updatedBy: parsed.updatedBy || null,
    updatedByName: parsed.updatedByName || null,
  };
}

async function detectThemeTableSupport(): Promise<boolean> {
  if (systemThemeTableSupported !== null) {
    return systemThemeTableSupported;
  }
  try {
    const { error } = await supabaseAdmin.from('SystemThemeConfig').select('id').limit(1);
    if (!error) {
      systemThemeTableSupported = true;
      return true;
    }
    if (isMissingTableError(error)) {
      systemThemeTableSupported = false;
      return false;
    }
  } catch (_) {}
  systemThemeTableSupported = false;
  return false;
}

async function fetchLatestThemeFromSupabase(): Promise<SystemThemeConfig | null> {
  try {
    const hasDedicatedTable = await detectThemeTableSupport();
    if (hasDedicatedTable) {
      const { data, error } = await supabaseAdmin
        .from('SystemThemeConfig')
        .select('*')
        .eq('id', 'default')
        .maybeSingle();

      if (!error && data) {
        return normalizeThemeConfig(data);
      }
      // If SystemThemeConfig exists and is empty, return null (do NOT depend on AuditLog)
      return null;
    }

    // Pre-migration read-only fallback only when SystemThemeConfig does not exist yet
    const { data, error } = await supabaseAdmin
      .from('AuditLog')
      .select('details, createdAt, userName')
      .eq('resource', 'SystemTheme')
      .eq('action', 'SUPERADMIN_THEME_UPDATE')
      .order('createdAt', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (!error && data?.details) {
      const parsed = typeof data.details === 'string' ? JSON.parse(data.details) : data.details;
      if (parsed && (parsed.activeTheme || parsed.effectiveTheme)) {
        return normalizeThemeConfig({
          ...parsed,
          updatedAt: data.createdAt,
          updatedByName: data.userName || parsed.updatedByName,
        });
      }
    }
  } catch (err) {
    console.warn('[SUPABASE THEME HYDRATION WARN]', err);
  }
  return null;
}

async function persistThemeToDedicatedTable(config: SystemThemeConfig): Promise<void> {
  const hasDedicatedTable = await detectThemeTableSupport();
  if (!hasDedicatedTable) return;

  try {
    const { error } = await supabaseAdmin.from('SystemThemeConfig').upsert(
      [
        {
          id: 'default',
          activeTheme: config.activeTheme,
          effectiveTheme: config.effectiveTheme,
          festivalGreeting: config.festivalGreeting,
          customMessage: config.customMessage ?? null,
          scheduleJson: config.schedule ?? null,
          isScheduledActive: config.isScheduledActive,
          festivalModeEnabled: config.festivalModeEnabled,
          activeFestival: config.activeFestival,
          updatedBy: config.updatedBy ?? null,
          updatedByName: config.updatedByName ?? null,
          updatedAt: config.updatedAt,
        },
      ],
      { onConflict: 'id' }
    );
    if (error) {
      console.error('[SYSTEM THEME CONFIG DB UPSERT ERROR]', error.message);
      throw new Error(`Database persistence failed: ${error.message}`);
    }
  } catch (err: any) {
    console.error('[SYSTEM THEME CONFIG DB UPSERT ERROR]', err?.message || err);
    throw err;
  }
}

export function resetSystemThemeCacheForTest(): void {
  cachedConfig = null;
  systemThemeTableSupported = null;
}

export function getSystemThemeConfig(): SystemThemeConfig {
  if (cachedConfig) {
    const { effectiveTheme, isScheduledActive } = resolveEffectiveTheme(
      cachedConfig.activeTheme,
      cachedConfig.schedule
    );
    cachedConfig.effectiveTheme = effectiveTheme;
    cachedConfig.isScheduledActive = isScheduledActive;
    cachedConfig.festivalModeEnabled = FESTIVAL_THEMES.includes(effectiveTheme);
    if (FESTIVAL_THEMES.includes(effectiveTheme)) {
      cachedConfig.activeFestival = effectiveTheme as any;
    }
    return cachedConfig;
  }

  const fileData = readFromFile();
  if (fileData) {
    cachedConfig = normalizeThemeConfig(fileData);
    return cachedConfig;
  }

  cachedConfig = { ...DEFAULT_CONFIG };
  persistToFile(cachedConfig);
  return cachedConfig;
}

export async function getSystemThemeConfigAsync(): Promise<SystemThemeConfig> {
  // Prioritize authoritative dedicated DB table first
  const supabaseTheme = await fetchLatestThemeFromSupabase();
  if (supabaseTheme) {
    cachedConfig = supabaseTheme;
    persistToFile(cachedConfig);
    return getSystemThemeConfig();
  }

  if (cachedConfig && cachedConfig.activeTheme !== 'neutral-default') {
    return getSystemThemeConfig();
  }

  const fileData = readFromFile();
  if (fileData && fileData.activeTheme && fileData.activeTheme !== 'neutral-default') {
    cachedConfig = normalizeThemeConfig(fileData);
    return cachedConfig;
  }

  return getSystemThemeConfig();
}

export async function updateSystemThemeConfig(
  updates: {
    activeTheme?: GlobalThemeId;
    festivalGreeting?: string;
    customMessage?: string;
    schedule?: Partial<FestivalSchedule>;
    festivalModeEnabled?: boolean;
    activeFestival?: GlobalThemeId;
  },
  user?: { id?: string; name?: string; role?: string }
): Promise<SystemThemeConfig> {
  const current = await getSystemThemeConfigAsync();

  let activeTheme: GlobalThemeId = current.activeTheme;
  if (updates.activeTheme && VALID_THEMES.includes(updates.activeTheme)) {
    activeTheme = updates.activeTheme;
  } else if (updates.festivalModeEnabled === false) {
    activeTheme = 'neutral-default';
  } else if (updates.activeFestival && VALID_THEMES.includes(updates.activeFestival)) {
    activeTheme = updates.activeFestival;
  }

  let schedule: FestivalSchedule = { ...current.schedule! };
  if (updates.schedule) {
    schedule = {
      enabled: updates.schedule.enabled !== undefined ? Boolean(updates.schedule.enabled) : schedule.enabled,
      themeId: updates.schedule.themeId && VALID_THEMES.includes(updates.schedule.themeId)
        ? updates.schedule.themeId
        : schedule.themeId,
      startDate: updates.schedule.startDate !== undefined ? String(updates.schedule.startDate).trim() : schedule.startDate,
      endDate: updates.schedule.endDate !== undefined ? String(updates.schedule.endDate).trim() : schedule.endDate,
    };
  }

  const { effectiveTheme, isScheduledActive } = resolveEffectiveTheme(activeTheme, schedule);
  const isFestival = FESTIVAL_THEMES.includes(effectiveTheme);

  const defaultGreeting = isFestival
    ? (DEFAULT_FESTIVAL_GREETINGS[effectiveTheme] || DEFAULT_CONFIG.festivalGreeting)
    : DEFAULT_CONFIG.festivalGreeting;

  const updated: SystemThemeConfig = {
    activeTheme,
    effectiveTheme,
    festivalGreeting: updates.festivalGreeting !== undefined
      ? (String(updates.festivalGreeting).trim() || defaultGreeting)
      : (current.festivalGreeting || defaultGreeting),
    customMessage: updates.customMessage !== undefined
      ? String(updates.customMessage).trim()
      : current.customMessage,
    schedule,
    isScheduledActive,
    festivalModeEnabled: isFestival,
    activeFestival: (isFestival ? effectiveTheme : 'dashain') as any,
    updatedAt: new Date().toISOString(),
    updatedBy: user?.id || null,
    updatedByName: user?.name || null,
  };

  await persistThemeToDedicatedTable(updated);
  persistToFile(updated);
  cachedConfig = updated;
  serverCache.invalidateNamespace('system-theme');

  // Realtime broadcast to all clients via Supabase Realtime channel
  try {
    await broadcastServerChange('system_theme', 'UPDATE', 'global', updated);
  } catch (_) {}

  return updated;
}
