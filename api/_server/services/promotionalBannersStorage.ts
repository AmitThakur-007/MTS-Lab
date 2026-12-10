import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';
import { broadcastServerChange } from './realtimeSync';
import { deleteFromCloudinary, isCloudinaryConfigured } from './cloudinaryService';
import {
  BannerCategoryRecord,
  BannerContentPosition,
  BannerImageMeta,
  BannerOverlayStrength,
  BannerTextAlignment,
  BannerViewportImageConfig,
  computeBannerLifecycleStatus,
  computeBannerStats,
  DEFAULT_BANNER_CATEGORY_SEEDS,
  DEFAULT_DESKTOP_IMAGE_CONFIG,
  DEFAULT_MOBILE_IMAGE_CONFIG,
  DEFAULT_SLIDESHOW_TIMING_SETTINGS,
  isPromotionalBannerPublicEligible,
  isValidBannerImageUrl,
  normalizeViewportImageConfig,
  parseKathmanduDateTimeToIso,
  PromotionalBannerRecord,
  PromotionalBannerStats,
  sanitizeBannerCtaUrl,
  sanitizeBannerText,
  sanitizeOptionalBannerText,
  SlideshowTimingSettings,
  SlideshowTransitionStyle,
  slugifyBannerCategory,
} from '../../../src/types/promotionalBanner';

const DATA_DIR = path.join(process.cwd(), 'data');
const CMS_CACHE_FILE = path.join(DATA_DIR, 'promotional_banners_cms.json');

interface PromotionalCmsSnapshot {
  banners: Record<string, PromotionalBannerRecord>;
  categories: Record<string, BannerCategoryRecord>;
  settings: SlideshowTimingSettings | null;
  deletedBannerIds: string[];
  deletedCategoryIds: string[];
  hydratedAt?: string;
}

const VALID_TEXT_ALIGNS = new Set<BannerTextAlignment>(['left', 'center', 'right']);
const VALID_CONTENT_POSITIONS = new Set<BannerContentPosition>(['left', 'center', 'right']);
const VALID_OVERLAY_STRENGTHS = new Set<BannerOverlayStrength>(['none', 'subtle', 'medium', 'strong']);
const VALID_TRANSITIONS = new Set<SlideshowTransitionStyle>(['fade', 'slide', 'none']);

let promoBannerTableSupported: boolean | null = null;
let promoCategoryTableSupported: boolean | null = null;
let slideshowSettingsTableSupported: boolean | null = null;
let schemaDetectPromise: Promise<void> | null = null;
let snapshotHydratePromise: Promise<PromotionalCmsSnapshot> | null = null;
let lastSupabaseHydrateAt = 0;

const emptySnapshot = (): PromotionalCmsSnapshot => ({
  banners: {},
  categories: {},
  settings: null,
  deletedBannerIds: [],
  deletedCategoryIds: [],
});

let memorySnapshot: PromotionalCmsSnapshot = emptySnapshot();

function ensureDataDir() {
  if (!fs.existsSync(DATA_DIR)) {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    } catch (_) {}
  }
}

function loadLocalSnapshot(): PromotionalCmsSnapshot {
  ensureDataDir();
  try {
    if (fs.existsSync(CMS_CACHE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(CMS_CACHE_FILE, 'utf-8'));
      return {
        banners: parsed?.banners && typeof parsed.banners === 'object' ? parsed.banners : {},
        categories: parsed?.categories && typeof parsed.categories === 'object' ? parsed.categories : {},
        settings: parsed?.settings && typeof parsed.settings === 'object' ? parsed.settings : null,
        deletedBannerIds: Array.isArray(parsed?.deletedBannerIds) ? parsed.deletedBannerIds : [],
        deletedCategoryIds: Array.isArray(parsed?.deletedCategoryIds) ? parsed.deletedCategoryIds : [],
        hydratedAt: parsed?.hydratedAt,
      };
    }
  } catch (_) {}
  return emptySnapshot();
}

function saveLocalSnapshot(snapshot: PromotionalCmsSnapshot) {
  ensureDataDir();
  try {
    const tmp = `${CMS_CACHE_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ ...snapshot, hydratedAt: new Date().toISOString() }, null, 2));
    fs.renameSync(tmp, CMS_CACHE_FILE);
  } catch (err) {
    console.warn('[PROMO CMS LOCAL SAVE WARN]', err);
  }
}

async function detectSchemaCapabilities(): Promise<void> {
  if (
    promoBannerTableSupported !== null &&
    promoCategoryTableSupported !== null &&
    slideshowSettingsTableSupported !== null
  ) {
    return;
  }

  if (schemaDetectPromise) return schemaDetectPromise;

  schemaDetectPromise = (async () => {
    const tasks: Array<Promise<void>> = [];

    if (promoBannerTableSupported === null) {
      tasks.push(
        (async () => {
          try {
            const { error } = await supabaseAdmin.from('PromotionalBanner').select('id').limit(1);
            promoBannerTableSupported = !error;
          } catch {
            promoBannerTableSupported = false;
          }
        })()
      );
    }

    if (promoCategoryTableSupported === null) {
      tasks.push(
        (async () => {
          try {
            const { error } = await supabaseAdmin.from('BannerCategory').select('id').limit(1);
            promoCategoryTableSupported = !error;
          } catch {
            promoCategoryTableSupported = false;
          }
        })()
      );
    }

    if (slideshowSettingsTableSupported === null) {
      tasks.push(
        (async () => {
          try {
            const { error } = await supabaseAdmin.from('SlideshowSettings').select('id').limit(1);
            slideshowSettingsTableSupported = !error;
          } catch {
            slideshowSettingsTableSupported = false;
          }
        })()
      );
    }

    await Promise.all(tasks);
  })().finally(() => {
    schemaDetectPromise = null;
  });

  return schemaDetectPromise;
}

async function persistCmsAuditEvent(
  resource: 'PROMO_BANNER' | 'PROMO_CATEGORY' | 'PROMO_SETTINGS',
  action: 'UPSERT' | 'DELETE',
  entityId: string,
  payload: any,
  actor?: { id?: string; email?: string; name?: string; role?: string }
) {
  try {
    await supabaseAdmin.from('AuditLog').insert([
      {
        id: uuidv4(),
        userId: actor?.id || null,
        userEmail: actor?.email || null,
        userName: actor?.name || 'System',
        userRole: actor?.role || null,
        action: `PROMO_CMS_ENTITY_${action}`,
        resource,
        resourceId: entityId,
        status: 'SUCCESS',
        details: `${resource} ${action} (${entityId})`,
        metadata: JSON.stringify(payload || {}),
        createdAt: new Date().toISOString(),
      },
    ]);
  } catch (err) {
    console.warn('[PROMO CMS AUDIT SYNC WARN]', err);
  }
}

async function hydrateSnapshotFromSupabase(force = false): Promise<PromotionalCmsSnapshot> {
  const now = Date.now();
  if (!force && lastSupabaseHydrateAt > 0 && now - lastSupabaseHydrateAt < 4000) {
    return memorySnapshot;
  }
  if (!force && snapshotHydratePromise) {
    return snapshotHydratePromise;
  }

  const run = (async (): Promise<PromotionalCmsSnapshot> => {
    const next = loadLocalSnapshot();

    try {
      const { data: logs, error } = await supabaseAdmin
        .from('AuditLog')
        .select('action,resource,resourceId,metadata,createdAt')
        .in('action', ['PROMO_CMS_ENTITY_UPSERT', 'PROMO_CMS_ENTITY_DELETE'])
        .in('resource', ['PROMO_BANNER', 'PROMO_CATEGORY', 'PROMO_SETTINGS'])
        .order('createdAt', { ascending: true })
        .limit(3500);

      if (!error && Array.isArray(logs)) {
        const deletedBanners = new Set(next.deletedBannerIds);
        const deletedCategories = new Set(next.deletedCategoryIds);

        for (const row of logs) {
          const entityId = String(row.resourceId || '');
          if (!entityId) continue;

          let parsedMeta: any = null;
          if (row.action === 'PROMO_CMS_ENTITY_UPSERT') {
            try {
              parsedMeta = typeof row.metadata === 'string' ? JSON.parse(row.metadata) : row.metadata;
            } catch {
              parsedMeta = null;
            }
          }

          if (row.resource === 'PROMO_BANNER') {
            if (row.action === 'PROMO_CMS_ENTITY_DELETE') {
              delete next.banners[entityId];
              deletedBanners.add(entityId);
            } else if (parsedMeta) {
              deletedBanners.delete(entityId);
              next.banners[entityId] = parsedMeta;
            }
          } else if (row.resource === 'PROMO_CATEGORY') {
            if (row.action === 'PROMO_CMS_ENTITY_DELETE') {
              delete next.categories[entityId];
              deletedCategories.add(entityId);
            } else if (parsedMeta) {
              deletedCategories.delete(entityId);
              next.categories[entityId] = parsedMeta;
            }
          } else if (row.resource === 'PROMO_SETTINGS') {
            if (row.action === 'PROMO_CMS_ENTITY_UPSERT' && parsedMeta) {
              next.settings = parsedMeta;
            }
          }
        }

        next.deletedBannerIds = Array.from(deletedBanners);
        next.deletedCategoryIds = Array.from(deletedCategories);
        lastSupabaseHydrateAt = Date.now();
      }
    } catch (err) {
      console.warn('[PROMO CMS HYDRATE WARN]', err);
    }

    memorySnapshot = next;
    saveLocalSnapshot(next);
    return memorySnapshot;
  })().finally(() => {
    snapshotHydratePromise = null;
  });

  if (!force) {
    snapshotHydratePromise = run;
  }
  return run;
}

function normalizeImageMeta(raw: any): BannerImageMeta {
  if (!raw || typeof raw !== 'object') return {};
  return {
    width: Number.isFinite(Number(raw.width)) ? Number(raw.width) : null,
    height: Number.isFinite(Number(raw.height)) ? Number(raw.height) : null,
    bytes: Number.isFinite(Number(raw.bytes)) ? Number(raw.bytes) : null,
    format: sanitizeOptionalBannerText(raw.format, 24),
    mimeType: sanitizeOptionalBannerText(raw.mimeType, 60),
    altText: sanitizeOptionalBannerText(raw.altText, 240),
    storageProvider:
      raw.storageProvider === 'CLOUDINARY' || raw.storageProvider === 'LOCAL_STORAGE'
        ? raw.storageProvider
        : null,
    publicId: sanitizeOptionalBannerText(raw.publicId, 240),
  };
}

function normalizeCategoryRecord(raw: any): BannerCategoryRecord {
  const name = sanitizeBannerText(raw?.name, 100) || 'General Announcements';
  return {
    id: String(raw?.id || uuidv4()),
    name,
    slug: slugifyBannerCategory(raw?.slug || name) || `cat-${String(raw?.id || '').slice(0, 8)}`,
    description: sanitizeOptionalBannerText(raw?.description, 300),
    color: /^#[0-9a-f]{3,8}$/i.test(String(raw?.color || '')) ? String(raw.color) : '#6366F1',
    isActive: raw?.isActive !== undefined ? Boolean(raw.isActive) : true,
    displayOrder: Number.isFinite(Number(raw?.displayOrder)) ? Number(raw.displayOrder) : 1,
    createdAt: raw?.createdAt || new Date().toISOString(),
    updatedAt: raw?.updatedAt || new Date().toISOString(),
  };
}

function normalizeBannerRecord(raw: any, now: Date = new Date()): PromotionalBannerRecord {
  const desktopConfig = normalizeViewportImageConfig(
    raw?.desktopConfig || raw?.desktopConfigJson,
    DEFAULT_DESKTOP_IMAGE_CONFIG
  );
  const mobileConfig = normalizeViewportImageConfig(
    raw?.mobileConfig || raw?.mobileConfigJson,
    DEFAULT_MOBILE_IMAGE_CONFIG
  );

  const textAlignRaw = String(raw?.textAlign || 'left').toLowerCase() as BannerTextAlignment;
  const contentPosRaw = String(raw?.contentPosition || 'left').toLowerCase() as BannerContentPosition;
  const overlayRaw = String(raw?.overlayStrength || 'medium').toLowerCase() as BannerOverlayStrength;

  const featureTagsRaw = Array.isArray(raw?.featureTags)
    ? raw.featureTags
    : Array.isArray(raw?.featureTagsJson)
    ? raw.featureTagsJson
    : [];
  const featureTags = featureTagsRaw
    .map((t: unknown) => sanitizeBannerText(t, 40))
    .filter(Boolean)
    .slice(0, 6);

  const scheduleStartAt = raw?.scheduleStartAt ? new Date(raw.scheduleStartAt).toISOString() : null;
  const scheduleEndAt = raw?.scheduleEndAt ? new Date(raw.scheduleEndAt).toISOString() : null;
  const isPublished = raw?.isPublished !== undefined ? Boolean(raw.isPublished) : false;
  const isActive = raw?.isActive !== undefined ? Boolean(raw.isActive) : true;

  const base = {
    id: String(raw?.id || uuidv4()),
    eyebrowLabel: sanitizeOptionalBannerText(raw?.eyebrowLabel, 80),
    title: sanitizeBannerText(raw?.title, 180) || 'Untitled Banner',
    subtitle: sanitizeOptionalBannerText(raw?.subtitle, 240),
    promotionalDescription: sanitizeOptionalBannerText(raw?.promotionalDescription, 1200),
    ctaText: sanitizeOptionalBannerText(raw?.ctaText, 60),
    ctaUrl: sanitizeBannerCtaUrl(raw?.ctaUrl),
    ctaOpenInNewTab: Boolean(raw?.ctaOpenInNewTab),
    categoryId: sanitizeOptionalBannerText(raw?.categoryId, 80),
    categoryName: sanitizeBannerText(raw?.categoryName, 100) || 'General Announcements',
    desktopImageUrl: isValidBannerImageUrl(raw?.desktopImageUrl)
      ? String(raw.desktopImageUrl).trim()
      : '',
    desktopImageMeta: normalizeImageMeta(raw?.desktopImageMeta || raw?.desktopImageMetaJson),
    mobileImageUrl: isValidBannerImageUrl(raw?.mobileImageUrl)
      ? String(raw.mobileImageUrl).trim()
      : null,
    mobileImageMeta: normalizeImageMeta(raw?.mobileImageMeta || raw?.mobileImageMetaJson),
    desktopConfig,
    mobileConfig,
    overlayStrength: VALID_OVERLAY_STRENGTHS.has(overlayRaw) ? overlayRaw : 'medium',
    textAlign: VALID_TEXT_ALIGNS.has(textAlignRaw) ? textAlignRaw : 'left',
    contentPosition: VALID_CONTENT_POSITIONS.has(contentPosRaw) ? contentPosRaw : 'left',
    themeColor: /^#[0-9a-f]{3,8}$/i.test(String(raw?.themeColor || ''))
      ? String(raw.themeColor)
      : '#6366F1',
    featureTags,
    displayOrder: Number.isFinite(Number(raw?.displayOrder))
      ? Math.max(1, Math.floor(Number(raw.displayOrder)))
      : 1,
    isPublished,
    isActive,
    scheduleStartAt: scheduleStartAt && !Number.isNaN(new Date(scheduleStartAt).getTime()) ? scheduleStartAt : null,
    scheduleEndAt: scheduleEndAt && !Number.isNaN(new Date(scheduleEndAt).getTime()) ? scheduleEndAt : null,
    createdById: raw?.createdById || null,
    createdByName: sanitizeOptionalBannerText(raw?.createdByName, 120),
    updatedById: raw?.updatedById || null,
    updatedByName: sanitizeOptionalBannerText(raw?.updatedByName, 120),
    createdAt: raw?.createdAt || new Date().toISOString(),
    updatedAt: raw?.updatedAt || new Date().toISOString(),
  };

  return {
    ...base,
    lifecycleStatus: computeBannerLifecycleStatus(base, now),
  };
}

function normalizeTimingSettings(raw: any): SlideshowTimingSettings {
  const transitionRaw = String(raw?.transitionStyle || 'fade').toLowerCase() as SlideshowTransitionStyle;
  const durationNum = Number(raw?.slideDurationSeconds);
  const transitionMs = Number(raw?.transitionDurationMs);

  return {
    autoplayEnabled: raw?.autoplayEnabled !== undefined ? Boolean(raw.autoplayEnabled) : true,
    slideDurationSeconds:
      Number.isFinite(durationNum) && durationNum >= 1 && durationNum <= 120
        ? Math.round(durationNum)
        : DEFAULT_SLIDESHOW_TIMING_SETTINGS.slideDurationSeconds,
    transitionStyle: VALID_TRANSITIONS.has(transitionRaw) ? transitionRaw : 'fade',
    transitionDurationMs:
      Number.isFinite(transitionMs) && transitionMs >= 0 && transitionMs <= 3000
        ? Math.round(transitionMs)
        : DEFAULT_SLIDESHOW_TIMING_SETTINGS.transitionDurationMs,
    pauseOnHover: raw?.pauseOnHover !== undefined ? Boolean(raw.pauseOnHover) : true,
    pauseOnFocus: raw?.pauseOnFocus !== undefined ? Boolean(raw.pauseOnFocus) : true,
    showControls: raw?.showControls !== undefined ? Boolean(raw.showControls) : true,
    showIndicators: raw?.showIndicators !== undefined ? Boolean(raw.showIndicators) : true,
    loop: raw?.loop !== undefined ? Boolean(raw.loop) : true,
    updatedAt: raw?.updatedAt || new Date().toISOString(),
    updatedByName: sanitizeOptionalBannerText(raw?.updatedByName, 120) || 'System',
  };
}

function parseScheduleInputField(
  isoValue: unknown,
  dateValue: unknown,
  timeValue: unknown,
  fieldName: string,
  defaultTime: '00:00' | '23:59'
): string | null {
  if (dateValue !== undefined && dateValue !== null && String(dateValue).trim() !== '') {
    const parsed = parseKathmanduDateTimeToIso(
      String(dateValue),
      timeValue ? String(timeValue) : undefined,
      defaultTime
    );
    if (parsed.error || !parsed.iso) {
      throw Object.assign(new Error(`Invalid ${fieldName} schedule: ${parsed.error || 'malformed date'}`), {
        status: 400,
      });
    }
    return parsed.iso;
  }

  if (isoValue === null || isoValue === undefined || String(isoValue).trim() === '') {
    return null;
  }

  const parsedDate = new Date(String(isoValue));
  if (Number.isNaN(parsedDate.getTime())) {
    throw Object.assign(new Error(`Invalid ${fieldName} timestamp format.`), { status: 400 });
  }
  return parsedDate.toISOString();
}

// ============================================================================
// BANNER CATEGORIES CRUD
// ============================================================================

export async function listBannerCategories(options?: {
  activeOnly?: boolean;
  forceRefresh?: boolean;
}): Promise<BannerCategoryRecord[]> {
  await detectSchemaCapabilities();
  const snapshot = await hydrateSnapshotFromSupabase(Boolean(options?.forceRefresh));
  const map = new Map<string, any>();

  for (const seed of DEFAULT_BANNER_CATEGORY_SEEDS) {
    if (!snapshot.deletedCategoryIds.includes(seed.id)) {
      map.set(seed.id, {
        ...seed,
        isActive: true,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      });
    }
  }

  if (promoCategoryTableSupported) {
    try {
      const { data, error } = await supabaseAdmin
        .from('BannerCategory')
        .select('*')
        .order('displayOrder', { ascending: true });
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          if (!snapshot.deletedCategoryIds.includes(row.id)) {
            map.set(row.id, row);
          }
        }
      }
    } catch (_) {}
  }

  for (const [id, cat] of Object.entries(snapshot.categories)) {
    if (!snapshot.deletedCategoryIds.includes(id)) {
      map.set(id, { ...(map.get(id) || {}), ...cat });
    }
  }

  const banners = await listPromotionalBanners();
  const counts = new Map<string, number>();
  for (const b of banners) {
    if (b.categoryId) {
      counts.set(b.categoryId, (counts.get(b.categoryId) || 0) + 1);
    }
  }

  let categories = Array.from(map.values()).map((raw) => {
    const normalized = normalizeCategoryRecord(raw);
    return {
      ...normalized,
      bannerCount: counts.get(normalized.id) || 0,
    };
  });

  if (options?.activeOnly) {
    categories = categories.filter((c) => c.isActive);
  }

  return categories.sort(
    (a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name)
  );
}

export async function createBannerCategory(
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<BannerCategoryRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const name = sanitizeBannerText(input?.name, 100);
  if (!name || name.length < 2) {
    throw Object.assign(new Error('Category name must be at least 2 characters.'), { status: 400 });
  }

  const existing = await listBannerCategories();
  const slug = slugifyBannerCategory(input?.slug || name);
  if (!slug) {
    throw Object.assign(new Error('Category slug could not be generated.'), { status: 400 });
  }

  const duplicate = existing.find(
    (c) => c.name.toLowerCase() === name.toLowerCase() || c.slug.toLowerCase() === slug.toLowerCase()
  );
  if (duplicate) {
    throw Object.assign(new Error(`Banner category "${duplicate.name}" already exists.`), { status: 409 });
  }

  const now = new Date().toISOString();
  const record: BannerCategoryRecord = normalizeCategoryRecord({
    id: uuidv4(),
    name,
    slug,
    description: input?.description,
    color: input?.color || '#6366F1',
    isActive: input?.isActive !== undefined ? Boolean(input.isActive) : true,
    displayOrder: Number.isFinite(Number(input?.displayOrder))
      ? Number(input.displayOrder)
      : existing.length + 1,
    createdAt: now,
    updatedAt: now,
  });

  if (promoCategoryTableSupported) {
    const { bannerCount: _bc, ...dbRow } = record;
    await supabaseAdmin.from('BannerCategory').insert([dbRow]);
  }

  memorySnapshot.categories[record.id] = record;
  memorySnapshot.deletedCategoryIds = memorySnapshot.deletedCategoryIds.filter((d) => d !== record.id);
  saveLocalSnapshot(memorySnapshot);
  await persistCmsAuditEvent('PROMO_CATEGORY', 'UPSERT', record.id, record, actor);
  await broadcastServerChange('BannerCategory', 'CREATE', record.id, record);

  return { ...record, bannerCount: 0 };
}

export async function updateBannerCategory(
  id: string,
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<BannerCategoryRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const existingList = await listBannerCategories();
  const existing = existingList.find((c) => c.id === id);
  if (!existing) {
    throw Object.assign(new Error('Banner category not found.'), { status: 404 });
  }

  const nextName = input?.name !== undefined ? sanitizeBannerText(input.name, 100) : existing.name;
  if (!nextName || nextName.length < 2) {
    throw Object.assign(new Error('Category name must be at least 2 characters.'), { status: 400 });
  }

  const nextSlug = input?.slug !== undefined ? slugifyBannerCategory(input.slug || nextName) : slugifyBannerCategory(nextName);
  const conflict = existingList.find(
    (c) =>
      c.id !== id &&
      (c.name.toLowerCase() === nextName.toLowerCase() || c.slug.toLowerCase() === nextSlug.toLowerCase())
  );
  if (conflict) {
    throw Object.assign(new Error(`Another category named "${conflict.name}" already exists.`), {
      status: 409,
    });
  }

  const updated = normalizeCategoryRecord({
    ...existing,
    name: nextName,
    slug: nextSlug,
    description: input?.description !== undefined ? input.description : existing.description,
    color: input?.color !== undefined ? input.color : existing.color,
    isActive: input?.isActive !== undefined ? Boolean(input.isActive) : existing.isActive,
    displayOrder:
      input?.displayOrder !== undefined && Number.isFinite(Number(input.displayOrder))
        ? Number(input.displayOrder)
        : existing.displayOrder,
    updatedAt: new Date().toISOString(),
  });

  if (promoCategoryTableSupported) {
    const { bannerCount: _bc, id: _id, ...dbRow } = updated;
    await supabaseAdmin.from('BannerCategory').upsert([{ id, ...dbRow }]);
  }

  memorySnapshot.categories[id] = updated;
  saveLocalSnapshot(memorySnapshot);
  await persistCmsAuditEvent('PROMO_CATEGORY', 'UPSERT', id, updated, actor);

  // Sync categoryName on linked banners
  if (existing.name !== updated.name) {
    const banners = await listPromotionalBanners();
    for (const banner of banners) {
      if (banner.categoryId === id) {
        await updatePromotionalBanner(banner.id, { categoryId: id, categoryName: updated.name }, actor);
      }
    }
  }

  await broadcastServerChange('BannerCategory', 'UPDATE', id, updated);
  return { ...updated, bannerCount: existing.bannerCount || 0 };
}

export async function deleteBannerCategory(
  id: string,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<void> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const existingList = await listBannerCategories();
  const existing = existingList.find((c) => c.id === id);
  if (!existing) {
    throw Object.assign(new Error('Banner category not found.'), { status: 404 });
  }

  const banners = await listPromotionalBanners();
  const inUseCount = banners.filter((b) => b.categoryId === id).length;
  if (inUseCount > 0) {
    throw Object.assign(
      new Error(
        `Cannot delete "${existing.name}" because ${inUseCount} banner(s) currently use this category. Reassign those banners first.`
      ),
      { status: 409 }
    );
  }

  if (promoCategoryTableSupported) {
    await supabaseAdmin.from('BannerCategory').delete().eq('id', id);
  }

  delete memorySnapshot.categories[id];
  if (!memorySnapshot.deletedCategoryIds.includes(id)) {
    memorySnapshot.deletedCategoryIds.push(id);
  }
  saveLocalSnapshot(memorySnapshot);
  await persistCmsAuditEvent('PROMO_CATEGORY', 'DELETE', id, { id, name: existing.name }, actor);
  await broadcastServerChange('BannerCategory', 'DELETE', id);
}

// ============================================================================
// SLIDESHOW TIMING SETTINGS
// ============================================================================

export async function getSlideshowTimingSettings(options?: {
  forceRefresh?: boolean;
}): Promise<SlideshowTimingSettings> {
  await detectSchemaCapabilities();
  const snapshot = await hydrateSnapshotFromSupabase(Boolean(options?.forceRefresh));

  if (slideshowSettingsTableSupported) {
    try {
      const { data, error } = await supabaseAdmin
        .from('SlideshowSettings')
        .select('*')
        .eq('id', 'default')
        .maybeSingle();
      if (!error && data) {
        return normalizeTimingSettings({ ...data, ...(snapshot.settings || {}) });
      }
    } catch (_) {}
  }

  if (snapshot.settings) {
    return normalizeTimingSettings(snapshot.settings);
  }

  return normalizeTimingSettings(DEFAULT_SLIDESHOW_TIMING_SETTINGS);
}

export async function updateSlideshowTimingSettings(
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<SlideshowTimingSettings> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const current = await getSlideshowTimingSettings();

  if (input?.slideDurationSeconds !== undefined) {
    const val = Number(input.slideDurationSeconds);
    if (!Number.isFinite(val) || val < 1 || val > 120) {
      throw Object.assign(new Error('Slide duration must be between 1 and 120 seconds.'), {
        status: 400,
      });
    }
  }

  if (input?.transitionDurationMs !== undefined) {
    const val = Number(input.transitionDurationMs);
    if (!Number.isFinite(val) || val < 0 || val > 3000) {
      throw Object.assign(new Error('Transition duration must be between 0 and 3000 ms.'), {
        status: 400,
      });
    }
  }

  if (input?.transitionStyle !== undefined) {
    const style = String(input.transitionStyle).toLowerCase() as SlideshowTransitionStyle;
    if (!VALID_TRANSITIONS.has(style)) {
      throw Object.assign(new Error('Transition animation style must be fade, slide, or none.'), {
        status: 400,
      });
    }
  }

  const next = normalizeTimingSettings({
    ...current,
    autoplayEnabled:
      input?.autoplayEnabled !== undefined ? Boolean(input.autoplayEnabled) : current.autoplayEnabled,
    slideDurationSeconds:
      input?.slideDurationSeconds !== undefined
        ? Number(input.slideDurationSeconds)
        : current.slideDurationSeconds,
    transitionStyle:
      input?.transitionStyle !== undefined
        ? String(input.transitionStyle).toLowerCase()
        : current.transitionStyle,
    transitionDurationMs:
      input?.transitionDurationMs !== undefined
        ? Number(input.transitionDurationMs)
        : current.transitionDurationMs,
    pauseOnHover: input?.pauseOnHover !== undefined ? Boolean(input.pauseOnHover) : current.pauseOnHover,
    pauseOnFocus: input?.pauseOnFocus !== undefined ? Boolean(input.pauseOnFocus) : current.pauseOnFocus,
    showControls: input?.showControls !== undefined ? Boolean(input.showControls) : current.showControls,
    showIndicators:
      input?.showIndicators !== undefined ? Boolean(input.showIndicators) : current.showIndicators,
    loop: input?.loop !== undefined ? Boolean(input.loop) : current.loop,
    updatedAt: new Date().toISOString(),
    updatedByName: actor?.name || 'Admin',
  });

  if (slideshowSettingsTableSupported) {
    await supabaseAdmin.from('SlideshowSettings').upsert([{ id: 'default', ...next }]);
  }

  memorySnapshot.settings = next;
  saveLocalSnapshot(memorySnapshot);
  await persistCmsAuditEvent('PROMO_SETTINGS', 'UPSERT', 'default', next, actor);
  await broadcastServerChange('SlideshowSettings', 'UPDATE', 'default', next);

  return next;
}

// ============================================================================
// PROMOTIONAL BANNERS CRUD & LIFECYCLE
// ============================================================================

export async function listPromotionalBanners(filters?: {
  search?: string;
  categoryId?: string;
  status?: string;
  sortBy?: 'displayOrder' | 'createdAt' | 'updatedAt';
  sortDir?: 'asc' | 'desc';
  publicOnly?: boolean;
  forceRefresh?: boolean;
}): Promise<PromotionalBannerRecord[]> {
  await detectSchemaCapabilities();
  const snapshot = await hydrateSnapshotFromSupabase(Boolean(filters?.forceRefresh));
  const bannerMap = new Map<string, any>();

  if (promoBannerTableSupported) {
    try {
      const { data, error } = await supabaseAdmin
        .from('PromotionalBanner')
        .select('*')
        .order('displayOrder', { ascending: true });
      if (!error && Array.isArray(data)) {
        for (const row of data) {
          if (!snapshot.deletedBannerIds.includes(row.id)) {
            bannerMap.set(row.id, row);
          }
        }
      }
    } catch (_) {}
  }

  for (const [id, b] of Object.entries(snapshot.banners)) {
    if (!snapshot.deletedBannerIds.includes(id)) {
      bannerMap.set(id, { ...(bannerMap.get(id) || {}), ...b });
    }
  }

  const now = new Date();
  let banners = Array.from(bannerMap.values()).map((raw) => normalizeBannerRecord(raw, now));

  if (filters?.publicOnly) {
    banners = banners.filter((b) => isPromotionalBannerPublicEligible(b, now));
  } else if (filters?.status && filters.status !== 'ALL') {
    const targetStatus = String(filters.status).trim().toUpperCase();
    banners = banners.filter((b) => b.lifecycleStatus === targetStatus);
  }

  if (filters?.categoryId && filters.categoryId !== 'ALL') {
    banners = banners.filter((b) => b.categoryId === filters.categoryId);
  }

  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    banners = banners.filter((b) =>
      [
        b.title,
        b.subtitle,
        b.eyebrowLabel,
        b.promotionalDescription,
        b.categoryName,
        b.ctaText,
        ...b.featureTags,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase()
        .includes(q)
    );
  }

  const sortBy = filters?.sortBy || 'displayOrder';
  const sortDir = filters?.sortDir || (sortBy === 'createdAt' || sortBy === 'updatedAt' ? 'desc' : 'asc');
  const dirFactor = sortDir === 'desc' ? -1 : 1;

  return banners.sort((a, b) => {
    if (sortBy === 'createdAt') {
      return (new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()) * dirFactor;
    }
    if (sortBy === 'updatedAt') {
      return (new Date(a.updatedAt).getTime() - new Date(b.updatedAt).getTime()) * dirFactor;
    }
    const orderDiff = (a.displayOrder - b.displayOrder) * dirFactor;
    if (orderDiff !== 0) return orderDiff;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
}

export async function getPromotionalBannerStats(): Promise<PromotionalBannerStats> {
  const all = await listPromotionalBanners();
  return computeBannerStats(all);
}

export async function getPromotionalBannerById(id: string): Promise<PromotionalBannerRecord | null> {
  const all = await listPromotionalBanners();
  return all.find((b) => b.id === id) || null;
}

async function resolveCategoryForBanner(
  categoryIdInput: unknown,
  categoryNameInput: unknown
): Promise<{ categoryId: string | null; categoryName: string }> {
  const categories = await listBannerCategories();
  const cleanId = sanitizeOptionalBannerText(categoryIdInput, 80);
  if (cleanId) {
    const byId = categories.find((c) => c.id === cleanId);
    if (!byId) {
      throw Object.assign(new Error('Selected banner category does not exist.'), { status: 400 });
    }
    return { categoryId: byId.id, categoryName: byId.name };
  }

  const cleanName = sanitizeOptionalBannerText(categoryNameInput, 100);
  if (cleanName) {
    const byName = categories.find((c) => c.name.toLowerCase() === cleanName.toLowerCase());
    if (byName) {
      return { categoryId: byName.id, categoryName: byName.name };
    }
    return { categoryId: null, categoryName: cleanName };
  }

  const fallback = categories.find((c) => c.slug === 'general-announcements') || categories[0];
  return {
    categoryId: fallback?.id || null,
    categoryName: fallback?.name || 'General Announcements',
  };
}

function validateAndSanitizeBannerUrls(
  desktopImageUrlRaw: unknown,
  mobileImageUrlRaw: unknown,
  ctaUrlRaw: unknown,
  isPublished: boolean
): {
  desktopImageUrl: string;
  mobileImageUrl: string | null;
  ctaUrl: string | null;
} {
  const desktopStr = desktopImageUrlRaw ? String(desktopImageUrlRaw).trim() : '';
  if (isPublished && !desktopStr) {
    throw Object.assign(new Error('A desktop banner image is required before publishing.'), {
      status: 400,
    });
  }
  if (desktopStr && !isValidBannerImageUrl(desktopStr)) {
    throw Object.assign(new Error('Desktop banner image URL is invalid.'), { status: 400 });
  }

  const mobileStr = mobileImageUrlRaw ? String(mobileImageUrlRaw).trim() : '';
  if (mobileStr && !isValidBannerImageUrl(mobileStr)) {
    throw Object.assign(new Error('Mobile banner image URL is invalid.'), { status: 400 });
  }

  const rawCta = ctaUrlRaw !== undefined && ctaUrlRaw !== null ? String(ctaUrlRaw).trim() : '';
  const ctaUrl = rawCta ? sanitizeBannerCtaUrl(rawCta) : null;
  if (rawCta && !ctaUrl) {
    throw Object.assign(
      new Error('CTA destination URL must be an internal path (e.g. /services) or http/https URL.'),
      { status: 400 }
    );
  }

  return {
    desktopImageUrl: desktopStr,
    mobileImageUrl: mobileStr || null,
    ctaUrl,
  };
}

function toPrismaRow(record: PromotionalBannerRecord) {
  return {
    id: record.id,
    eyebrowLabel: record.eyebrowLabel,
    title: record.title,
    subtitle: record.subtitle,
    promotionalDescription: record.promotionalDescription,
    ctaText: record.ctaText,
    ctaUrl: record.ctaUrl,
    ctaOpenInNewTab: record.ctaOpenInNewTab,
    categoryId: record.categoryId,
    categoryName: record.categoryName,
    desktopImageUrl: record.desktopImageUrl,
    desktopImageMetaJson: record.desktopImageMeta,
    mobileImageUrl: record.mobileImageUrl,
    mobileImageMetaJson: record.mobileImageMeta,
    desktopConfigJson: record.desktopConfig,
    mobileConfigJson: record.mobileConfig,
    overlayStrength: record.overlayStrength,
    textAlign: record.textAlign,
    contentPosition: record.contentPosition,
    themeColor: record.themeColor,
    featureTagsJson: record.featureTags,
    displayOrder: record.displayOrder,
    isPublished: record.isPublished,
    isActive: record.isActive,
    scheduleStartAt: record.scheduleStartAt,
    scheduleEndAt: record.scheduleEndAt,
    createdById: record.createdById,
    createdByName: record.createdByName,
    updatedById: record.updatedById,
    updatedByName: record.updatedByName,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export async function createPromotionalBanner(
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<PromotionalBannerRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const title = sanitizeBannerText(input?.title, 180);
  if (!title) {
    throw Object.assign(new Error('Banner title is required.'), { status: 400 });
  }

  const isPublished = input?.isPublished !== undefined ? Boolean(input.isPublished) : false;
  const isActive = input?.isActive !== undefined ? Boolean(input.isActive) : true;

  const { desktopImageUrl, mobileImageUrl, ctaUrl } = validateAndSanitizeBannerUrls(
    input?.desktopImageUrl,
    input?.mobileImageUrl,
    input?.ctaUrl,
    isPublished
  );

  const scheduleStartAt = parseScheduleInputField(
    input?.scheduleStartAt,
    input?.scheduleStartDate,
    input?.scheduleStartTime,
    'start',
    '00:00'
  );
  const scheduleEndAt = parseScheduleInputField(
    input?.scheduleEndAt,
    input?.scheduleEndDate,
    input?.scheduleEndTime,
    'end',
    '23:59'
  );

  if (
    scheduleStartAt &&
    scheduleEndAt &&
    new Date(scheduleEndAt).getTime() <= new Date(scheduleStartAt).getTime()
  ) {
    throw Object.assign(
      new Error('Schedule end date/time must be strictly after the start date/time.'),
      { status: 400 }
    );
  }

  const category = await resolveCategoryForBanner(input?.categoryId, input?.categoryName);
  const existing = await listPromotionalBanners();
  const maxOrder = existing.reduce((max, item) => Math.max(max, item.displayOrder), 0);
  const now = new Date().toISOString();

  const record = normalizeBannerRecord({
    id: uuidv4(),
    eyebrowLabel: input?.eyebrowLabel,
    title,
    subtitle: input?.subtitle,
    promotionalDescription: input?.promotionalDescription,
    ctaText: input?.ctaText,
    ctaUrl,
    ctaOpenInNewTab: Boolean(input?.ctaOpenInNewTab),
    categoryId: category.categoryId,
    categoryName: category.categoryName,
    desktopImageUrl,
    desktopImageMeta: input?.desktopImageMeta || {},
    mobileImageUrl,
    mobileImageMeta: input?.mobileImageMeta || {},
    desktopConfig: input?.desktopConfig,
    mobileConfig: input?.mobileConfig,
    overlayStrength: input?.overlayStrength || 'medium',
    textAlign: input?.textAlign || 'left',
    contentPosition: input?.contentPosition || 'left',
    themeColor: input?.themeColor || '#6366F1',
    featureTags: input?.featureTags || [],
    displayOrder:
      input?.displayOrder !== undefined && Number.isFinite(Number(input.displayOrder))
        ? Math.max(1, Math.floor(Number(input.displayOrder)))
        : maxOrder + 1,
    isPublished,
    isActive,
    scheduleStartAt,
    scheduleEndAt,
    createdById: actor?.id || null,
    createdByName: actor?.name || 'Admin',
    updatedById: actor?.id || null,
    updatedByName: actor?.name || 'Admin',
    createdAt: now,
    updatedAt: now,
  });

  if (promoBannerTableSupported) {
    const { error } = await supabaseAdmin.from('PromotionalBanner').insert([toPrismaRow(record)]);
    if (error) console.warn('[PROMO BANNER INSERT WARN]', error.message);
  }

  memorySnapshot.banners[record.id] = record;
  memorySnapshot.deletedBannerIds = memorySnapshot.deletedBannerIds.filter((d) => d !== record.id);
  saveLocalSnapshot(memorySnapshot);
  await persistCmsAuditEvent('PROMO_BANNER', 'UPSERT', record.id, record, actor);
  await broadcastServerChange('PromotionalBanner', 'CREATE', record.id, record);

  return record;
}

export async function updatePromotionalBanner(
  id: string,
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<PromotionalBannerRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const existing = await getPromotionalBannerById(id);
  if (!existing) {
    throw Object.assign(new Error('Banner not found.'), { status: 404 });
  }

  const title = input?.title !== undefined ? sanitizeBannerText(input.title, 180) : existing.title;
  if (!title) {
    throw Object.assign(new Error('Banner title cannot be empty.'), { status: 400 });
  }

  const isPublished = input?.isPublished !== undefined ? Boolean(input.isPublished) : existing.isPublished;
  const isActive = input?.isActive !== undefined ? Boolean(input.isActive) : existing.isActive;

  const { desktopImageUrl, mobileImageUrl, ctaUrl } = validateAndSanitizeBannerUrls(
    input?.desktopImageUrl !== undefined ? input.desktopImageUrl : existing.desktopImageUrl,
    input?.mobileImageUrl !== undefined ? input.mobileImageUrl : existing.mobileImageUrl,
    input?.ctaUrl !== undefined ? input.ctaUrl : existing.ctaUrl,
    isPublished
  );

  const scheduleStartAt =
    input?.scheduleStartAt !== undefined || input?.scheduleStartDate !== undefined
      ? parseScheduleInputField(
          input?.scheduleStartAt,
          input?.scheduleStartDate,
          input?.scheduleStartTime,
          'start',
          '00:00'
        )
      : existing.scheduleStartAt;

  const scheduleEndAt =
    input?.scheduleEndAt !== undefined || input?.scheduleEndDate !== undefined
      ? parseScheduleInputField(
          input?.scheduleEndAt,
          input?.scheduleEndDate,
          input?.scheduleEndTime,
          'end',
          '23:59'
        )
      : existing.scheduleEndAt;

  if (
    scheduleStartAt &&
    scheduleEndAt &&
    new Date(scheduleEndAt).getTime() <= new Date(scheduleStartAt).getTime()
  ) {
    throw Object.assign(
      new Error('Schedule end date/time must be strictly after the start date/time.'),
      { status: 400 }
    );
  }

  const category =
    input?.categoryId !== undefined || input?.categoryName !== undefined
      ? await resolveCategoryForBanner(input?.categoryId, input?.categoryName)
      : { categoryId: existing.categoryId, categoryName: existing.categoryName };

  const updated = normalizeBannerRecord({
    ...existing,
    eyebrowLabel: input?.eyebrowLabel !== undefined ? input.eyebrowLabel : existing.eyebrowLabel,
    title,
    subtitle: input?.subtitle !== undefined ? input.subtitle : existing.subtitle,
    promotionalDescription:
      input?.promotionalDescription !== undefined
        ? input.promotionalDescription
        : existing.promotionalDescription,
    ctaText: input?.ctaText !== undefined ? input.ctaText : existing.ctaText,
    ctaUrl,
    ctaOpenInNewTab:
      input?.ctaOpenInNewTab !== undefined ? Boolean(input.ctaOpenInNewTab) : existing.ctaOpenInNewTab,
    categoryId: category.categoryId,
    categoryName: category.categoryName,
    desktopImageUrl,
    desktopImageMeta:
      input?.desktopImageMeta !== undefined
        ? input.desktopImageMeta
        : desktopImageUrl === existing.desktopImageUrl
        ? existing.desktopImageMeta
        : {},
    mobileImageUrl,
    mobileImageMeta:
      input?.mobileImageMeta !== undefined
        ? input.mobileImageMeta
        : mobileImageUrl === existing.mobileImageUrl
        ? existing.mobileImageMeta
        : {},
    desktopConfig: input?.desktopConfig !== undefined ? input.desktopConfig : existing.desktopConfig,
    mobileConfig: input?.mobileConfig !== undefined ? input.mobileConfig : existing.mobileConfig,
    overlayStrength:
      input?.overlayStrength !== undefined ? input.overlayStrength : existing.overlayStrength,
    textAlign: input?.textAlign !== undefined ? input.textAlign : existing.textAlign,
    contentPosition:
      input?.contentPosition !== undefined ? input.contentPosition : existing.contentPosition,
    themeColor: input?.themeColor !== undefined ? input.themeColor : existing.themeColor,
    featureTags: input?.featureTags !== undefined ? input.featureTags : existing.featureTags,
    displayOrder:
      input?.displayOrder !== undefined && Number.isFinite(Number(input.displayOrder))
        ? Math.max(1, Math.floor(Number(input.displayOrder)))
        : existing.displayOrder,
    isPublished,
    isActive,
    scheduleStartAt,
    scheduleEndAt,
    updatedById: actor?.id || existing.updatedById,
    updatedByName: actor?.name || existing.updatedByName,
    updatedAt: new Date().toISOString(),
  });

  if (promoBannerTableSupported) {
    const row = toPrismaRow(updated);
    const { id: _id, ...updateFields } = row;
    await supabaseAdmin.from('PromotionalBanner').update(updateFields).eq('id', id);
  }

  memorySnapshot.banners[id] = updated;
  saveLocalSnapshot(memorySnapshot);
  await persistCmsAuditEvent('PROMO_BANNER', 'UPSERT', id, updated, actor);
  await broadcastServerChange('PromotionalBanner', 'UPDATE', id, updated);

  return updated;
}

export async function duplicatePromotionalBanner(
  id: string,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<PromotionalBannerRecord> {
  const existing = await getPromotionalBannerById(id);
  if (!existing) {
    throw Object.assign(new Error('Banner not found.'), { status: 404 });
  }

  const all = await listPromotionalBanners();
  const maxOrder = all.reduce((max, item) => Math.max(max, item.displayOrder), 0);

  return createPromotionalBanner(
    {
      ...existing,
      title: `${existing.title} (Copy)`,
      displayOrder: maxOrder + 1,
      isPublished: false, // Duplicated banners start safely as Drafts
      isActive: true,
    },
    actor
  );
}

export async function reorderPromotionalBanners(
  orderedIds: string[],
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<PromotionalBannerRecord[]> {
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    throw Object.assign(new Error('orderedIds array is required.'), { status: 400 });
  }

  const banners = await listPromotionalBanners({ sortBy: 'displayOrder', sortDir: 'asc' });
  const byId = new Map(banners.map((b) => [b.id, b]));
  const seen = new Set<string>();
  const finalOrder: string[] = [];

  for (const id of orderedIds) {
    if (byId.has(id) && !seen.has(id)) {
      seen.add(id);
      finalOrder.push(id);
    }
  }
  for (const b of banners) {
    if (!seen.has(b.id)) finalOrder.push(b.id);
  }

  for (let i = 0; i < finalOrder.length; i++) {
    const bannerId = finalOrder[i];
    const current = byId.get(bannerId);
    if (current && current.displayOrder !== i + 1) {
      await updatePromotionalBanner(bannerId, { displayOrder: i + 1 }, actor);
    }
  }

  return listPromotionalBanners({ sortBy: 'displayOrder', sortDir: 'asc' });
}

export async function deletePromotionalBanner(
  id: string,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<void> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const existing = await getPromotionalBannerById(id);
  if (!existing) {
    throw Object.assign(new Error('Banner not found.'), { status: 404 });
  }

  const all = await listPromotionalBanners();
  const otherBanners = all.filter((b) => b.id !== id);
  const stillReferenced = (url?: string | null) =>
    Boolean(url) &&
    otherBanners.some((b) => b.desktopImageUrl === url || b.mobileImageUrl === url);

  // Clean up orphaned local/cloudinary files only if no duplicate/other banner references them
  const cleanupTargets = [
    { url: existing.desktopImageUrl, meta: existing.desktopImageMeta },
    { url: existing.mobileImageUrl, meta: existing.mobileImageMeta },
  ];

  for (const target of cleanupTargets) {
    if (!target.url || stillReferenced(target.url)) continue;
    if (target.meta?.storageProvider === 'CLOUDINARY' && target.meta.publicId && isCloudinaryConfigured()) {
      try {
        await deleteFromCloudinary(target.meta.publicId, 'image');
      } catch (err) {
        console.warn('[PROMO BANNER CLOUDINARY DELETE WARN]', err);
      }
    } else if (target.url.startsWith('/uploads/promo-banner-')) {
      const safeName = path.basename(target.url);
      const localPath = path.join(process.cwd(), 'uploads', safeName);
      if (fs.existsSync(localPath)) {
        try {
          fs.unlinkSync(localPath);
        } catch (_) {}
      }
    }
  }

  if (promoBannerTableSupported) {
    await supabaseAdmin.from('PromotionalBanner').delete().eq('id', id);
  }

  delete memorySnapshot.banners[id];
  if (!memorySnapshot.deletedBannerIds.includes(id)) {
    memorySnapshot.deletedBannerIds.push(id);
  }
  saveLocalSnapshot(memorySnapshot);
  await persistCmsAuditEvent('PROMO_BANNER', 'DELETE', id, { id, title: existing.title }, actor);
  await broadcastServerChange('PromotionalBanner', 'DELETE', id);
}
