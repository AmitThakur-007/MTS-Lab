import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { supabaseAdmin } from '../config/supabase';
import { broadcastServerChange } from './realtimeSync';
import { serverCache } from './serverCache';
import { deleteFromCloudinary, isCloudinaryConfigured } from './cloudinaryService';
import { isSafeHttpOrUploadUrl } from '../utils/securityHelpers';
import {
  isDevPermissionFallbackError,
  isLocalSnapshotEnabled,
  isSchemaOrDevPermissionUnavailableError,
  readLocalSnapshotJson,
  writeLocalSnapshotJson,
} from '../utils/localSnapshot';
import {
  DEFAULT_HOMEPAGE_SHOWCASE_CONFIG,
  DEFAULT_WHATSAPP_ENQUIRY_TEMPLATE,
  extractBannerPublishedSnapshot,
  getPublicShopProductEffectivePrice,
  HomepageSectionContentType,
  HomepageSectionLayout,
  HomepageSectionSourceMode,
  HomepageServicePriceType,
  HomepageShowcaseAdminPayload,
  HomepageShowcaseConfig,
  HomepageShowcaseItemRecord,
  HomepageShowcaseItemType,
  HomepageShowcaseLinkedServiceSummary,
  HomepageShowcasePublicPayload,
  HomepageShowcaseResolvedItem,
  HomepageShowcaseResolvedSection,
  HomepageShowcaseSectionCounts,
  HomepageShowcaseSectionRecord,
  HomepageStaticSlotRecord,
  isShopBannerCurrentlyEligible,
  isStaticSlotPlacement,
  MTS_SHOP_PUBLIC_ORIGIN,
  MTS_SHOP_WHATSAPP_DISPLAY,
  MTS_SHOP_WHATSAPP_NUMBER,
  normalizeBannerLayoutConfig,
  resolvePublishedBannerForPublic,
  resolveShopProductAvailability,
  sanitizeShopCtaUrl,
  ShopAvailabilityStatus,
  ShopBannerDeviceConfigs,
  ShopBannerLayoutConfig,
  ShopBannerPlacement,
  ShopBannerPublishedSnapshot,
  ShopBannerPublishState,
  ShopBannerRecord,
  ShopBannerStatus,
  ShopBannerTargetDevice,
  ShopCategoryRecord,
  ShopCategoryStatus,
  ShopEnquiryRecord,
  ShopEnquirySource,
  ShopEnquiryStatus,
  ShopGlobalSeoConfig,
  ShopHomepageSectionConfig,
  ShopMediaRecord,
  ShopOverviewMetrics,
  ShopProductFaqItem,
  ShopProductImage,
  ShopProductRecord,
  ShopProductSpecifications,
  ShopProductStatus,
  ShopPublicCatalogResponse,
  ShopPublicConfigResponse,
  ShopRedirectEntityType,
  ShopRedirectRecord,
  ShopRobotsConfig,
  ShopSeoAuditSummary,
  ShopSeoIssueItem,
  ShopSettingsPayload,
  ShopStorefrontPreviewResponse,
  ShopStoreSettingsConfig,
  ShopWhatsappSettingsConfig,
  slugifyShopText,
} from '../../../src/types/shop';
import {
  SITE_URL,
  STATIC_PAGES_SEO,
  applyProductSeoTemplate,
  buildSlugMap,
  validateShopProductSeoAeo,
} from '../../../src/lib/seo';
import { parseServiceItem } from './repairPriceImportExportService';
import { sanitizeServiceDescription } from '../../../src/lib/warrantyPolicy';

const DATA_DIR = path.join(process.cwd(), 'data');
const SHOP_CACHE_FILE = path.join(DATA_DIR, 'shop_foundation.json');

interface ShopFoundationSnapshot {
  categories: Record<string, ShopCategoryRecord>;
  productsMeta: Record<string, Partial<ShopProductRecord>>;
  media: Record<string, ShopMediaRecord>;
  banners: Record<string, ShopBannerRecord>;
  enquiries: Record<string, ShopEnquiryRecord>;
  redirects: Record<string, ShopRedirectRecord>;
  settings: ShopSettingsPayload | null;
  homepageShowcase?: {
    version?: number;
    config?: HomepageShowcaseConfig;
    items?: HomepageShowcaseItemRecord[];
    sections?: HomepageShowcaseSectionRecord[];
    staticSlots?: HomepageStaticSlotRecord[];
    updatedAt?: string;
    updatedByName?: string | null;
  } | null;
  deletedProductIds: string[];
  deletedCategoryIds: string[];
  deletedMediaIds: string[];
  deletedBannerIds: string[];
  deletedRedirectIds: string[];
  hydratedAt?: string;
}

const VALID_PRODUCT_STATUSES = new Set<ShopProductStatus>(['DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED']);
const VALID_AVAILABILITY_STATUSES = new Set<ShopAvailabilityStatus>([
  'IN_STOCK',
  'LIMITED_STOCK',
  'OUT_OF_STOCK',
  'ON_ORDER',
  'ENQUIRE',
]);
const VALID_CATEGORY_STATUSES = new Set<ShopCategoryStatus>(['ACTIVE', 'INACTIVE', 'ARCHIVED']);
const VALID_BANNER_PLACEMENTS = new Set<ShopBannerPlacement>([
  'MAIN_HOME_HERO',
  'SHOP_HERO',
  'SHOP_STATIC_1',
  'SHOP_STATIC_2',
  'SHOP_STATIC_3',
  'SHOP_PROMO',
  'CATEGORY_PROMO',
]);
const VALID_BANNER_STATUSES = new Set<ShopBannerStatus>(['ACTIVE', 'INACTIVE']);
const VALID_ENQUIRY_STATUSES = new Set<ShopEnquiryStatus>(['NEW', 'CONTACTED', 'FOLLOW_UP', 'RESOLVED']);
const VALID_ENQUIRY_SOURCES = new Set<ShopEnquirySource>([
  'PRODUCT_CARD',
  'PRODUCT_DETAIL',
  'BANNER_CTA',
  'STOREFRONT',
]);

const SCHEMA_RETRY_COOLDOWN_MS = 15_000;

let extendedProductColumnsSupported: boolean | null = null;
let productSeoColumnsSupported: boolean | null = null;
let shopCategoryTableSupported: boolean | null = null;
let shopMediaTableSupported: boolean | null = null;
let shopBannerTableSupported: boolean | null = null;
let shopBannerExtendedColumnsSupported: boolean | null = null;
let shopEnquiryTableSupported: boolean | null = null;
let shopSettingsTableSupported: boolean | null = null;
let shopRedirectTableSupported: boolean | null = null;
let lastSchemaProbeAt = 0;
let lastSupabaseHydrateAt = 0;
let schemaCapabilityDetectPromise: Promise<void> | null = null;
let snapshotHydrationPromise: Promise<ShopFoundationSnapshot> | null = null;

const shopSeoChangeListeners = new Set<() => void>();

export function onShopSeoChanged(listener: () => void): () => void {
  shopSeoChangeListeners.add(listener);
  return () => {
    shopSeoChangeListeners.delete(listener);
  };
}

export function notifyShopSeoChanged() {
  serverCache.invalidateNamespace('shop-public');
  for (const fn of shopSeoChangeListeners) {
    try {
      fn();
    } catch (_) {}
  }
}

const emptySnapshot = (): ShopFoundationSnapshot => ({
  categories: {},
  productsMeta: {},
  media: {},
  banners: {},
  enquiries: {},
  redirects: {},
  settings: null,
  homepageShowcase: null,
  deletedProductIds: [],
  deletedCategoryIds: [],
  deletedMediaIds: [],
  deletedBannerIds: [],
  deletedRedirectIds: [],
});

let memorySnapshot: ShopFoundationSnapshot = emptySnapshot();

export function resetShopStorageCacheForTest(): void {
  extendedProductColumnsSupported = null;
  productSeoColumnsSupported = null;
  shopCategoryTableSupported = null;
  shopMediaTableSupported = null;
  shopBannerTableSupported = null;
  shopBannerExtendedColumnsSupported = null;
  shopEnquiryTableSupported = null;
  shopSettingsTableSupported = null;
  shopRedirectTableSupported = null;
  lastSchemaProbeAt = 0;
  lastSupabaseHydrateAt = 0;
  schemaCapabilityDetectPromise = null;
  snapshotHydrationPromise = null;
  memorySnapshot = emptySnapshot();
}

function loadLocalSnapshot(): ShopFoundationSnapshot {
  if (!isLocalSnapshotEnabled()) {
    return emptySnapshot();
  }
  const parsed = readLocalSnapshotJson<Partial<ShopFoundationSnapshot>>(
    SHOP_CACHE_FILE,
    emptySnapshot,
    'SHOP_STORAGE_LOCAL_READ'
  );
  return {
    categories: parsed?.categories && typeof parsed.categories === 'object' ? parsed.categories : {},
    productsMeta: parsed?.productsMeta && typeof parsed.productsMeta === 'object' ? parsed.productsMeta : {},
    media: parsed?.media && typeof parsed.media === 'object' ? parsed.media : {},
    banners: parsed?.banners && typeof parsed.banners === 'object' ? parsed.banners : {},
    enquiries: parsed?.enquiries && typeof parsed.enquiries === 'object' ? parsed.enquiries : {},
    redirects: parsed?.redirects && typeof parsed.redirects === 'object' ? parsed.redirects : {},
    settings: parsed?.settings && typeof parsed.settings === 'object' ? parsed.settings : null,
    homepageShowcase:
      parsed?.homepageShowcase && typeof parsed.homepageShowcase === 'object'
        ? parsed.homepageShowcase
        : null,
    deletedProductIds: Array.isArray(parsed?.deletedProductIds) ? parsed.deletedProductIds : [],
    deletedCategoryIds: Array.isArray(parsed?.deletedCategoryIds) ? parsed.deletedCategoryIds : [],
    deletedMediaIds: Array.isArray(parsed?.deletedMediaIds) ? parsed.deletedMediaIds : [],
    deletedBannerIds: Array.isArray(parsed?.deletedBannerIds) ? parsed.deletedBannerIds : [],
    deletedRedirectIds: Array.isArray(parsed?.deletedRedirectIds) ? parsed.deletedRedirectIds : [],
    hydratedAt: parsed?.hydratedAt,
  };
}

function saveLocalSnapshot(snapshot: ShopFoundationSnapshot) {
  if (!isLocalSnapshotEnabled()) {
    return;
  }
  writeLocalSnapshotJson(
    SHOP_CACHE_FILE,
    { ...snapshot, hydratedAt: new Date().toISOString() },
    'SHOP_STORAGE_LOCAL_SAVE'
  );
}

async function detectSchemaCapabilities(): Promise<void> {
  const now = Date.now();
  if (now - lastSchemaProbeAt >= SCHEMA_RETRY_COOLDOWN_MS) {
    if (extendedProductColumnsSupported === false) extendedProductColumnsSupported = null;
    if (productSeoColumnsSupported === false) productSeoColumnsSupported = null;
    if (shopCategoryTableSupported === false) shopCategoryTableSupported = null;
    if (shopMediaTableSupported === false) shopMediaTableSupported = null;
    if (shopBannerTableSupported === false) shopBannerTableSupported = null;
    if (shopBannerExtendedColumnsSupported === false) shopBannerExtendedColumnsSupported = null;
    if (shopEnquiryTableSupported === false) shopEnquiryTableSupported = null;
    if (shopSettingsTableSupported === false) shopSettingsTableSupported = null;
    if (shopRedirectTableSupported === false) shopRedirectTableSupported = null;
  }

  if (
    extendedProductColumnsSupported !== null &&
    productSeoColumnsSupported !== null &&
    shopCategoryTableSupported !== null &&
    shopMediaTableSupported !== null &&
    shopBannerTableSupported !== null &&
    shopBannerExtendedColumnsSupported !== null &&
    shopEnquiryTableSupported !== null &&
    shopSettingsTableSupported !== null &&
    shopRedirectTableSupported !== null
  ) {
    return;
  }

  if (schemaCapabilityDetectPromise) {
    return schemaCapabilityDetectPromise;
  }

  lastSchemaProbeAt = now;

  const probeCapability = async (
    label: string,
    queryFn: () => PromiseLike<{ error: any }>
  ): Promise<boolean> => {
    try {
      const { error } = await queryFn();
      if (!error) return true;
      if (isSchemaOrDevPermissionUnavailableError(error)) return false;
      console.error(`[SHOP SCHEMA CHECK ERROR] ${label}`, {
        code: error.code,
        message: error.message,
      });
      throw Object.assign(new Error('Shop database is temporarily unavailable.'), { status: 503 });
    } catch (err: any) {
      if (err?.status === 503) throw err;
      if (isSchemaOrDevPermissionUnavailableError(err)) return false;
      console.error(`[SHOP SCHEMA CHECK EXCEPTION] ${label}`, {
        message: err?.message || 'Unknown database error',
      });
      throw Object.assign(new Error('Shop database is temporarily unavailable.'), { status: 503 });
    }
  };

  schemaCapabilityDetectPromise = (async () => {
    const tasks: Array<Promise<void>> = [];

    if (extendedProductColumnsSupported === null) {
      tasks.push(
        (async () => {
          extendedProductColumnsSupported = await probeCapability('Product.extended', () =>
            supabaseAdmin.from('Product').select('id,slug,sku,status').limit(1)
          );
        })()
      );
    }

    if (productSeoColumnsSupported === null) {
      tasks.push(
        (async () => {
          productSeoColumnsSupported = await probeCapability('Product.seo', () =>
            supabaseAdmin
              .from('Product')
              .select('id,seoTitle,noIndex,aeoDirectAnswer,aeoFaqsJson')
              .limit(1)
          );
        })()
      );
    }

    if (shopCategoryTableSupported === null) {
      tasks.push(
        (async () => {
          shopCategoryTableSupported = await probeCapability('ShopCategory', () =>
            supabaseAdmin.from('ShopCategory').select('id').limit(1)
          );
        })()
      );
    }

    if (shopMediaTableSupported === null) {
      tasks.push(
        (async () => {
          shopMediaTableSupported = await probeCapability('ShopMedia', () =>
            supabaseAdmin.from('ShopMedia').select('id').limit(1)
          );
        })()
      );
    }

    if (shopBannerTableSupported === null) {
      tasks.push(
        (async () => {
          shopBannerTableSupported = await probeCapability('ShopBanner', () =>
            supabaseAdmin.from('ShopBanner').select('id').limit(1)
          );
        })()
      );
    }

    if (shopBannerExtendedColumnsSupported === null) {
      tasks.push(
        (async () => {
          shopBannerExtendedColumnsSupported = await probeCapability('ShopBanner.extended', () =>
            supabaseAdmin
              .from('ShopBanner')
              .select('id,badgeText,publishState,publishedSnapshotJson,staticSlotConfigJson,deviceConfigsJson')
              .limit(1)
          );
        })()
      );
    }

    if (shopEnquiryTableSupported === null) {
      tasks.push(
        (async () => {
          shopEnquiryTableSupported = await probeCapability('ShopEnquiry', () =>
            supabaseAdmin.from('ShopEnquiry').select('id').limit(1)
          );
        })()
      );
    }

    if (shopSettingsTableSupported === null) {
      tasks.push(
        (async () => {
          shopSettingsTableSupported = await probeCapability('ShopSettings', () =>
            supabaseAdmin.from('ShopSettings').select('id').limit(1)
          );
        })()
      );
    }

    if (shopRedirectTableSupported === null) {
      tasks.push(
        (async () => {
          shopRedirectTableSupported = await probeCapability('ShopRedirect', () =>
            supabaseAdmin.from('ShopRedirect').select('id').limit(1)
          );
        })()
      );
    }

    await Promise.all(tasks);
  })().finally(() => {
    schemaCapabilityDetectPromise = null;
  });

  return schemaCapabilityDetectPromise;
}

async function hydrateSnapshotFromSupabase(force = false): Promise<ShopFoundationSnapshot> {
  if (!isLocalSnapshotEnabled()) {
    memorySnapshot = emptySnapshot();
    return memorySnapshot;
  }

  const now = Date.now();
  if (!force && lastSupabaseHydrateAt > 0 && now - lastSupabaseHydrateAt < 4000) {
    return memorySnapshot;
  }

  if (!force && snapshotHydrationPromise) {
    return snapshotHydrationPromise;
  }

  const run = (async (): Promise<ShopFoundationSnapshot> => {
    const next = loadLocalSnapshot();
    lastSupabaseHydrateAt = Date.now();
    memorySnapshot = next;
    return memorySnapshot;
  })().finally(() => {
    snapshotHydrationPromise = null;
  });

  if (!force) {
    snapshotHydrationPromise = run;
  }

  return run;
}

export function sanitizeSafeText(value: unknown, maxLength = 2000): string {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim()
    .slice(0, maxLength);
}

export function sanitizeOptionalText(value: unknown, maxLength = 2000): string | null {
  const cleaned = sanitizeSafeText(value, maxLength);
  return cleaned ? cleaned : null;
}

export function isValidShopImageUrl(url: unknown): boolean {
  return isSafeHttpOrUploadUrl(url);
}

export function normalizeGalleryImages(
  input: any,
  fallbackMainUrl?: string | null,
  fallbackAlt?: string
): ShopProductImage[] {
  const rawList = Array.isArray(input) ? input : [];
  const normalized: ShopProductImage[] = [];
  const seenUrls = new Set<string>();

  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || !isValidShopImageUrl(item.url)) continue;
    const url = String(item.url).trim();
    if (seenUrls.has(url)) continue;
    seenUrls.add(url);
    normalized.push({
      id: sanitizeSafeText(item.id, 80) || uuidv4(),
      mediaId: sanitizeOptionalText(item.mediaId, 80),
      url,
      altText: sanitizeSafeText(item.altText, 240) || sanitizeSafeText(fallbackAlt, 240) || 'Product image',
      caption: sanitizeSafeText(item.caption, 300) || undefined,
      sortOrder: typeof item.sortOrder === 'number' && Number.isFinite(item.sortOrder) ? item.sortOrder : i,
      isMain: Boolean(item.isMain),
    });
  }

  if (fallbackMainUrl && isValidShopImageUrl(fallbackMainUrl)) {
    const cleanMain = fallbackMainUrl.trim();
    const existingMainIdx = normalized.findIndex((img) => img.url === cleanMain);
    if (existingMainIdx === -1) {
      normalized.unshift({
        id: uuidv4(),
        url: cleanMain,
        altText: sanitizeSafeText(fallbackAlt, 240) || 'Product image',
        sortOrder: 0,
        isMain: true,
      });
    } else if (!normalized.some((img) => img.isMain)) {
      normalized[existingMainIdx].isMain = true;
    }
  }

  if (normalized.length > 0 && !normalized.some((img) => img.isMain)) {
    normalized[0].isMain = true;
  }

  let foundMain = false;
  return normalized
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((img, idx) => {
      const isMain = img.isMain && !foundMain;
      if (isMain) foundMain = true;
      return { ...img, sortOrder: idx, isMain };
    });
}

export function normalizeSpecifications(input: any): ShopProductSpecifications {
  const raw = input && typeof input === 'object' ? input : {};
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  const items = rawItems
    .map((item: any) => ({
      id: sanitizeSafeText(item?.id, 80) || uuidv4(),
      name: sanitizeSafeText(item?.name, 120),
      value: sanitizeSafeText(item?.value, 500),
    }))
    .filter((item: any) => item.name.length > 0 && item.value.length > 0);

  return {
    items,
    deviceCompatibility: sanitizeOptionalText(raw.deviceCompatibility, 500) || undefined,
    technicalDetails: sanitizeOptionalText(raw.technicalDetails, 4000) || undefined,
    packageContents: sanitizeOptionalText(raw.packageContents, 1000) || undefined,
    condition: sanitizeOptionalText(raw.condition, 160) || undefined,
    qualityGrade: sanitizeOptionalText(raw.qualityGrade, 160) || undefined,
    warrantyInfo: sanitizeOptionalText(raw.warrantyInfo, 500) || undefined,
    notes: sanitizeOptionalText(raw.notes, 2000) || undefined,
  };
}

function normalizeProductStatus(status: unknown, fallback: ShopProductStatus = 'DRAFT'): ShopProductStatus {
  const s = String(status || '').trim().toUpperCase() as ShopProductStatus;
  return VALID_PRODUCT_STATUSES.has(s) ? s : fallback;
}

function normalizeAvailabilityStatus(
  status: unknown,
  stockQuantity: number,
  trackStock: boolean
): ShopAvailabilityStatus {
  const s = String(status || '').trim().toUpperCase() as ShopAvailabilityStatus;
  if (VALID_AVAILABILITY_STATUSES.has(s)) {
    if (trackStock && stockQuantity <= 0 && s === 'IN_STOCK') {
      return 'OUT_OF_STOCK';
    }
    return s;
  }
  if (trackStock && stockQuantity <= 0) return 'OUT_OF_STOCK';
  return 'ENQUIRE';
}

function normalizeCategoryRecord(raw: any, productCount = 0): ShopCategoryRecord {
  const statusUpper = String(raw?.status || 'ACTIVE').trim().toUpperCase() as ShopCategoryStatus;
  const status: ShopCategoryStatus = VALID_CATEGORY_STATUSES.has(statusUpper) ? statusUpper : 'ACTIVE';
  const isArchived = Boolean(raw?.isArchived) || status === 'ARCHIVED';
  const name = sanitizeSafeText(raw?.name, 120) || 'Unnamed Category';
  return {
    id: String(raw?.id || uuidv4()),
    name,
    slug: slugifyShopText(raw?.slug || name) || `category-${String(raw?.id || '').slice(0, 8)}`,
    imageUrl: isValidShopImageUrl(raw?.imageUrl) ? String(raw.imageUrl).trim() : null,
    shortDescription: sanitizeOptionalText(raw?.shortDescription, 500),
    displayOrder: Number.isFinite(Number(raw?.displayOrder)) ? Number(raw.displayOrder) : 1,
    status: isArchived ? 'ARCHIVED' : status,
    isArchived,
    seoMetaTitle: sanitizeOptionalText(raw?.seoMetaTitle, 160),
    seoMetaDescription: sanitizeOptionalText(raw?.seoMetaDescription, 320),
    seoCanonicalSlug: raw?.seoCanonicalSlug ? slugifyShopText(raw.seoCanonicalSlug) : null,
    productCount,
    createdById: raw?.createdById || null,
    updatedById: raw?.updatedById || null,
    createdAt: raw?.createdAt || new Date().toISOString(),
    updatedAt: raw?.updatedAt || new Date().toISOString(),
  };
}

function normalizeProductFaqs(input: any): ShopProductFaqItem[] {
  if (!Array.isArray(input)) return [];
  return input
    .map((item: any) => ({
      id: sanitizeSafeText(item?.id, 80) || uuidv4(),
      question: sanitizeSafeText(item?.question, 300),
      answer: sanitizeSafeText(item?.answer, 2000),
    }))
    .filter((faq) => faq.question.length > 0 && faq.answer.length > 0)
    .slice(0, 15);
}

function normalizeSeoCanonicalInput(raw: unknown): string | null {
  const cleaned = sanitizeOptionalText(raw, 500);
  if (!cleaned) return null;
  if (cleaned.startsWith('/')) {
    return `${SITE_URL}${cleaned}`;
  }
  try {
    const parsed = new URL(cleaned);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {}
  return null;
}

function mergeProductRow(dbRow: any, meta: Partial<ShopProductRecord> | undefined, categoriesMap: Map<string, ShopCategoryRecord>): ShopProductRecord {
  const merged = {
    ...(dbRow || {}),
    ...(meta || {}),
  };

  const name = sanitizeSafeText(merged.name, 200) || 'Untitled Product';
  const stockQuantity = Math.max(0, Math.floor(Number(merged.stockQuantity ?? 0) || 0));
  const trackStock = merged.trackStock !== undefined ? Boolean(merged.trackStock) : true;
  const showPublicPrice = merged.showPublicPrice !== undefined ? Boolean(merged.showPublicPrice) : true;
  const price = Math.max(0, Number(merged.price ?? 0) || 0);
  const discountPrice =
    merged.discountPrice !== null && merged.discountPrice !== undefined && Number(merged.discountPrice) > 0
      ? Number(merged.discountPrice)
      : null;

  const matchedCategoryById = merged.categoryId ? categoriesMap.get(String(merged.categoryId)) : undefined;
  const categoryName =
    matchedCategoryById?.name ||
    sanitizeSafeText(merged.category, 120) ||
    'Uncategorized';

  const gallerySource =
    Array.isArray(merged.galleryImages)
      ? merged.galleryImages
      : Array.isArray(merged.galleryImagesJson)
      ? merged.galleryImagesJson
      : [];

  const galleryImages = normalizeGalleryImages(gallerySource, merged.imageUrl, name);
  const mainImage = galleryImages.find((g) => g.isMain) || galleryImages[0];
  const imageUrl = mainImage?.url || (isValidShopImageUrl(merged.imageUrl) ? String(merged.imageUrl).trim() : null);

  const specsSource = merged.specifications || merged.specificationsJson || {};
  const specifications = normalizeSpecifications(specsSource);

  const status = normalizeProductStatus(merged.status, 'DRAFT');
  const availabilityStatus = normalizeAvailabilityStatus(merged.availabilityStatus, stockQuantity, trackStock);

  const faqsSource = Array.isArray(merged.aeoFaqs)
    ? merged.aeoFaqs
    : Array.isArray(merged.aeoFaqsJson)
    ? merged.aeoFaqsJson
    : [];
  const aeoFaqs = normalizeProductFaqs(faqsSource);
  const ogImageUrl = isValidShopImageUrl(merged.ogImageUrl) ? String(merged.ogImageUrl).trim() : null;

  return {
    id: String(merged.id),
    name,
    slug: slugifyShopText(merged.slug || `${name}-${String(merged.id).slice(0, 6)}`),
    sku: sanitizeOptionalText(merged.sku, 80),
    categoryId: matchedCategoryById?.id || sanitizeOptionalText(merged.categoryId, 80),
    category: categoryName,
    brand: sanitizeOptionalText(merged.brand, 100),
    model: sanitizeOptionalText(merged.model, 140),
    shortDescription: sanitizeOptionalText(merged.shortDescription, 500),
    fullDescription: sanitizeOptionalText(merged.fullDescription || merged.description, 10000),
    description: sanitizeOptionalText(merged.fullDescription || merged.description || merged.shortDescription, 10000),
    price,
    discountPrice,
    priceLabel: sanitizeOptionalText(merged.priceLabel, 120),
    showPublicPrice,
    availabilityStatus,
    stockQuantity,
    trackStock,
    customEnquiryMessage: sanitizeOptionalText(merged.customEnquiryMessage, 500),
    imageUrl,
    galleryImages,
    specifications,
    status,
    isFeatured: Boolean(merged.isFeatured),
    isBestSeller: Boolean(merged.isBestSeller),
    rating: Number(merged.rating ?? 4.8) || 4.8,
    seoTitle: sanitizeOptionalText(merged.seoTitle, 160),
    seoMetaDescription: sanitizeOptionalText(merged.seoMetaDescription, 320),
    seoCanonicalUrl: normalizeSeoCanonicalInput(merged.seoCanonicalUrl),
    focusKeyword: sanitizeOptionalText(merged.focusKeyword, 120),
    secondaryKeywords: sanitizeOptionalText(merged.secondaryKeywords, 300),
    ogTitle: sanitizeOptionalText(merged.ogTitle, 160),
    ogDescription: sanitizeOptionalText(merged.ogDescription, 320),
    ogImageUrl,
    noIndex: Boolean(merged.noIndex),
    aeoDirectAnswer: sanitizeOptionalText(merged.aeoDirectAnswer, 1200),
    aeoFaqs,
    publishedAt: merged.publishedAt || (status === 'PUBLISHED' ? merged.updatedAt || merged.createdAt : null),
    createdById: merged.createdById || null,
    updatedById: merged.updatedById || null,
    createdAt: merged.createdAt || new Date().toISOString(),
    updatedAt: merged.updatedAt || new Date().toISOString(),
  };
}

// ============================================================================
// PUBLIC / INTERNAL READ QUERIES
// ============================================================================

export function buildShopProductSearchHaystack(p: ShopProductRecord): string {
  const specItems = Array.isArray(p.specifications?.items)
    ? p.specifications.items.map((item) => `${item?.name || ''} ${item?.value || ''}`).join(' ')
    : '';
  return [
    p.name,
    p.slug,
    p.sku,
    p.brand,
    p.model,
    p.category,
    p.shortDescription,
    p.fullDescription,
    p.description,
    p.priceLabel,
    p.seoTitle,
    p.focusKeyword,
    p.secondaryKeywords,
    p.specifications?.deviceCompatibility,
    p.specifications?.technicalDetails,
    p.specifications?.qualityGrade,
    p.specifications?.condition,
    p.specifications?.packageContents,
    p.specifications?.warrantyInfo,
    p.specifications?.notes,
    specItems,
  ]
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function matchesShopProductSearch(p: ShopProductRecord, rawSearch?: string): boolean {
  const q = String(rawSearch || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!q) return true;
  const haystack = buildShopProductSearchHaystack(p);
  if (haystack.includes(q)) return true;
  const tokens = q.split(/\s+/).filter(Boolean);
  return tokens.length > 0 && tokens.every((token) => haystack.includes(token));
}

export function scoreShopProductSearchRelevance(p: ShopProductRecord, rawSearch?: string): number {
  const q = String(rawSearch || '').replace(/\s+/g, ' ').trim().toLowerCase();
  if (!q) return 0;

  const sku = String(p.sku || '').trim().toLowerCase();
  const name = String(p.name || '').trim().toLowerCase();
  const brand = String(p.brand || '').trim().toLowerCase();
  const model = String(p.model || '').trim().toLowerCase();
  const category = String(p.category || '').trim().toLowerCase();
  const compat = String(p.specifications?.deviceCompatibility || '').trim().toLowerCase();
  const specValues = Array.isArray(p.specifications?.items)
    ? p.specifications.items.map((i) => `${i?.name || ''} ${i?.value || ''}`).join(' ').toLowerCase()
    : '';
  const keywords = `${p.focusKeyword || ''} ${p.secondaryKeywords || ''}`.toLowerCase();

  let score = 0;

  if (sku && sku === q) score += 120;
  else if (sku && sku.includes(q)) score += 60;

  if (name === q || model === q) score += 100;
  else if (name.startsWith(q)) score += 75;
  else if (name.includes(q)) score += 55;

  if (compat.includes(q) || model.includes(q)) score += 45;
  if (brand.includes(q) || category.includes(q)) score += 35;
  if (specValues.includes(q) || keywords.includes(q)) score += 30;

  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    const primaryText = `${name} ${brand} ${model} ${compat} ${category} ${sku}`;
    if (tokens.every((t) => primaryText.includes(t))) {
      score += 32;
    }
    const matchedPrimaryCount = tokens.filter((t) => primaryText.includes(t)).length;
    score += matchedPrimaryCount * 6;
  }

  if (p.isFeatured) score += 4;
  if (p.isBestSeller) score += 2;
  return score;
}

export async function listShopCategories(options?: {
  includeArchived?: boolean;
  activeOnly?: boolean;
  skipProductCounts?: boolean;
}): Promise<ShopCategoryRecord[]> {
  await detectSchemaCapabilities();
  const snapshot = await hydrateSnapshotFromSupabase();
  const useLocalSnapshot = isLocalSnapshotEnabled();
  const rawCategoriesMap = new Map<string, any>();

  const fetchCategories = async () => {
    if (!shopCategoryTableSupported) return [] as any[];
    const { data, error } = await supabaseAdmin
      .from('ShopCategory')
      .select('*')
      .order('displayOrder', { ascending: true });
    if (error) {
      if (isSchemaOrDevPermissionUnavailableError(error)) {
        shopCategoryTableSupported = false;
        return [] as any[];
      }
      console.error('[SHOP CATEGORIES DB READ ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to load shop categories from database.'), { status: 503 });
    }
    return Array.isArray(data) ? data : [];
  };

  const [dbCategories, productsForCounts] = await Promise.all([
    fetchCategories(),
    options?.skipProductCounts ? Promise.resolve([] as ShopProductRecord[]) : listShopProducts(),
  ]);

  for (const row of dbCategories) {
    if (!useLocalSnapshot || !snapshot.deletedCategoryIds.includes(row.id)) {
      rawCategoriesMap.set(row.id, row);
    }
  }

  if (useLocalSnapshot) {
    for (const [id, cat] of Object.entries(snapshot.categories)) {
      if (!snapshot.deletedCategoryIds.includes(id)) {
        rawCategoriesMap.set(id, { ...(rawCategoriesMap.get(id) || {}), ...cat });
      }
    }
  }

  const countById = new Map<string, number>();
  const countByName = new Map<string, number>();
  if (!options?.skipProductCounts) {
    // Count linked products accurately (excluding deleted products)
    for (const p of productsForCounts) {
      if (p.categoryId) {
        countById.set(p.categoryId, (countById.get(p.categoryId) || 0) + 1);
      } else if (p.category) {
        const key = p.category.trim().toLowerCase();
        countByName.set(key, (countByName.get(key) || 0) + 1);
      }
    }
  }

  let list = Array.from(rawCategoriesMap.values()).map((raw) => {
    const base = normalizeCategoryRecord(raw, 0);
    const byId = countById.get(base.id) || 0;
    const byName = countByName.get(base.name.trim().toLowerCase()) || 0;
    return {
      ...base,
      productCount: byId + byName,
    };
  });

  if (!options?.includeArchived) {
    list = list.filter((c) => !c.isArchived && c.status !== 'ARCHIVED');
  }
  if (options?.activeOnly) {
    list = list.filter((c) => c.status === 'ACTIVE' && !c.isArchived);
  }

  return list.sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
}

export async function listShopProducts(filters?: {
  status?: string;
  categoryId?: string;
  category?: string;
  availabilityStatus?: string;
  brand?: string;
  search?: string;
  featuredOnly?: boolean;
  publicOnly?: boolean;
}): Promise<ShopProductRecord[]> {
  await detectSchemaCapabilities();
  const snapshot = await hydrateSnapshotFromSupabase();
  const useLocalSnapshot = isLocalSnapshotEnabled();

  // Build categories lookup without recursion
  const rawCatMap = new Map<string, ShopCategoryRecord>();
  if (shopCategoryTableSupported) {
    const { data, error: catErr } = await supabaseAdmin.from('ShopCategory').select('*');
    if (catErr) {
      if (isSchemaOrDevPermissionUnavailableError(catErr)) {
        shopCategoryTableSupported = false;
      } else {
        console.error('[SHOP PRODUCT CATEGORIES READ ERROR]', { code: catErr.code, message: catErr.message });
        throw Object.assign(new Error('Failed to load shop categories from database.'), { status: 503 });
      }
    } else if (Array.isArray(data)) {
      for (const r of data) {
        if (!useLocalSnapshot || !snapshot.deletedCategoryIds.includes(r.id)) {
          rawCatMap.set(r.id, normalizeCategoryRecord(r));
        }
      }
    }
  }
  if (useLocalSnapshot) {
    for (const [id, c] of Object.entries(snapshot.categories)) {
      if (!snapshot.deletedCategoryIds.includes(id)) {
        rawCatMap.set(id, normalizeCategoryRecord({ ...(rawCatMap.get(id) || {}), ...c }));
      }
    }
  }

  const dbRowsMap = new Map<string, any>();
  const { data, error } = await supabaseAdmin
    .from('Product')
    .select('*')
    .order('createdAt', { ascending: false });
  if (error) {
    if (!isDevPermissionFallbackError(error)) {
      console.error('[SHOP PRODUCTS DB READ ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to load shop products from database.'), { status: 503 });
    }
  } else if (Array.isArray(data)) {
    for (const row of data) {
      if (!useLocalSnapshot || !snapshot.deletedProductIds.includes(row.id)) {
        dbRowsMap.set(row.id, row);
      }
    }
  }

  if (useLocalSnapshot) {
    // Merge local dev snapshot products that might not yet exist in DB
    for (const [id, meta] of Object.entries(snapshot.productsMeta)) {
      if (!snapshot.deletedProductIds.includes(id) && !dbRowsMap.has(id)) {
        dbRowsMap.set(id, meta);
      }
    }
  }

  let items = Array.from(dbRowsMap.entries()).map(([id, dbRow]) =>
    mergeProductRow(dbRow, useLocalSnapshot ? snapshot.productsMeta[id] : undefined, rawCatMap)
  );

  if (filters?.publicOnly) {
    items = items.filter((p) => p.status === 'PUBLISHED');
  } else if (filters?.status && filters.status !== 'ALL') {
    const targetStatus = String(filters.status).toUpperCase();
    items = items.filter((p) => p.status === targetStatus);
  }

  if (filters?.categoryId && filters.categoryId !== 'ALL') {
    items = items.filter((p) => p.categoryId === filters.categoryId);
  } else if (filters?.category && filters.category !== 'ALL') {
    const catLower = String(filters.category).trim().toLowerCase();
    items = items.filter((p) => p.category.toLowerCase() === catLower);
  }

  if (filters?.availabilityStatus && filters.availabilityStatus !== 'ALL') {
    const avail = String(filters.availabilityStatus).toUpperCase();
    items = items.filter((p) => p.availabilityStatus === avail);
  }

  if (filters?.brand && filters.brand !== 'ALL') {
    const brandLower = String(filters.brand).trim().toLowerCase();
    items = items.filter((p) => (p.brand || '').toLowerCase() === brandLower);
  }

  if (filters?.featuredOnly) {
    items = items.filter((p) => p.isFeatured);
  }

  if (filters?.search && filters.search.trim()) {
    items = items.filter((p) => matchesShopProductSearch(p, filters.search));
  }

  return items.sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

export async function getShopProductById(idOrSlug: string, publicOnly = false): Promise<ShopProductRecord | null> {
  const all = await listShopProducts({ publicOnly });
  return all.find((p) => p.id === idOrSlug || p.slug === idOrSlug) || null;
}

export async function getShopOverviewMetrics(): Promise<ShopOverviewMetrics> {
  const [products, categories, media, banners, enquiries] = await Promise.all([
    listShopProducts(),
    listShopCategories({ includeArchived: true, skipProductCounts: true }),
    listShopMedia(),
    listShopBanners(),
    listShopEnquiries(),
  ]);

  const totalProducts = products.length;
  const publishedProducts = products.filter((p) => p.status === 'PUBLISHED').length;
  const draftProducts = products.filter((p) => p.status === 'DRAFT').length;
  const unpublishedProducts = products.filter((p) => p.status === 'UNPUBLISHED').length;
  const archivedProducts = products.filter((p) => p.status === 'ARCHIVED').length;
  const activeCategories = categories.filter((c) => c.status === 'ACTIVE' && !c.isArchived).length;
  const outOfStockProducts = products.filter(
    (p) => p.status !== 'ARCHIVED' && (p.availabilityStatus === 'OUT_OF_STOCK' || (p.trackStock && p.stockQuantity <= 0))
  ).length;
  const activeBanners = banners.filter((b) => isShopBannerCurrentlyEligible(b)).length;
  const newEnquiries = enquiries.filter((e) => e.status === 'NEW').length;

  const recentlyAdded = [...products]
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 6);

  const recentlyUpdated = [...products]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 6);

  return {
    totalProducts,
    publishedProducts,
    draftProducts,
    unpublishedProducts,
    archivedProducts,
    activeCategories,
    totalCategories: categories.filter((c) => !c.isArchived).length,
    outOfStockProducts,
    totalMediaAssets: media.length,
    activeBanners,
    totalBanners: banners.length,
    totalEnquiries: enquiries.length,
    newEnquiries,
    recentlyAdded,
    recentlyUpdated,
  };
}

// ============================================================================
// PRODUCT MUTATIONS
// ============================================================================

async function generateUniqueProductSlug(baseInput: string, excludeId?: string): Promise<string> {
  const existing = await listShopProducts();
  const used = new Set(
    existing.filter((p) => p.id !== excludeId).map((p) => p.slug.toLowerCase())
  );
  const base = slugifyShopText(baseInput) || `product-${Date.now()}`;
  if (!used.has(base)) return base;
  let counter = 2;
  while (used.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

export async function createShopProduct(
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<ShopProductRecord> {
  await detectSchemaCapabilities();
  if (!extendedProductColumnsSupported && !isLocalSnapshotEnabled()) {
    throw Object.assign(
      new Error('Product extended database columns are not available. Please run the latest database migration.'),
      { status: 503 }
    );
  }
  await hydrateSnapshotFromSupabase();

  const name = sanitizeSafeText(input?.name, 200);
  if (!name) {
    throw Object.assign(new Error('Product title is required.'), { status: 400 });
  }

  const existingProducts = await listShopProducts();
  const categories = await listShopCategories({ includeArchived: true });

  const requestedSlug = input?.slug ? slugifyShopText(input.slug) : '';
  if (requestedSlug) {
    const slugConflict = existingProducts.find((p) => p.slug.toLowerCase() === requestedSlug);
    if (slugConflict) {
      throw Object.assign(new Error(`Product slug "${requestedSlug}" is already in use.`), { status: 409 });
    }
  }
  const slug = requestedSlug || (await generateUniqueProductSlug(name));

  const sku = sanitizeOptionalText(input?.sku, 80);
  if (sku) {
    const skuConflict = existingProducts.find((p) => (p.sku || '').toLowerCase() === sku.toLowerCase());
    if (skuConflict) {
      throw Object.assign(new Error(`SKU "${sku}" is already assigned to another product.`), { status: 409 });
    }
  }

  let categoryId = sanitizeOptionalText(input?.categoryId, 80);
  let categoryName = sanitizeSafeText(input?.category, 120);
  if (categoryId) {
    const matchedCat = categories.find((c) => c.id === categoryId);
    if (!matchedCat) {
      throw Object.assign(new Error('Selected product category does not exist.'), { status: 400 });
    }
    categoryName = matchedCat.name;
  } else if (categoryName) {
    const matchedByName = categories.find((c) => c.name.toLowerCase() === categoryName.toLowerCase());
    if (matchedByName) {
      categoryId = matchedByName.id;
      categoryName = matchedByName.name;
    }
  } else {
    categoryName = 'Uncategorized';
  }

  const now = new Date().toISOString();
  const id = uuidv4();
  const stockQuantity = Math.max(0, Math.floor(Number(input?.stockQuantity ?? 0) || 0));
  const trackStock = input?.trackStock !== undefined ? Boolean(input.trackStock) : true;
  const price = input?.price !== undefined && input?.price !== null && input?.price !== ''
    ? Math.max(0, Number(input.price) || 0)
    : 0;
  const discountPrice =
    input?.discountPrice !== undefined && input?.discountPrice !== null && input?.discountPrice !== '' && Number(input.discountPrice) > 0
      ? Number(input.discountPrice)
      : null;

  const status = normalizeProductStatus(input?.status, 'DRAFT');
  const availabilityStatus = normalizeAvailabilityStatus(input?.availabilityStatus, stockQuantity, trackStock);
  const galleryImages = normalizeGalleryImages(input?.galleryImages, input?.imageUrl, name);
  const mainImage = galleryImages.find((g) => g.isMain) || galleryImages[0];
  const imageUrl = mainImage?.url || (isValidShopImageUrl(input?.imageUrl) ? String(input.imageUrl).trim() : null);
  const specifications = normalizeSpecifications(input?.specifications);

  const shortDescription = sanitizeOptionalText(input?.shortDescription, 500);
  const fullDescription = sanitizeOptionalText(input?.fullDescription ?? input?.description, 10000);

  const record: ShopProductRecord = {
    id,
    name,
    slug,
    sku,
    categoryId,
    category: categoryName,
    brand: sanitizeOptionalText(input?.brand, 100),
    model: sanitizeOptionalText(input?.model, 140),
    shortDescription,
    fullDescription,
    description: fullDescription || shortDescription,
    price,
    discountPrice,
    priceLabel: sanitizeOptionalText(input?.priceLabel, 120),
    showPublicPrice: input?.showPublicPrice !== undefined ? Boolean(input.showPublicPrice) : true,
    availabilityStatus,
    stockQuantity,
    trackStock,
    customEnquiryMessage: sanitizeOptionalText(input?.customEnquiryMessage, 500),
    imageUrl,
    galleryImages,
    specifications,
    status,
    isFeatured: Boolean(input?.isFeatured),
    isBestSeller: Boolean(input?.isBestSeller),
    rating: 4.8,
    seoTitle: sanitizeOptionalText(input?.seoTitle, 160),
    seoMetaDescription: sanitizeOptionalText(input?.seoMetaDescription, 320),
    seoCanonicalUrl: normalizeSeoCanonicalInput(input?.seoCanonicalUrl),
    focusKeyword: sanitizeOptionalText(input?.focusKeyword, 120),
    secondaryKeywords: sanitizeOptionalText(input?.secondaryKeywords, 300),
    ogTitle: sanitizeOptionalText(input?.ogTitle, 160),
    ogDescription: sanitizeOptionalText(input?.ogDescription, 320),
    ogImageUrl: isValidShopImageUrl(input?.ogImageUrl) ? String(input.ogImageUrl).trim() : null,
    noIndex: Boolean(input?.noIndex),
    aeoDirectAnswer: sanitizeOptionalText(input?.aeoDirectAnswer, 1200),
    aeoFaqs: normalizeProductFaqs(input?.aeoFaqs),
    publishedAt: status === 'PUBLISHED' ? now : null,
    createdById: actor?.id || null,
    updatedById: actor?.id || null,
    createdAt: now,
    updatedAt: now,
  };

  // Persist base columns in Supabase Product table
  const dbPayload: Record<string, any> = {
    id: record.id,
    name: record.name,
    description: record.description,
    price: record.price,
    discountPrice: record.discountPrice,
    stockQuantity: record.stockQuantity,
    category: record.category,
    imageUrl: record.imageUrl,
    rating: record.rating,
    isFeatured: record.isFeatured,
    isBestSeller: record.isBestSeller,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };

  if (extendedProductColumnsSupported) {
    Object.assign(dbPayload, {
      slug: record.slug,
      sku: record.sku,
      shortDescription: record.shortDescription,
      fullDescription: record.fullDescription,
      priceLabel: record.priceLabel,
      showPublicPrice: record.showPublicPrice,
      trackStock: record.trackStock,
      availabilityStatus: record.availabilityStatus,
      categoryId: record.categoryId,
      brand: record.brand,
      model: record.model,
      galleryImagesJson: record.galleryImages,
      specificationsJson: record.specifications,
      customEnquiryMessage: record.customEnquiryMessage,
      status: record.status,
      publishedAt: record.publishedAt,
      createdById: record.createdById,
      updatedById: record.updatedById,
    });
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(
      new Error('Product extended database columns are not available. Please run the latest database migration.'),
      { status: 503 }
    );
  }

  if (productSeoColumnsSupported) {
    Object.assign(dbPayload, {
      seoTitle: record.seoTitle,
      seoMetaDescription: record.seoMetaDescription,
      seoCanonicalUrl: record.seoCanonicalUrl,
      focusKeyword: record.focusKeyword,
      secondaryKeywords: record.secondaryKeywords,
      ogTitle: record.ogTitle,
      ogDescription: record.ogDescription,
      ogImageUrl: record.ogImageUrl,
      noIndex: Boolean(record.noIndex),
      aeoDirectAnswer: record.aeoDirectAnswer,
      aeoFaqsJson: record.aeoFaqs || [],
    });
  }

  const { error: insertErr } = await supabaseAdmin.from('Product').insert([dbPayload]);
  if (insertErr) {
    console.error('[SHOP PRODUCT INSERT ERROR]', { code: insertErr.code, message: insertErr.message });
    throw Object.assign(new Error('Failed to persist product to database.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    memorySnapshot.productsMeta[record.id] = record;
    memorySnapshot.deletedProductIds = memorySnapshot.deletedProductIds.filter((d) => d !== record.id);
    saveLocalSnapshot(memorySnapshot);
  }
  await attachProductMediaReferences(record.id, record.galleryImages, record.imageUrl, actor);

  notifyShopSeoChanged();
  await broadcastServerChange('ShopProduct', 'CREATE', record.id, record);
  await broadcastServerChange('Product', 'CREATE', record.id, record);

  return record;
}

export async function updateShopProduct(
  id: string,
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<ShopProductRecord> {
  await detectSchemaCapabilities();
  if (!extendedProductColumnsSupported && !isLocalSnapshotEnabled()) {
    throw Object.assign(
      new Error('Product extended database columns are not available. Please run the latest database migration.'),
      { status: 503 }
    );
  }
  await hydrateSnapshotFromSupabase();

  const existingProducts = await listShopProducts();
  const existing = existingProducts.find((p) => p.id === id);
  if (!existing) {
    throw Object.assign(new Error('Product not found.'), { status: 404 });
  }

  const categories = await listShopCategories({ includeArchived: true });
  const name = input?.name !== undefined ? sanitizeSafeText(input.name, 200) : existing.name;
  if (!name) {
    throw Object.assign(new Error('Product title cannot be empty.'), { status: 400 });
  }

  let slug = existing.slug;
  if (input?.slug !== undefined) {
    const requestedSlug = slugifyShopText(input.slug);
    if (!requestedSlug) {
      throw Object.assign(new Error('Product slug cannot be empty.'), { status: 400 });
    }
    const slugConflict = existingProducts.find((p) => p.id !== id && p.slug.toLowerCase() === requestedSlug);
    if (slugConflict) {
      throw Object.assign(new Error(`Product slug "${requestedSlug}" is already in use.`), { status: 409 });
    }
    slug = requestedSlug;
  }

  let sku = existing.sku;
  if (input?.sku !== undefined) {
    sku = sanitizeOptionalText(input.sku, 80);
    if (sku) {
      const skuConflict = existingProducts.find(
        (p) => p.id !== id && (p.sku || '').toLowerCase() === sku!.toLowerCase()
      );
      if (skuConflict) {
        throw Object.assign(new Error(`SKU "${sku}" is already assigned to another product.`), { status: 409 });
      }
    }
  }

  let categoryId = input?.categoryId !== undefined ? sanitizeOptionalText(input.categoryId, 80) : existing.categoryId;
  let categoryName = input?.category !== undefined ? sanitizeSafeText(input.category, 120) : existing.category;
  if (input?.categoryId !== undefined) {
    if (categoryId) {
      const matchedCat = categories.find((c) => c.id === categoryId);
      if (!matchedCat) {
        throw Object.assign(new Error('Selected product category does not exist.'), { status: 400 });
      }
      categoryName = matchedCat.name;
    } else if (!categoryName) {
      categoryName = 'Uncategorized';
    }
  } else if (input?.category !== undefined && categoryName) {
    const matchedByName = categories.find((c) => c.name.toLowerCase() === categoryName.toLowerCase());
    if (matchedByName) {
      categoryId = matchedByName.id;
      categoryName = matchedByName.name;
    }
  }

  const now = new Date().toISOString();
  const stockQuantity =
    input?.stockQuantity !== undefined
      ? Math.max(0, Math.floor(Number(input.stockQuantity) || 0))
      : existing.stockQuantity;
  const trackStock = input?.trackStock !== undefined ? Boolean(input.trackStock) : existing.trackStock;
  const price =
    input?.price !== undefined
      ? Math.max(0, Number(input.price) || 0)
      : existing.price;
  const discountPrice =
    input?.discountPrice !== undefined
      ? input.discountPrice !== null && input.discountPrice !== '' && Number(input.discountPrice) > 0
        ? Number(input.discountPrice)
        : null
      : existing.discountPrice;

  const status = input?.status !== undefined ? normalizeProductStatus(input.status, existing.status) : existing.status;
  const availabilityStatus =
    input?.availabilityStatus !== undefined
      ? normalizeAvailabilityStatus(input.availabilityStatus, stockQuantity, trackStock)
      : normalizeAvailabilityStatus(existing.availabilityStatus, stockQuantity, trackStock);

  let galleryImages: ShopProductImage[];
  let imageUrl: string | null;

  if (input?.galleryImages !== undefined) {
    galleryImages = normalizeGalleryImages(
      input.galleryImages,
      input?.imageUrl !== undefined ? input.imageUrl : existing.imageUrl,
      name
    );
    const mainImage = galleryImages.find((g) => g.isMain) || galleryImages[0];
    imageUrl =
      mainImage?.url ||
      (input?.imageUrl !== undefined
        ? isValidShopImageUrl(input.imageUrl)
          ? String(input.imageUrl).trim()
          : null
        : existing.imageUrl);
  } else if (input?.imageUrl !== undefined) {
    const rawImg = input.imageUrl ? String(input.imageUrl).trim() : '';
    if (!rawImg) {
      galleryImages = [];
      imageUrl = null;
    } else if (isValidShopImageUrl(rawImg)) {
      const otherExisting = (existing.galleryImages || [])
        .filter((g) => g.url !== rawImg)
        .map((g, idx) => ({ ...g, isMain: false, sortOrder: idx + 1 }));
      const existingMatch = (existing.galleryImages || []).find((g) => g.url === rawImg);
      const primaryItem: ShopProductImage = {
        id: existingMatch?.id || uuidv4(),
        mediaId: existingMatch?.mediaId || null,
        url: rawImg,
        altText: existingMatch?.altText || name,
        sortOrder: 0,
        isMain: true,
      };
      galleryImages = [primaryItem, ...otherExisting];
      imageUrl = rawImg;
    } else {
      galleryImages = existing.galleryImages;
      imageUrl = existing.imageUrl;
    }
  } else {
    galleryImages = existing.galleryImages;
    imageUrl = existing.imageUrl;
  }

  const specifications =
    input?.specifications !== undefined ? normalizeSpecifications(input.specifications) : existing.specifications;

  const shortDescription =
    input?.shortDescription !== undefined ? sanitizeOptionalText(input.shortDescription, 500) : existing.shortDescription;
  const fullDescription =
    input?.fullDescription !== undefined || input?.description !== undefined
      ? sanitizeOptionalText(input?.fullDescription ?? input?.description, 10000)
      : existing.fullDescription;

  const updated: ShopProductRecord = {
    ...existing,
    name,
    slug,
    sku,
    categoryId,
    category: categoryName || 'Uncategorized',
    brand: input?.brand !== undefined ? sanitizeOptionalText(input.brand, 100) : existing.brand,
    model: input?.model !== undefined ? sanitizeOptionalText(input.model, 140) : existing.model,
    shortDescription,
    fullDescription,
    description: fullDescription || shortDescription,
    price,
    discountPrice,
    priceLabel: input?.priceLabel !== undefined ? sanitizeOptionalText(input.priceLabel, 120) : existing.priceLabel,
    showPublicPrice: input?.showPublicPrice !== undefined ? Boolean(input.showPublicPrice) : existing.showPublicPrice,
    availabilityStatus,
    stockQuantity,
    trackStock,
    customEnquiryMessage:
      input?.customEnquiryMessage !== undefined
        ? sanitizeOptionalText(input.customEnquiryMessage, 500)
        : existing.customEnquiryMessage,
    imageUrl,
    galleryImages,
    specifications,
    status,
    isFeatured: input?.isFeatured !== undefined ? Boolean(input.isFeatured) : existing.isFeatured,
    isBestSeller: input?.isBestSeller !== undefined ? Boolean(input.isBestSeller) : existing.isBestSeller,
    seoTitle: input?.seoTitle !== undefined ? sanitizeOptionalText(input.seoTitle, 160) : existing.seoTitle,
    seoMetaDescription:
      input?.seoMetaDescription !== undefined
        ? sanitizeOptionalText(input.seoMetaDescription, 320)
        : existing.seoMetaDescription,
    seoCanonicalUrl:
      input?.seoCanonicalUrl !== undefined
        ? normalizeSeoCanonicalInput(input.seoCanonicalUrl)
        : existing.seoCanonicalUrl,
    focusKeyword:
      input?.focusKeyword !== undefined ? sanitizeOptionalText(input.focusKeyword, 120) : existing.focusKeyword,
    secondaryKeywords:
      input?.secondaryKeywords !== undefined
        ? sanitizeOptionalText(input.secondaryKeywords, 300)
        : existing.secondaryKeywords,
    ogTitle: input?.ogTitle !== undefined ? sanitizeOptionalText(input.ogTitle, 160) : existing.ogTitle,
    ogDescription:
      input?.ogDescription !== undefined ? sanitizeOptionalText(input.ogDescription, 320) : existing.ogDescription,
    ogImageUrl:
      input?.ogImageUrl !== undefined
        ? isValidShopImageUrl(input.ogImageUrl)
          ? String(input.ogImageUrl).trim()
          : null
        : existing.ogImageUrl,
    noIndex: input?.noIndex !== undefined ? Boolean(input.noIndex) : Boolean(existing.noIndex),
    aeoDirectAnswer:
      input?.aeoDirectAnswer !== undefined
        ? sanitizeOptionalText(input.aeoDirectAnswer, 1200)
        : existing.aeoDirectAnswer,
    aeoFaqs: input?.aeoFaqs !== undefined ? normalizeProductFaqs(input.aeoFaqs) : existing.aeoFaqs || [],
    publishedAt: status === 'PUBLISHED' ? existing.publishedAt || now : existing.publishedAt,
    updatedById: actor?.id || existing.updatedById,
    updatedAt: now,
  };

  const dbPayload: Record<string, any> = {
    name: updated.name,
    description: updated.description,
    price: updated.price,
    discountPrice: updated.discountPrice,
    stockQuantity: updated.stockQuantity,
    category: updated.category,
    imageUrl: updated.imageUrl,
    isFeatured: updated.isFeatured,
    isBestSeller: updated.isBestSeller,
    updatedAt: updated.updatedAt,
  };

  if (extendedProductColumnsSupported) {
    Object.assign(dbPayload, {
      slug: updated.slug,
      sku: updated.sku,
      shortDescription: updated.shortDescription,
      fullDescription: updated.fullDescription,
      priceLabel: updated.priceLabel,
      showPublicPrice: updated.showPublicPrice,
      trackStock: updated.trackStock,
      availabilityStatus: updated.availabilityStatus,
      categoryId: updated.categoryId,
      brand: updated.brand,
      model: updated.model,
      galleryImagesJson: updated.galleryImages,
      specificationsJson: updated.specifications,
      customEnquiryMessage: updated.customEnquiryMessage,
      status: updated.status,
      publishedAt: updated.publishedAt,
      updatedById: updated.updatedById,
    });
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(
      new Error('Product extended database columns are not available. Please run the latest database migration.'),
      { status: 503 }
    );
  }

  if (productSeoColumnsSupported) {
    Object.assign(dbPayload, {
      seoTitle: updated.seoTitle,
      seoMetaDescription: updated.seoMetaDescription,
      seoCanonicalUrl: updated.seoCanonicalUrl,
      focusKeyword: updated.focusKeyword,
      secondaryKeywords: updated.secondaryKeywords,
      ogTitle: updated.ogTitle,
      ogDescription: updated.ogDescription,
      ogImageUrl: updated.ogImageUrl,
      noIndex: Boolean(updated.noIndex),
      aeoDirectAnswer: updated.aeoDirectAnswer,
      aeoFaqsJson: updated.aeoFaqs || [],
    });
  }

  const { error: updateErr } = await supabaseAdmin.from('Product').update(dbPayload).eq('id', id);
  if (updateErr) {
    console.error('[SHOP PRODUCT UPDATE ERROR]', { code: updateErr.code, message: updateErr.message });
    throw Object.assign(new Error('Failed to update product in database.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    memorySnapshot.productsMeta[id] = updated;
    saveLocalSnapshot(memorySnapshot);
  }
  await attachProductMediaReferences(updated.id, updated.galleryImages, updated.imageUrl, actor);

  if (existing.slug && updated.slug && existing.slug !== updated.slug) {
    await upsertAutoSlugRedirect({
      sourcePath: `/shop/${existing.slug}`,
      targetPath: `/shop/${updated.slug}`,
      entityType: 'PRODUCT',
      entityId: updated.id,
      actor,
      notes: `Auto 301 redirect after product slug change for "${updated.name}"`,
    });
  }

  if (updated.status === 'ARCHIVED') {
    await deactivateRedirectsForTarget(`/shop/${updated.slug}`, actor);
  }

  notifyShopSeoChanged();
  await broadcastServerChange('ShopProduct', 'UPDATE', id, updated);
  await broadcastServerChange('Product', 'UPDATE', id, updated);
  await broadcastServerChange('HomepageShowcase', 'UPDATE', 'sync', { productId: id });

  return updated;
}

export async function deleteShopProduct(
  id: string,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<void> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const existing = await getShopProductById(id);
  if (!existing) {
    throw Object.assign(new Error('Product not found.'), { status: 404 });
  }

  const { error } = await supabaseAdmin.from('Product').delete().eq('id', id);
  if (error) {
    console.error('[SHOP PRODUCT DELETE ERROR]', { code: error.code, message: error.message });
    throw Object.assign(new Error('Failed to delete product from database.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    delete memorySnapshot.productsMeta[id];
    if (!memorySnapshot.deletedProductIds.includes(id)) {
      memorySnapshot.deletedProductIds.push(id);
    }
    saveLocalSnapshot(memorySnapshot);
  }
  await pruneDeletedProductFromHomepageShowcase(id, actor);
  await deactivateRedirectsForTarget(`/shop/${existing.slug}`, actor);

  notifyShopSeoChanged();
  await broadcastServerChange('ShopProduct', 'DELETE', id);
  await broadcastServerChange('Product', 'DELETE', id);
  await broadcastServerChange('HomepageShowcase', 'UPDATE', 'sync', { deletedProductId: id });
}

// ============================================================================
// CATEGORY MUTATIONS
// ============================================================================

async function generateUniqueCategorySlug(baseInput: string, excludeId?: string): Promise<string> {
  const existing = await listShopCategories({ includeArchived: true });
  const used = new Set(existing.filter((c) => c.id !== excludeId).map((c) => c.slug.toLowerCase()));
  const base = slugifyShopText(baseInput) || `category-${Date.now()}`;
  if (!used.has(base)) return base;
  let counter = 2;
  while (used.has(`${base}-${counter}`)) counter += 1;
  return `${base}-${counter}`;
}

export async function createShopCategory(
  input: any,
  actor?: { id?: string; email?: string; name?: string; role?: string }
): Promise<ShopCategoryRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const name = sanitizeSafeText(input?.name, 120);
  if (!name) {
    throw Object.assign(new Error('Category name is required.'), { status: 400 });
  }

  const existing = await listShopCategories({ includeArchived: true });
  if (existing.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
    throw Object.assign(new Error(`Category "${name}" already exists.`), { status: 409 });
  }

  const requestedSlug = input?.slug ? slugifyShopText(input.slug) : '';
  if (requestedSlug && existing.some((c) => c.slug.toLowerCase() === requestedSlug)) {
    throw Object.assign(new Error(`Category slug "${requestedSlug}" is already in use.`), { status: 409 });
  }

  const slug = requestedSlug || (await generateUniqueCategorySlug(name));
  const now = new Date().toISOString();
  const statusUpper = String(input?.status || 'ACTIVE').trim().toUpperCase() as ShopCategoryStatus;
  const status: ShopCategoryStatus = VALID_CATEGORY_STATUSES.has(statusUpper) ? statusUpper : 'ACTIVE';

  const record: ShopCategoryRecord = {
    id: uuidv4(),
    name,
    slug,
    imageUrl: isValidShopImageUrl(input?.imageUrl) ? String(input.imageUrl).trim() : null,
    shortDescription: sanitizeOptionalText(input?.shortDescription, 500),
    displayOrder: Number.isFinite(Number(input?.displayOrder)) ? Number(input.displayOrder) : existing.length + 1,
    status,
    isArchived: status === 'ARCHIVED' || Boolean(input?.isArchived),
    seoMetaTitle: sanitizeOptionalText(input?.seoMetaTitle, 160),
    seoMetaDescription: sanitizeOptionalText(input?.seoMetaDescription, 320),
    seoCanonicalSlug: input?.seoCanonicalSlug ? slugifyShopText(input.seoCanonicalSlug) : null,
    productCount: 0,
    createdById: actor?.id || null,
    updatedById: actor?.id || null,
    createdAt: now,
    updatedAt: now,
  };

  if (shopCategoryTableSupported) {
    const { productCount: _pc, ...dbCat } = record;
    const { error } = await supabaseAdmin.from('ShopCategory').insert([dbCat]);
    if (error) {
      console.error('[SHOP CATEGORY INSERT ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to create shop category in database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop category database table is not available.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    memorySnapshot.categories[record.id] = record;
    memorySnapshot.deletedCategoryIds = memorySnapshot.deletedCategoryIds.filter((d) => d !== record.id);
    saveLocalSnapshot(memorySnapshot);
  }
  await attachEntityMediaReferences('CATEGORY', record.id, [record.imageUrl]);

  notifyShopSeoChanged();
  await broadcastServerChange('ShopCategory', 'CREATE', record.id, record);
  return record;
}

export async function updateShopCategory(
  id: string,
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<ShopCategoryRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const existingList = await listShopCategories({ includeArchived: true });
  const existing = existingList.find((c) => c.id === id);
  if (!existing) {
    throw Object.assign(new Error('Category not found.'), { status: 404 });
  }

  const name = input?.name !== undefined ? sanitizeSafeText(input.name, 120) : existing.name;
  if (!name) {
    throw Object.assign(new Error('Category name cannot be empty.'), { status: 400 });
  }

  if (existingList.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) {
    throw Object.assign(new Error(`Category "${name}" already exists.`), { status: 409 });
  }

  let slug = existing.slug;
  if (input?.slug !== undefined) {
    const requestedSlug = slugifyShopText(input.slug);
    if (!requestedSlug) {
      throw Object.assign(new Error('Category slug cannot be empty.'), { status: 400 });
    }
    if (existingList.some((c) => c.id !== id && c.slug.toLowerCase() === requestedSlug)) {
      throw Object.assign(new Error(`Category slug "${requestedSlug}" is already in use.`), { status: 409 });
    }
    slug = requestedSlug;
  }

  const nextStatusRaw = input?.status !== undefined ? String(input.status).trim().toUpperCase() : existing.status;
  const status: ShopCategoryStatus = VALID_CATEGORY_STATUSES.has(nextStatusRaw as ShopCategoryStatus)
    ? (nextStatusRaw as ShopCategoryStatus)
    : existing.status;
  const isArchived =
    input?.isArchived !== undefined ? Boolean(input.isArchived) : status === 'ARCHIVED';

  const updated: ShopCategoryRecord = {
    ...existing,
    name,
    slug,
    imageUrl:
      input?.imageUrl !== undefined
        ? isValidShopImageUrl(input.imageUrl)
          ? String(input.imageUrl).trim()
          : null
        : existing.imageUrl,
    shortDescription:
      input?.shortDescription !== undefined
        ? sanitizeOptionalText(input.shortDescription, 500)
        : existing.shortDescription,
    displayOrder:
      input?.displayOrder !== undefined && Number.isFinite(Number(input.displayOrder))
        ? Number(input.displayOrder)
        : existing.displayOrder,
    status: isArchived ? 'ARCHIVED' : status,
    isArchived,
    seoMetaTitle:
      input?.seoMetaTitle !== undefined ? sanitizeOptionalText(input.seoMetaTitle, 160) : existing.seoMetaTitle,
    seoMetaDescription:
      input?.seoMetaDescription !== undefined
        ? sanitizeOptionalText(input.seoMetaDescription, 320)
        : existing.seoMetaDescription,
    seoCanonicalSlug:
      input?.seoCanonicalSlug !== undefined
        ? input.seoCanonicalSlug
          ? slugifyShopText(input.seoCanonicalSlug)
          : null
        : existing.seoCanonicalSlug,
    updatedById: actor?.id || existing.updatedById,
    updatedAt: new Date().toISOString(),
  };

  if (shopCategoryTableSupported) {
    const { productCount: _pc, id: _id, ...dbCat } = updated;
    const { error } = await supabaseAdmin.from('ShopCategory').update(dbCat).eq('id', id);
    if (error) {
      console.error('[SHOP CATEGORY UPDATE ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to update shop category in database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop category database table is not available.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    memorySnapshot.categories[id] = updated;
    saveLocalSnapshot(memorySnapshot);
  }
  await attachEntityMediaReferences('CATEGORY', updated.id, [updated.imageUrl]);

  // If category renamed, keep linked products synchronized
  if (existing.name !== updated.name) {
    const products = await listShopProducts();
    for (const prod of products) {
      if (prod.categoryId === id || prod.category.toLowerCase() === existing.name.toLowerCase()) {
        await updateShopProduct(
          prod.id,
          { categoryId: id, category: updated.name },
          actor
        );
      }
    }
  }

  if (existing.slug && updated.slug && existing.slug !== updated.slug) {
    await upsertAutoSlugRedirect({
      sourcePath: `/shop?category=${existing.slug}`,
      targetPath: `/shop?category=${updated.slug}`,
      entityType: 'CATEGORY',
      entityId: updated.id,
      actor,
      notes: `Auto 301 redirect after category slug change for "${updated.name}"`,
    });
  }

  if (updated.isArchived || updated.status === 'ARCHIVED') {
    await deactivateRedirectsForTarget(`/shop?category=${updated.slug}`, actor);
  }

  notifyShopSeoChanged();
  await broadcastServerChange('ShopCategory', 'UPDATE', id, updated);
  return updated;
}

export async function deleteOrArchiveShopCategory(
  id: string,
  options: { reassignToCategoryId?: string | null; archiveOnly?: boolean },
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<{ action: 'ARCHIVED' | 'DELETED'; reassignedCount: number }> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const existingList = await listShopCategories({ includeArchived: true });
  const existing = existingList.find((c) => c.id === id);
  if (!existing) {
    throw Object.assign(new Error('Category not found.'), { status: 404 });
  }

  const allProducts = await listShopProducts();
  const linkedProducts = allProducts.filter(
    (p) => p.categoryId === id || (!p.categoryId && p.category.toLowerCase() === existing.name.toLowerCase())
  );

  if (options.archiveOnly) {
    await updateShopCategory(id, { status: 'ARCHIVED', isArchived: true }, actor);
    return { action: 'ARCHIVED', reassignedCount: 0 };
  }

  if (linkedProducts.length > 0) {
    if (!options.reassignToCategoryId) {
      throw Object.assign(
        new Error(
          `Cannot delete "${existing.name}" because ${linkedProducts.length} product(s) are assigned to it. Reassign those products to another category or archive the category instead.`
        ),
        {
          status: 409,
          code: 'CATEGORY_HAS_PRODUCTS',
          productCount: linkedProducts.length,
        }
      );
    }

    if (options.reassignToCategoryId === id) {
      throw Object.assign(new Error('Cannot reassign products to the same category being deleted.'), { status: 400 });
    }

    const targetCategory = existingList.find((c) => c.id === options.reassignToCategoryId && !c.isArchived);
    if (!targetCategory) {
      throw Object.assign(new Error('Reassignment target category was not found or is archived.'), { status: 400 });
    }

    for (const prod of linkedProducts) {
      await updateShopProduct(prod.id, { categoryId: targetCategory.id, category: targetCategory.name }, actor);
    }
  }

  if (shopCategoryTableSupported) {
    const { error } = await supabaseAdmin.from('ShopCategory').delete().eq('id', id);
    if (error) {
      console.error('[SHOP CATEGORY DELETE ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to delete shop category from database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop category database table is not available.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    delete memorySnapshot.categories[id];
    if (!memorySnapshot.deletedCategoryIds.includes(id)) {
      memorySnapshot.deletedCategoryIds.push(id);
    }
    saveLocalSnapshot(memorySnapshot);
  }
  await deactivateRedirectsForTarget(`/shop?category=${existing.slug}`, actor);
  notifyShopSeoChanged();
  await broadcastServerChange('ShopCategory', 'DELETE', id);

  return { action: 'DELETED', reassignedCount: linkedProducts.length };
}

// ============================================================================
// MEDIA LIBRARY
// ============================================================================

export async function listShopMedia(filters?: { entityType?: string; search?: string }): Promise<ShopMediaRecord[]> {
  await detectSchemaCapabilities();
  const snapshot = await hydrateSnapshotFromSupabase();
  const useLocalSnapshot = isLocalSnapshotEnabled();
  const mediaMap = new Map<string, ShopMediaRecord>();

  if (shopMediaTableSupported) {
    const { data, error } = await supabaseAdmin
      .from('ShopMedia')
      .select('*')
      .order('createdAt', { ascending: false });
    if (error) {
      if (isSchemaOrDevPermissionUnavailableError(error)) {
        shopMediaTableSupported = false;
      } else {
        console.error('[SHOP MEDIA DB READ ERROR]', { code: error.code, message: error.message });
        throw Object.assign(new Error('Failed to load shop media from database.'), { status: 503 });
      }
    } else if (Array.isArray(data)) {
      for (const r of data) {
        if (!useLocalSnapshot || !snapshot.deletedMediaIds.includes(r.id)) {
          mediaMap.set(r.id, r);
        }
      }
    }
  }

  if (useLocalSnapshot) {
    for (const [id, item] of Object.entries(snapshot.media)) {
      if (!snapshot.deletedMediaIds.includes(id)) {
        mediaMap.set(id, { ...(mediaMap.get(id) || {}), ...item });
      }
    }
  }

  const [products, categories, banners, showcaseRaw] = await Promise.all([
    listShopProducts(),
    listShopCategories({ includeArchived: true }),
    listShopBanners(),
    readRawHomepageShowcaseState(),
  ]);

  let items = Array.from(mediaMap.values()).map((asset) => {
    const usedByTitles: string[] = [];
    for (const p of products) {
      const usedInProduct =
        p.imageUrl === asset.url || p.galleryImages.some((g) => g.url === asset.url || g.mediaId === asset.id);
      if (usedInProduct) usedByTitles.push(p.name);
    }
    for (const c of categories) {
      if (c.imageUrl === asset.url) usedByTitles.push(`Category: ${c.name}`);
    }
    for (const b of banners) {
      if (
        b.desktopImageUrl === asset.url ||
        b.tabletImageUrl === asset.url ||
        b.mobileImageUrl === asset.url
      ) {
        usedByTitles.push(`Banner: ${b.title}`);
      }
    }
    for (const section of showcaseRaw.sections) {
      for (const s of section.items) {
        if (s.imageUrl && s.imageUrl === asset.url) {
          usedByTitles.push(`Homepage Showcase (${section.title}): ${s.title || s.itemType}`);
        }
      }
    }
    for (const slot of showcaseRaw.staticSlots) {
      if (slot.imageUrl === asset.url || slot.mobileImageUrl === asset.url) {
        usedByTitles.push(`Homepage Static Slot: ${slot.name}`);
      }
    }
    return {
      ...asset,
      usageCount: usedByTitles.length,
      usedByTitles,
    };
  });

  if (filters?.entityType && filters.entityType !== 'ALL') {
    const et = String(filters.entityType).toUpperCase();
    items = items.filter((m) => m.entityType === et);
  }

  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    items = items.filter(
      (m) =>
        (m.fileName || '').toLowerCase().includes(q) ||
        (m.altText || '').toLowerCase().includes(q) ||
        (m.caption || '').toLowerCase().includes(q) ||
        m.usedByTitles?.some((t) => t.toLowerCase().includes(q))
    );
  }

  return items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function createShopMediaRecord(
  input: Omit<ShopMediaRecord, 'id' | 'createdAt' | 'updatedAt'>,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<ShopMediaRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const now = new Date().toISOString();
  const record: ShopMediaRecord = {
    id: uuidv4(),
    url: input.url,
    secureUrl: input.secureUrl || input.url,
    publicId: input.publicId || null,
    storageProvider: input.storageProvider || 'LOCAL_STORAGE',
    folder: input.folder || 'mts_lab/products',
    fileName: sanitizeOptionalText(input.fileName, 200),
    mimeType: input.mimeType,
    format: sanitizeOptionalText(input.format, 20),
    bytes: Number(input.bytes) || 0,
    width: input.width ?? null,
    height: input.height ?? null,
    altText: sanitizeOptionalText(input.altText, 240),
    caption: sanitizeOptionalText(input.caption, 300),
    entityType: input.entityType || 'PRODUCT',
    entityId: sanitizeOptionalText(input.entityId, 80),
    uploadedById: actor?.id || null,
    uploadedByName: actor?.name || 'Staff',
    createdAt: now,
    updatedAt: now,
  };

  if (shopMediaTableSupported) {
    const { usageCount: _uc, usedByTitles: _ut, ...dbMedia } = record;
    const { error } = await supabaseAdmin.from('ShopMedia').insert([dbMedia]);
    if (error) {
      console.error('[SHOP MEDIA INSERT ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to persist media record to database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop media database table is not available.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    memorySnapshot.media[record.id] = record;
    memorySnapshot.deletedMediaIds = memorySnapshot.deletedMediaIds.filter((d) => d !== record.id);
    saveLocalSnapshot(memorySnapshot);
  }
  await broadcastServerChange('ShopMedia', 'CREATE', record.id, record);

  return { ...record, usageCount: 0, usedByTitles: [] };
}

export async function updateShopMediaMetadata(
  id: string,
  input: { altText?: string | null; caption?: string | null; entityType?: 'PRODUCT' | 'CATEGORY' | 'BANNER' | 'LIBRARY' },
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<ShopMediaRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const mediaList = await listShopMedia();
  const existing = mediaList.find((m) => m.id === id);
  if (!existing) {
    throw Object.assign(new Error('Media asset not found.'), { status: 404 });
  }

  const updated: ShopMediaRecord = {
    ...existing,
    altText: input.altText !== undefined ? sanitizeOptionalText(input.altText, 240) : existing.altText,
    caption: input.caption !== undefined ? sanitizeOptionalText(input.caption, 300) : existing.caption,
    entityType: input.entityType || existing.entityType,
    updatedAt: new Date().toISOString(),
  };

  if (shopMediaTableSupported) {
    const { error } = await supabaseAdmin
      .from('ShopMedia')
      .update({
        altText: updated.altText,
        caption: updated.caption,
        entityType: updated.entityType,
        updatedAt: updated.updatedAt,
      })
      .eq('id', id);
    if (error) {
      console.error('[SHOP MEDIA UPDATE ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to update media record in database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop media database table is not available.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    const { usageCount: _uc, usedByTitles: _ut, ...cleanRecord } = updated;
    memorySnapshot.media[id] = cleanRecord;
    saveLocalSnapshot(memorySnapshot);
  }
  await broadcastServerChange('ShopMedia', 'UPDATE', id, updated);

  return updated;
}

export async function deleteShopMediaAsset(
  id: string,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<void> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const mediaList = await listShopMedia();
  const existing = mediaList.find((m) => m.id === id);
  if (!existing) {
    throw Object.assign(new Error('Media asset not found.'), { status: 404 });
  }

  // Delete from storage provider safely
  if (existing.storageProvider === 'CLOUDINARY' && existing.publicId && isCloudinaryConfigured()) {
    try {
      await deleteFromCloudinary(existing.publicId, 'image');
    } catch (err) {
      console.warn('[SHOP MEDIA CLOUDINARY DELETE WARN]', err);
    }
  } else if (isLocalSnapshotEnabled() && existing.url && existing.url.startsWith('/uploads/')) {
    const fileName = path.basename(existing.url);
    const localPath = path.join(process.cwd(), 'uploads', fileName);
    if (fs.existsSync(localPath)) {
      try {
        fs.unlinkSync(localPath);
      } catch (_) {}
    }
  }

  if (shopMediaTableSupported) {
    const { error } = await supabaseAdmin.from('ShopMedia').delete().eq('id', id);
    if (error) {
      console.error('[SHOP MEDIA DELETE ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to delete media record from database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop media database table is not available.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    delete memorySnapshot.media[id];
    if (!memorySnapshot.deletedMediaIds.includes(id)) {
      memorySnapshot.deletedMediaIds.push(id);
    }
    saveLocalSnapshot(memorySnapshot);
  }
  await broadcastServerChange('ShopMedia', 'DELETE', id);
}

async function attachEntityMediaReferences(
  entityType: 'BANNER' | 'CATEGORY',
  entityId: string,
  urls: Array<string | null | undefined>
): Promise<void> {
  const referencedUrls = new Set(
    urls.map((u) => (u ? String(u).trim() : '')).filter(Boolean)
  );
  if (referencedUrls.size === 0) return;

  const mediaList = await listShopMedia();
  const now = new Date().toISOString();

  for (const asset of mediaList) {
    if (!referencedUrls.has(asset.url)) continue;
    if (asset.entityType === entityType && !asset.entityId) {
      const updatedAsset: ShopMediaRecord = {
        ...asset,
        entityId,
        updatedAt: now,
      };
      const { usageCount: _uc, usedByTitles: _ut, ...cleanRecord } = updatedAsset;
      if (shopMediaTableSupported) {
        try {
          await supabaseAdmin
            .from('ShopMedia')
            .update({ entityId, updatedAt: now })
            .eq('id', asset.id);
        } catch (_) {}
      }
      if (isLocalSnapshotEnabled()) {
        memorySnapshot.media[asset.id] = cleanRecord;
      }
    }
  }
  if (isLocalSnapshotEnabled()) {
    saveLocalSnapshot(memorySnapshot);
  }
}

async function attachProductMediaReferences(
  productId: string,
  galleryImages: ShopProductImage[],
  mainImageUrl: string | null,
  _actor?: { id?: string; email?: string; name?: string; role?: string }
): Promise<void> {
  const referencedIds = new Set<string>();
  const referencedUrls = new Set<string>();

  for (const img of galleryImages || []) {
    if (img?.mediaId) referencedIds.add(String(img.mediaId));
    if (img?.url) referencedUrls.add(String(img.url).trim());
  }
  if (mainImageUrl) {
    referencedUrls.add(String(mainImageUrl).trim());
  }

  if (referencedIds.size === 0 && referencedUrls.size === 0) return;

  const mediaList = await listShopMedia();
  const now = new Date().toISOString();

  for (const asset of mediaList) {
    const matches = referencedIds.has(asset.id) || referencedUrls.has(asset.url);
    if (!matches) continue;
    if (asset.entityType === 'PRODUCT' && !asset.entityId) {
      const updatedAsset: ShopMediaRecord = {
        ...asset,
        entityId: productId,
        updatedAt: now,
      };
      const { usageCount: _uc, usedByTitles: _ut, ...cleanRecord } = updatedAsset;
      if (shopMediaTableSupported) {
        try {
          await supabaseAdmin
            .from('ShopMedia')
            .update({ entityId: productId, updatedAt: now })
            .eq('id', asset.id);
        } catch (_) {}
      }
      if (isLocalSnapshotEnabled()) {
        memorySnapshot.media[asset.id] = cleanRecord;
      }
    }
  }
  if (isLocalSnapshotEnabled()) {
    saveLocalSnapshot(memorySnapshot);
  }
}

export async function cleanupUnattachedShopMedia(
  mediaIds: string[],
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<{ cleanedIds: string[]; skippedIds: string[] }> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const cleanTargetIds = Array.from(
    new Set(
      (Array.isArray(mediaIds) ? mediaIds : [])
        .map((id) => sanitizeSafeText(id, 80))
        .filter(Boolean)
    )
  ).slice(0, 50);

  if (cleanTargetIds.length === 0) {
    return { cleanedIds: [], skippedIds: [] };
  }

  const mediaList = await listShopMedia();
  const mediaById = new Map(mediaList.map((m) => [m.id, m]));
  const actorRole = String(actor?.role || '').trim().toUpperCase();
  const isAdmin = actorRole === 'SUPER_ADMIN' || actorRole === 'ADMIN' || actorRole === 'SUPERADMIN';

  const cleanedIds: string[] = [];
  const skippedIds: string[] = [];

  for (const id of cleanTargetIds) {
    const existing = mediaById.get(id);
    if (!existing) {
      skippedIds.push(id);
      continue;
    }

    const isUnattachedProductAsset = existing.entityType === 'PRODUCT' && !existing.entityId;
    const isUnusedAnywhere = (existing.usageCount ?? 0) === 0;
    const hasOwnership = isAdmin || (actor?.id && existing.uploadedById === actor.id);

    if (!isUnattachedProductAsset || !isUnusedAnywhere || !hasOwnership) {
      skippedIds.push(id);
      continue;
    }

    await deleteShopMediaAsset(id, actor);
    cleanedIds.push(id);
  }

  return { cleanedIds, skippedIds };
}

// ============================================================================
// PHASE 2: BANNER MANAGEMENT
// ============================================================================

function parseOptionalIsoDate(value: unknown, fieldName: string): string | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = new Date(String(value));
  if (Number.isNaN(parsed.getTime())) {
    throw Object.assign(new Error(`Invalid ${fieldName} date/time format.`), { status: 400 });
  }
  return parsed.toISOString();
}

const VALID_TARGET_DEVICES = new Set<ShopBannerTargetDevice>(['all', 'desktop', 'tablet', 'mobile']);

function normalizeBannerDeviceConfigs(raw: any): ShopBannerDeviceConfigs | null {
  if (!raw || typeof raw !== 'object') return null;
  const result: ShopBannerDeviceConfigs = {};
  for (const key of ['desktop', 'tablet', 'mobile'] as const) {
    if (raw[key] && typeof raw[key] === 'object') {
      const cleaned = normalizeBannerLayoutConfig(raw[key]);
      if (Object.keys(cleaned).length > 0) {
        result[key] = cleaned;
      }
    }
  }
  return Object.keys(result).length > 0 ? result : null;
}

function normalizeBannerSnapshot(raw: any): ShopBannerPublishedSnapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const placementRaw = String(raw?.placement || 'SHOP_HERO').trim().toUpperCase() as ShopBannerPlacement;
  const placement: ShopBannerPlacement = VALID_BANNER_PLACEMENTS.has(placementRaw)
    ? placementRaw
    : 'SHOP_HERO';
  const statusRaw = String(raw?.status || 'ACTIVE').trim().toUpperCase() as ShopBannerStatus;
  const status: ShopBannerStatus = VALID_BANNER_STATUSES.has(statusRaw) ? statusRaw : 'ACTIVE';
  const targetRaw = String(raw?.targetDevice || 'all').trim().toLowerCase() as ShopBannerTargetDevice;
  const targetDevice: ShopBannerTargetDevice = VALID_TARGET_DEVICES.has(targetRaw) ? targetRaw : 'all';

  const cleanStaticCfg = raw?.staticSlotConfig ? normalizeBannerLayoutConfig(raw.staticSlotConfig) : null;
  return {
    title: sanitizeSafeText(raw?.title, 180) || 'Untitled Banner',
    subtitle: sanitizeOptionalText(raw?.subtitle, 240),
    badgeText: sanitizeOptionalText(raw?.badgeText, 60),
    promotionalDescription: sanitizeOptionalText(raw?.promotionalDescription, 1200),
    desktopImageUrl: isValidShopImageUrl(raw?.desktopImageUrl) ? String(raw.desktopImageUrl).trim() : '',
    tabletImageUrl: isValidShopImageUrl(raw?.tabletImageUrl) ? String(raw.tabletImageUrl).trim() : null,
    mobileImageUrl: isValidShopImageUrl(raw?.mobileImageUrl) ? String(raw.mobileImageUrl).trim() : null,
    ctaText: sanitizeOptionalText(raw?.ctaText, 80),
    ctaUrl: sanitizeShopCtaUrl(raw?.ctaUrl),
    secondaryCtaText: sanitizeOptionalText(raw?.secondaryCtaText, 80),
    secondaryCtaUrl: sanitizeShopCtaUrl(raw?.secondaryCtaUrl),
    placement,
    categoryId: sanitizeOptionalText(raw?.categoryId, 80),
    categoryName: sanitizeOptionalText(raw?.categoryName, 120),
    displayOrder: Number.isFinite(Number(raw?.displayOrder)) ? Number(raw.displayOrder) : 1,
    status,
    startsAt: raw?.startsAt ? new Date(raw.startsAt).toISOString() : null,
    endsAt: raw?.endsAt ? new Date(raw.endsAt).toISOString() : null,
    targetDevice,
    staticSlotConfig: cleanStaticCfg && Object.keys(cleanStaticCfg).length > 0 ? cleanStaticCfg : null,
    deviceConfigs: normalizeBannerDeviceConfigs(raw?.deviceConfigs),
  };
}

function normalizeBannerRecord(raw: any): ShopBannerRecord {
  const placementRaw = String(raw?.placement || 'SHOP_HERO').trim().toUpperCase() as ShopBannerPlacement;
  const placement: ShopBannerPlacement = VALID_BANNER_PLACEMENTS.has(placementRaw)
    ? placementRaw
    : 'SHOP_HERO';

  const statusRaw = String(raw?.status || 'ACTIVE').trim().toUpperCase() as ShopBannerStatus;
  const status: ShopBannerStatus = VALID_BANNER_STATUSES.has(statusRaw) ? statusRaw : 'ACTIVE';

  const targetRaw = String(raw?.targetDevice || 'all').trim().toLowerCase() as ShopBannerTargetDevice;
  const targetDevice: ShopBannerTargetDevice = VALID_TARGET_DEVICES.has(targetRaw) ? targetRaw : 'all';

  const publishStateRaw = String(raw?.publishState || 'PUBLISHED').trim().toUpperCase();
  const publishState: ShopBannerPublishState = publishStateRaw === 'DRAFT' ? 'DRAFT' : 'PUBLISHED';

  const sanitizedCtaUrl = sanitizeShopCtaUrl(raw?.ctaUrl);
  const sanitizedSecondaryCtaUrl = sanitizeShopCtaUrl(raw?.secondaryCtaUrl);
  const desktopImageUrl = isValidShopImageUrl(raw?.desktopImageUrl)
    ? String(raw.desktopImageUrl).trim()
    : '';
  const tabletImageUrl = isValidShopImageUrl(raw?.tabletImageUrl)
    ? String(raw.tabletImageUrl).trim()
    : null;
  const mobileImageUrl = isValidShopImageUrl(raw?.mobileImageUrl)
    ? String(raw.mobileImageUrl).trim()
    : null;

  const rawStaticCfg = raw?.staticSlotConfig ?? raw?.staticSlotConfigJson;
  const cleanStaticCfg = rawStaticCfg ? normalizeBannerLayoutConfig(rawStaticCfg) : null;
  const rawPublishedSnapshot = raw?.publishedSnapshot ?? raw?.publishedSnapshotJson;
  const rawDeviceConfigs = raw?.deviceConfigs ?? raw?.deviceConfigsJson;

  return {
    id: String(raw?.id || uuidv4()),
    title: sanitizeSafeText(raw?.title, 180) || 'Untitled Banner',
    subtitle: sanitizeOptionalText(raw?.subtitle, 240),
    badgeText: sanitizeOptionalText(raw?.badgeText, 60),
    promotionalDescription: sanitizeOptionalText(raw?.promotionalDescription, 1200),
    desktopImageUrl,
    tabletImageUrl,
    mobileImageUrl,
    ctaText: sanitizeOptionalText(raw?.ctaText, 80),
    ctaUrl: sanitizedCtaUrl,
    secondaryCtaText: sanitizeOptionalText(raw?.secondaryCtaText, 80),
    secondaryCtaUrl: sanitizedSecondaryCtaUrl,
    placement,
    categoryId: sanitizeOptionalText(raw?.categoryId, 80),
    categoryName: sanitizeOptionalText(raw?.categoryName, 120),
    displayOrder: Number.isFinite(Number(raw?.displayOrder)) ? Number(raw.displayOrder) : 1,
    status,
    publishState,
    hasUnpublishedChanges: Boolean(raw?.hasUnpublishedChanges),
    publishedAt: raw?.publishedAt ? new Date(raw.publishedAt).toISOString() : null,
    publishedSnapshot: normalizeBannerSnapshot(rawPublishedSnapshot),
    targetDevice,
    staticSlotConfig: cleanStaticCfg && Object.keys(cleanStaticCfg).length > 0 ? cleanStaticCfg : null,
    deviceConfigs: normalizeBannerDeviceConfigs(rawDeviceConfigs),
    startsAt: raw?.startsAt ? new Date(raw.startsAt).toISOString() : null,
    endsAt: raw?.endsAt ? new Date(raw.endsAt).toISOString() : null,
    createdById: raw?.createdById || null,
    updatedById: raw?.updatedById || null,
    createdAt: raw?.createdAt || new Date().toISOString(),
    updatedAt: raw?.updatedAt || new Date().toISOString(),
  };
}

function toBaseSupabaseBannerRow(record: ShopBannerRecord) {
  return {
    id: record.id,
    title: record.title,
    subtitle: record.subtitle ?? null,
    promotionalDescription: record.promotionalDescription ?? null,
    desktopImageUrl: record.desktopImageUrl,
    mobileImageUrl: record.mobileImageUrl ?? null,
    ctaText: record.ctaText ?? null,
    ctaUrl: record.ctaUrl ?? null,
    placement: record.placement,
    categoryId: record.categoryId ?? null,
    categoryName: record.categoryName ?? null,
    displayOrder: record.displayOrder,
    status: record.status,
    startsAt: record.startsAt ?? null,
    endsAt: record.endsAt ?? null,
    createdById: record.createdById ?? null,
    updatedById: record.updatedById ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

function toSupabaseBannerRow(record: ShopBannerRecord) {
  const base = toBaseSupabaseBannerRow(record);
  if (!shopBannerExtendedColumnsSupported) {
    return base;
  }
  return {
    ...base,
    badgeText: record.badgeText ?? null,
    tabletImageUrl: record.tabletImageUrl ?? null,
    secondaryCtaText: record.secondaryCtaText ?? null,
    secondaryCtaUrl: record.secondaryCtaUrl ?? null,
    publishState: record.publishState,
    hasUnpublishedChanges: Boolean(record.hasUnpublishedChanges),
    publishedAt: record.publishedAt ?? null,
    publishedSnapshotJson: record.publishedSnapshot ?? null,
    targetDevice: record.targetDevice ?? 'all',
    staticSlotConfigJson: record.staticSlotConfig ?? null,
    deviceConfigsJson: record.deviceConfigs ?? null,
  };
}

export async function listShopBanners(filters?: {
  placement?: string;
  status?: string;
  categoryId?: string;
  activeEligibleOnly?: boolean;
}): Promise<ShopBannerRecord[]> {
  await detectSchemaCapabilities();
  const snapshot = await hydrateSnapshotFromSupabase();
  const useLocalSnapshot = isLocalSnapshotEnabled();
  const bannerMap = new Map<string, any>();

  if (shopBannerTableSupported) {
    const { data, error } = await supabaseAdmin
      .from('ShopBanner')
      .select('*')
      .order('displayOrder', { ascending: true });
    if (error) {
      if (isSchemaOrDevPermissionUnavailableError(error)) {
        shopBannerTableSupported = false;
      } else {
        console.error('[SHOP BANNERS DB READ ERROR]', { code: error.code, message: error.message });
        throw Object.assign(new Error('Failed to load shop banners from database.'), { status: 503 });
      }
    } else if (Array.isArray(data)) {
      for (const row of data) {
        if (!useLocalSnapshot || !snapshot.deletedBannerIds.includes(row.id)) {
          bannerMap.set(row.id, row);
        }
      }
    }
  }

  if (useLocalSnapshot) {
    for (const [id, b] of Object.entries(snapshot.banners)) {
      if (!snapshot.deletedBannerIds.includes(id)) {
        bannerMap.set(id, { ...(bannerMap.get(id) || {}), ...b });
      }
    }
  }

  let banners = Array.from(bannerMap.values()).map(normalizeBannerRecord);

  if (filters?.activeEligibleOnly) {
    const now = new Date();
    banners = banners
      .map((b) => resolvePublishedBannerForPublic(b))
      .filter((b): b is ShopBannerRecord => Boolean(b && isShopBannerCurrentlyEligible(b, now)));
  }

  if (filters?.placement && filters.placement !== 'ALL') {
    const targetPlacement = String(filters.placement).trim().toUpperCase();
    banners = banners.filter((b) => b.placement === targetPlacement);
  }

  if (filters?.categoryId && filters.categoryId !== 'ALL') {
    banners = banners.filter((b) => !b.categoryId || b.categoryId === filters.categoryId);
  }

  if (!filters?.activeEligibleOnly && filters?.status && filters.status !== 'ALL') {
    const targetStatus = String(filters.status).trim().toUpperCase();
    banners = banners.filter((b) => b.status === targetStatus);
  }

  return banners.sort(
    (a, b) => a.displayOrder - b.displayOrder || new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export async function getShopBannerById(id: string): Promise<ShopBannerRecord | null> {
  const banners = await listShopBanners();
  return banners.find((b) => b.id === id) || null;
}

function validateAndSanitizeBannerImages(
  input: any,
  placement: ShopBannerPlacement,
  isDraft: boolean,
  hasBackgroundColor: boolean
): { desktopImageUrl: string; tabletImageUrl: string | null; mobileImageUrl: string | null } {
  const rawDesktop = input?.desktopImageUrl !== undefined && input?.desktopImageUrl !== null
    ? String(input.desktopImageUrl).trim()
    : '';
  if (rawDesktop && !isValidShopImageUrl(rawDesktop)) {
    throw Object.assign(new Error('Desktop banner image URL is invalid.'), { status: 400 });
  }
  if (!rawDesktop && !isStaticSlotPlacement(placement) && !isDraft && !hasBackgroundColor) {
    throw Object.assign(new Error('A valid desktop banner image URL or background color is required.'), { status: 400 });
  }

  const rawTablet = input?.tabletImageUrl !== undefined && input?.tabletImageUrl !== null
    ? String(input.tabletImageUrl).trim()
    : '';
  if (rawTablet && !isValidShopImageUrl(rawTablet)) {
    throw Object.assign(new Error('Tablet banner image URL is invalid.'), { status: 400 });
  }

  const rawMobile = input?.mobileImageUrl !== undefined && input?.mobileImageUrl !== null
    ? String(input.mobileImageUrl).trim()
    : '';
  if (rawMobile && !isValidShopImageUrl(rawMobile)) {
    throw Object.assign(new Error('Mobile banner image URL is invalid.'), { status: 400 });
  }

  return {
    desktopImageUrl: rawDesktop,
    tabletImageUrl: rawTablet || null,
    mobileImageUrl: rawMobile || null,
  };
}

export async function createShopBanner(
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<ShopBannerRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const title = sanitizeSafeText(input?.title, 180);
  if (!title) {
    throw Object.assign(new Error('Banner title is required.'), { status: 400 });
  }

  const placementRaw = String(input?.placement || 'SHOP_HERO').trim().toUpperCase() as ShopBannerPlacement;
  if (!VALID_BANNER_PLACEMENTS.has(placementRaw)) {
    throw Object.assign(new Error('Invalid banner placement.'), { status: 400 });
  }

  const saveAsDraft =
    input?.saveMode === 'draft' ||
    String(input?.publishState || '').trim().toUpperCase() === 'DRAFT';

  const cleanStaticCfg = input?.staticSlotConfig ? normalizeBannerLayoutConfig(input.staticSlotConfig) : null;
  const staticSlotConfig = cleanStaticCfg && Object.keys(cleanStaticCfg).length > 0 ? cleanStaticCfg : null;
  const deviceConfigs = normalizeBannerDeviceConfigs(input?.deviceConfigs);
  const targetRaw = String(input?.targetDevice || 'all').trim().toLowerCase() as ShopBannerTargetDevice;
  const targetDevice: ShopBannerTargetDevice = VALID_TARGET_DEVICES.has(targetRaw) ? targetRaw : 'all';

  const images = validateAndSanitizeBannerImages(
    input,
    placementRaw,
    saveAsDraft,
    Boolean(staticSlotConfig?.backgroundColor)
  );

  const rawCtaUrl = input?.ctaUrl !== undefined && input?.ctaUrl !== null ? String(input.ctaUrl).trim() : '';
  const ctaUrl = rawCtaUrl ? sanitizeShopCtaUrl(rawCtaUrl) : null;
  if (rawCtaUrl && !ctaUrl) {
    throw Object.assign(new Error('CTA destination URL must be a safe relative path or http/https URL.'), { status: 400 });
  }

  const rawSecondaryCtaUrl =
    input?.secondaryCtaUrl !== undefined && input?.secondaryCtaUrl !== null
      ? String(input.secondaryCtaUrl).trim()
      : '';
  const secondaryCtaUrl = rawSecondaryCtaUrl ? sanitizeShopCtaUrl(rawSecondaryCtaUrl) : null;
  if (rawSecondaryCtaUrl && !secondaryCtaUrl) {
    throw Object.assign(new Error('Secondary CTA destination URL must be a safe relative path or http/https URL.'), { status: 400 });
  }

  const startsAt = parseOptionalIsoDate(input?.startsAt, 'start');
  const endsAt = parseOptionalIsoDate(input?.endsAt, 'end');
  if (startsAt && endsAt && new Date(endsAt).getTime() < new Date(startsAt).getTime()) {
    throw Object.assign(new Error('Banner schedule end time must be after the start time.'), { status: 400 });
  }

  let categoryId = sanitizeOptionalText(input?.categoryId, 80);
  let categoryName = sanitizeOptionalText(input?.categoryName, 120);
  if (categoryId) {
    const categories = await listShopCategories({ includeArchived: true });
    const matched = categories.find((c) => c.id === categoryId);
    if (!matched) {
      throw Object.assign(new Error('Linked category does not exist.'), { status: 400 });
    }
    categoryName = matched.name;
  }

  const existing = await listShopBanners();
  const statusRaw = String(input?.status || 'ACTIVE').trim().toUpperCase() as ShopBannerStatus;
  const status: ShopBannerStatus = VALID_BANNER_STATUSES.has(statusRaw) ? statusRaw : 'ACTIVE';
  const now = new Date().toISOString();

  const record: ShopBannerRecord = {
    id: uuidv4(),
    title,
    subtitle: sanitizeOptionalText(input?.subtitle, 240),
    badgeText: sanitizeOptionalText(input?.badgeText, 60),
    promotionalDescription: sanitizeOptionalText(input?.promotionalDescription, 1200),
    desktopImageUrl: images.desktopImageUrl,
    tabletImageUrl: images.tabletImageUrl,
    mobileImageUrl: images.mobileImageUrl,
    ctaText: sanitizeOptionalText(input?.ctaText, 80),
    ctaUrl,
    secondaryCtaText: sanitizeOptionalText(input?.secondaryCtaText, 80),
    secondaryCtaUrl,
    placement: placementRaw,
    categoryId,
    categoryName,
    displayOrder: Number.isFinite(Number(input?.displayOrder)) ? Number(input.displayOrder) : existing.length + 1,
    status,
    publishState: saveAsDraft ? 'DRAFT' : 'PUBLISHED',
    hasUnpublishedChanges: saveAsDraft,
    publishedAt: saveAsDraft ? null : now,
    publishedSnapshot: null,
    targetDevice,
    staticSlotConfig,
    deviceConfigs,
    startsAt,
    endsAt,
    createdById: actor?.id || null,
    updatedById: actor?.id || null,
    createdAt: now,
    updatedAt: now,
  };

  if (!saveAsDraft) {
    record.publishedSnapshot = extractBannerPublishedSnapshot(record);
  }

  if (shopBannerTableSupported) {
    const { error } = await supabaseAdmin.from('ShopBanner').insert([toSupabaseBannerRow(record)]);
    if (error) {
      console.error('[SHOP BANNER INSERT ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to create shop banner in database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop banner database table is not available.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    memorySnapshot.banners[record.id] = record;
    memorySnapshot.deletedBannerIds = memorySnapshot.deletedBannerIds.filter((d) => d !== record.id);
    saveLocalSnapshot(memorySnapshot);
  }
  await attachEntityMediaReferences('BANNER', record.id, [
    record.desktopImageUrl,
    record.tabletImageUrl,
    record.mobileImageUrl,
  ]);
  if (!saveAsDraft) {
    notifyShopSeoChanged();
  }
  await broadcastServerChange('ShopBanner', 'CREATE', record.id, record);

  return record;
}

export async function updateShopBanner(
  id: string,
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<ShopBannerRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const existing = await getShopBannerById(id);
  if (!existing) {
    throw Object.assign(new Error('Banner not found.'), { status: 404 });
  }

  const title = input?.title !== undefined ? sanitizeSafeText(input.title, 180) : existing.title;
  if (!title) {
    throw Object.assign(new Error('Banner title cannot be empty.'), { status: 400 });
  }

  let placement = existing.placement;
  if (input?.placement !== undefined) {
    const placementRaw = String(input.placement).trim().toUpperCase() as ShopBannerPlacement;
    if (!VALID_BANNER_PLACEMENTS.has(placementRaw)) {
      throw Object.assign(new Error('Invalid banner placement.'), { status: 400 });
    }
    placement = placementRaw;
  }

  const saveMode = input?.saveMode === 'draft' ? 'draft' : 'publish';
  const isDraftSave = saveMode === 'draft';

  const cleanStaticCfg =
    input?.staticSlotConfig !== undefined
      ? input.staticSlotConfig
        ? normalizeBannerLayoutConfig(input.staticSlotConfig)
        : null
      : existing.staticSlotConfig ?? null;
  const staticSlotConfig = cleanStaticCfg && Object.keys(cleanStaticCfg).length > 0 ? cleanStaticCfg : null;

  const deviceConfigs =
    input?.deviceConfigs !== undefined
      ? normalizeBannerDeviceConfigs(input.deviceConfigs)
      : existing.deviceConfigs ?? null;

  let targetDevice = existing.targetDevice ?? 'all';
  if (input?.targetDevice !== undefined) {
    const targetRaw = String(input.targetDevice || 'all').trim().toLowerCase() as ShopBannerTargetDevice;
    targetDevice = VALID_TARGET_DEVICES.has(targetRaw) ? targetRaw : 'all';
  }

  const mergedImageInput = {
    desktopImageUrl: input?.desktopImageUrl !== undefined ? input.desktopImageUrl : existing.desktopImageUrl,
    tabletImageUrl: input?.tabletImageUrl !== undefined ? input.tabletImageUrl : existing.tabletImageUrl,
    mobileImageUrl: input?.mobileImageUrl !== undefined ? input.mobileImageUrl : existing.mobileImageUrl,
  };
  const images = validateAndSanitizeBannerImages(
    mergedImageInput,
    placement,
    isDraftSave || existing.publishState === 'DRAFT',
    Boolean(staticSlotConfig?.backgroundColor)
  );

  let ctaUrl = existing.ctaUrl;
  if (input?.ctaUrl !== undefined) {
    const rawCtaUrl = input.ctaUrl !== null ? String(input.ctaUrl).trim() : '';
    if (!rawCtaUrl) {
      ctaUrl = null;
    } else {
      const cleaned = sanitizeShopCtaUrl(rawCtaUrl);
      if (!cleaned) {
        throw Object.assign(new Error('CTA destination URL must be a safe relative path or http/https URL.'), {
          status: 400,
        });
      }
      ctaUrl = cleaned;
    }
  }

  let secondaryCtaUrl = existing.secondaryCtaUrl ?? null;
  if (input?.secondaryCtaUrl !== undefined) {
    const rawSecondaryUrl = input.secondaryCtaUrl !== null ? String(input.secondaryCtaUrl).trim() : '';
    if (!rawSecondaryUrl) {
      secondaryCtaUrl = null;
    } else {
      const cleaned = sanitizeShopCtaUrl(rawSecondaryUrl);
      if (!cleaned) {
        throw Object.assign(new Error('Secondary CTA destination URL must be a safe relative path or http/https URL.'), {
          status: 400,
        });
      }
      secondaryCtaUrl = cleaned;
    }
  }

  let status = existing.status;
  if (input?.status !== undefined) {
    const statusRaw = String(input.status).trim().toUpperCase() as ShopBannerStatus;
    if (!VALID_BANNER_STATUSES.has(statusRaw)) {
      throw Object.assign(new Error('Invalid banner status.'), { status: 400 });
    }
    status = statusRaw;
  }

  const startsAt = input?.startsAt !== undefined ? parseOptionalIsoDate(input.startsAt, 'start') : existing.startsAt;
  const endsAt = input?.endsAt !== undefined ? parseOptionalIsoDate(input.endsAt, 'end') : existing.endsAt;
  if (startsAt && endsAt && new Date(endsAt).getTime() < new Date(startsAt).getTime()) {
    throw Object.assign(new Error('Banner schedule end time must be after the start time.'), { status: 400 });
  }

  let categoryId = input?.categoryId !== undefined ? sanitizeOptionalText(input.categoryId, 80) : existing.categoryId;
  let categoryName =
    input?.categoryName !== undefined ? sanitizeOptionalText(input.categoryName, 120) : existing.categoryName;
  if (input?.categoryId !== undefined) {
    if (categoryId) {
      const categories = await listShopCategories({ includeArchived: true });
      const matched = categories.find((c) => c.id === categoryId);
      if (!matched) {
        throw Object.assign(new Error('Linked category does not exist.'), { status: 400 });
      }
      categoryName = matched.name;
    } else {
      categoryName = null;
    }
  }

  const now = new Date().toISOString();
  const preservedPublishedSnapshot =
    isDraftSave
      ? existing.publishedSnapshot ||
        (existing.publishState !== 'DRAFT' ? extractBannerPublishedSnapshot(existing) : null)
      : null;

  const updated: ShopBannerRecord = {
    ...existing,
    title,
    subtitle: input?.subtitle !== undefined ? sanitizeOptionalText(input.subtitle, 240) : existing.subtitle,
    badgeText: input?.badgeText !== undefined ? sanitizeOptionalText(input.badgeText, 60) : existing.badgeText ?? null,
    promotionalDescription:
      input?.promotionalDescription !== undefined
        ? sanitizeOptionalText(input.promotionalDescription, 1200)
        : existing.promotionalDescription,
    desktopImageUrl: images.desktopImageUrl,
    tabletImageUrl: images.tabletImageUrl,
    mobileImageUrl: images.mobileImageUrl,
    ctaText: input?.ctaText !== undefined ? sanitizeOptionalText(input.ctaText, 80) : existing.ctaText,
    ctaUrl,
    secondaryCtaText:
      input?.secondaryCtaText !== undefined
        ? sanitizeOptionalText(input.secondaryCtaText, 80)
        : existing.secondaryCtaText ?? null,
    secondaryCtaUrl,
    placement,
    categoryId,
    categoryName,
    displayOrder:
      input?.displayOrder !== undefined && Number.isFinite(Number(input.displayOrder))
        ? Number(input.displayOrder)
        : existing.displayOrder,
    status,
    publishState: isDraftSave
      ? existing.publishedSnapshot || existing.publishState !== 'DRAFT'
        ? 'PUBLISHED'
        : 'DRAFT'
      : 'PUBLISHED',
    hasUnpublishedChanges: isDraftSave ? true : false,
    publishedAt: isDraftSave ? existing.publishedAt ?? null : now,
    publishedSnapshot: null,
    targetDevice,
    staticSlotConfig,
    deviceConfigs,
    startsAt: startsAt || null,
    endsAt: endsAt || null,
    updatedById: actor?.id || existing.updatedById,
    updatedAt: now,
  };

  updated.publishedSnapshot = isDraftSave
    ? preservedPublishedSnapshot
    : extractBannerPublishedSnapshot(updated);

  if (shopBannerTableSupported) {
    const { id: _id, ...dbBanner } = toSupabaseBannerRow(updated);
    const { error } = await supabaseAdmin.from('ShopBanner').update(dbBanner).eq('id', id);
    if (error) {
      console.error('[SHOP BANNER UPDATE ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to update shop banner in database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop banner database table is not available.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    memorySnapshot.banners[id] = updated;
    saveLocalSnapshot(memorySnapshot);
  }
  await attachEntityMediaReferences('BANNER', updated.id, [
    updated.desktopImageUrl,
    updated.tabletImageUrl,
    updated.mobileImageUrl,
  ]);
  if (!isDraftSave) {
    notifyShopSeoChanged();
  }
  await broadcastServerChange('ShopBanner', 'UPDATE', id, updated);

  return updated;
}

export async function publishShopBanner(
  id: string,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<ShopBannerRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const existing = await getShopBannerById(id);
  if (!existing) {
    throw Object.assign(new Error('Banner not found.'), { status: 404 });
  }

  const now = new Date().toISOString();
  const published: ShopBannerRecord = {
    ...existing,
    publishState: 'PUBLISHED',
    hasUnpublishedChanges: false,
    publishedAt: now,
    publishedSnapshot: null,
    updatedById: actor?.id || existing.updatedById,
    updatedAt: now,
  };
  published.publishedSnapshot = extractBannerPublishedSnapshot(published);

  if (shopBannerTableSupported) {
    const { id: _id, ...dbBanner } = toSupabaseBannerRow(published);
    const { error } = await supabaseAdmin.from('ShopBanner').update(dbBanner).eq('id', id);
    if (error) {
      console.error('[SHOP BANNER PUBLISH ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to publish shop banner in database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop banner database table is not available.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    memorySnapshot.banners[id] = published;
    saveLocalSnapshot(memorySnapshot);
  }
  notifyShopSeoChanged();
  await broadcastServerChange('ShopBanner', 'UPDATE', id, published);

  return published;
}

export async function publishAllPendingShopBanners(
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<{ publishedCount: number; banners: ShopBannerRecord[] }> {
  const all = await listShopBanners();
  const pending = all.filter((b) => b.hasUnpublishedChanges || b.publishState === 'DRAFT');
  for (const item of pending) {
    await publishShopBanner(item.id, actor);
  }
  const latest = await listShopBanners();
  return { publishedCount: pending.length, banners: latest };
}

export async function reorderShopBanners(
  orderedIds: string[],
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<ShopBannerRecord[]> {
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    throw Object.assign(new Error('orderedIds array is required.'), { status: 400 });
  }

  const banners = await listShopBanners();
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

  const now = new Date().toISOString();
  for (let idx = 0; idx < finalOrder.length; idx++) {
    const id = finalOrder[idx];
    const current = byId.get(id);
    const nextOrder = idx + 1;
    if (current && current.displayOrder !== nextOrder) {
      const updated: ShopBannerRecord = {
        ...current,
        displayOrder: nextOrder,
        publishedSnapshot: current.publishedSnapshot
          ? { ...current.publishedSnapshot, displayOrder: nextOrder }
          : current.publishedSnapshot ?? null,
        updatedById: actor?.id || current.updatedById,
        updatedAt: now,
      };
      if (shopBannerTableSupported) {
        const reorderPatch: Record<string, any> = {
          displayOrder: nextOrder,
          updatedAt: now,
        };
        if (shopBannerExtendedColumnsSupported && updated.publishedSnapshot !== undefined) {
          reorderPatch.publishedSnapshotJson = updated.publishedSnapshot;
        }
        const { error } = await supabaseAdmin
          .from('ShopBanner')
          .update(reorderPatch)
          .eq('id', id);
        if (error) {
          console.error('[SHOP BANNER REORDER ERROR]', { code: error.code, message: error.message });
          throw Object.assign(new Error('Failed to reorder shop banners in database.'), { status: 503 });
        }
      } else if (!isLocalSnapshotEnabled()) {
        throw Object.assign(new Error('Shop banner database table is not available.'), { status: 503 });
      }
      if (isLocalSnapshotEnabled()) {
        memorySnapshot.banners[id] = updated;
      }
    }
  }

  if (isLocalSnapshotEnabled()) {
    saveLocalSnapshot(memorySnapshot);
  }
  notifyShopSeoChanged();
  await broadcastServerChange('ShopBanner', 'UPDATE', 'reorder', { orderedIds: finalOrder });

  return listShopBanners();
}

export async function deleteShopBanner(
  id: string,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<void> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const existing = await getShopBannerById(id);
  if (!existing) {
    throw Object.assign(new Error('Banner not found.'), { status: 404 });
  }

  if (shopBannerTableSupported) {
    const { error } = await supabaseAdmin.from('ShopBanner').delete().eq('id', id);
    if (error) {
      console.error('[SHOP BANNER DELETE ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to delete shop banner from database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop banner database table is not available.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    delete memorySnapshot.banners[id];
    if (!memorySnapshot.deletedBannerIds.includes(id)) {
      memorySnapshot.deletedBannerIds.push(id);
    }
    saveLocalSnapshot(memorySnapshot);
  }
  notifyShopSeoChanged();
  await broadcastServerChange('ShopBanner', 'DELETE', id);
}

// ============================================================================
// PHASE 2: PUBLIC CATALOG, PRODUCT PROFILE & STAFF PREVIEW
// ============================================================================

export async function queryPublicShopCatalog(params?: {
  search?: string;
  category?: string;
  categoryId?: string;
  brand?: string;
  model?: string;
  availability?: string;
  minPrice?: number;
  maxPrice?: number;
  sort?: string;
  featuredOnly?: boolean;
  page?: number;
  limit?: number;
}): Promise<ShopPublicCatalogResponse> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const [allPublished, rawCategories, allBanners, shopConfig] = await Promise.all([
    listShopProducts({ publicOnly: true }),
    listShopCategories({ activeOnly: true, skipProductCounts: true }),
    listShopBanners(),
    getShopSettings(),
  ]);

  const now = new Date();
  const publishedBanners = allBanners
    .map((b) => resolvePublishedBannerForPublic(b))
    .filter((b): b is ShopBannerRecord => Boolean(b));
  const activeBanners = publishedBanners.filter((b) => isShopBannerCurrentlyEligible(b, now));

  const visiblePublished = shopConfig.store.showOutOfStockInCatalog
    ? allPublished
    : allPublished.filter((p) => p.availabilityStatus !== 'OUT_OF_STOCK');

  const getComparablePublicPrice = (p: ShopProductRecord): number | null => {
    if (!p.showPublicPrice) return null;
    const base = Number(p.price ?? 0);
    const disc = p.discountPrice !== null && p.discountPrice !== undefined ? Number(p.discountPrice) : null;
    const effective = disc !== null && Number.isFinite(disc) && disc > 0 && disc < base ? disc : base;
    return Number.isFinite(effective) && effective > 0 ? effective : null;
  };

  const countByCatId = new Map<string, number>();
  const countByCatName = new Map<string, number>();
  const brandSet = new Set<string>();
  const modelSet = new Set<string>();
  let minObservedPrice: number | null = null;
  let maxObservedPrice: number | null = null;

  for (const p of visiblePublished) {
    if (p.categoryId) {
      countByCatId.set(p.categoryId, (countByCatId.get(p.categoryId) || 0) + 1);
    } else if (p.category) {
      const k = p.category.trim().toLowerCase();
      countByCatName.set(k, (countByCatName.get(k) || 0) + 1);
    }
    if (p.brand && p.brand.trim()) {
      brandSet.add(p.brand.trim());
    }
    if (p.model && p.model.trim()) {
      modelSet.add(p.model.trim());
    }
    const pubPrice = getComparablePublicPrice(p);
    if (pubPrice !== null) {
      minObservedPrice = minObservedPrice === null ? pubPrice : Math.min(minObservedPrice, pubPrice);
      maxObservedPrice = maxObservedPrice === null ? pubPrice : Math.max(maxObservedPrice, pubPrice);
    }
  }

  const hasPublicPricedProducts = minObservedPrice !== null && maxObservedPrice !== null;
  const priceRange = hasPublicPricedProducts
    ? { min: minObservedPrice!, max: maxObservedPrice! }
    : null;

  const categories = rawCategories.map((cat) => ({
    ...cat,
    productCount: (countByCatId.get(cat.id) || 0) + (countByCatName.get(cat.name.trim().toLowerCase()) || 0),
  }));

  const featuredProducts = visiblePublished
    .filter((p) => p.isFeatured)
    .slice(0, 8);

  const latestProducts = [...visiblePublished]
    .sort(
      (a, b) =>
        new Date(b.publishedAt || b.createdAt).getTime() -
        new Date(a.publishedAt || a.createdAt).getTime()
    )
    .slice(0, 8);

  let filtered = [...visiblePublished];

  if (params?.categoryId && params.categoryId !== 'ALL') {
    filtered = filtered.filter((p) => p.categoryId === params.categoryId);
  } else if (params?.category && params.category !== 'ALL') {
    const targetCat = params.category.trim().toLowerCase();
    const matchedCat = categories.find(
      (c) => c.slug.toLowerCase() === targetCat || c.name.toLowerCase() === targetCat
    );
    if (matchedCat) {
      filtered = filtered.filter(
        (p) => p.categoryId === matchedCat.id || p.category.toLowerCase() === matchedCat.name.toLowerCase()
      );
    } else {
      filtered = filtered.filter((p) => p.category.toLowerCase() === targetCat);
    }
  }

  if (params?.brand && params.brand !== 'ALL') {
    const brandLower = params.brand.trim().toLowerCase();
    filtered = filtered.filter((p) => (p.brand || '').toLowerCase() === brandLower);
  }

  if (params?.model && params.model !== 'ALL') {
    const modelLower = params.model.trim().toLowerCase();
    filtered = filtered.filter((p) => (p.model || '').trim().toLowerCase() === modelLower);
  }

  if (params?.availability && params.availability !== 'ALL') {
    const availUpper = params.availability.trim().toUpperCase();
    filtered = filtered.filter((p) => p.availabilityStatus === availUpper);
  }

  if (params?.featuredOnly) {
    filtered = filtered.filter((p) => p.isFeatured);
  }

  const minPriceFilter =
    params?.minPrice !== undefined && Number.isFinite(Number(params.minPrice)) && Number(params.minPrice) > 0
      ? Number(params.minPrice)
      : null;
  const maxPriceFilter =
    params?.maxPrice !== undefined && Number.isFinite(Number(params.maxPrice)) && Number(params.maxPrice) > 0
      ? Number(params.maxPrice)
      : null;

  if (minPriceFilter !== null || maxPriceFilter !== null) {
    filtered = filtered.filter((p) => {
      const priceVal = getComparablePublicPrice(p);
      if (priceVal === null) return false;
      if (minPriceFilter !== null && priceVal < minPriceFilter) return false;
      if (maxPriceFilter !== null && priceVal > maxPriceFilter) return false;
      return true;
    });
  }

  const trimmedSearch = String(params?.search || '').trim();
  if (trimmedSearch) {
    filtered = filtered.filter((p) => matchesShopProductSearch(p, trimmedSearch));
  }

  const sortMode = String(params?.sort || 'featured').toLowerCase();
  if (sortMode === 'latest') {
    filtered.sort(
      (a, b) =>
        new Date(b.publishedAt || b.createdAt).getTime() -
        new Date(a.publishedAt || a.createdAt).getTime()
    );
  } else if (sortMode === 'name_asc') {
    filtered.sort((a, b) => a.name.localeCompare(b.name));
  } else if (sortMode === 'name_desc') {
    filtered.sort((a, b) => b.name.localeCompare(a.name));
  } else if (sortMode === 'price_asc' || sortMode === 'price_desc') {
    filtered.sort((a, b) => {
      const pa = getComparablePublicPrice(a);
      const pb = getComparablePublicPrice(b);
      if (pa === null && pb === null) return a.name.localeCompare(b.name);
      if (pa === null) return 1;
      if (pb === null) return -1;
      if (pa !== pb) return sortMode === 'price_asc' ? pa - pb : pb - pa;
      return a.name.localeCompare(b.name);
    });
  } else {
    filtered.sort((a, b) => {
      if (trimmedSearch) {
        const diff =
          scoreShopProductSearchRelevance(b, trimmedSearch) -
          scoreShopProductSearchRelevance(a, trimmedSearch);
        if (diff !== 0) return diff;
      }
      if (a.isFeatured !== b.isFeatured) return a.isFeatured ? -1 : 1;
      if (a.isBestSeller !== b.isBestSeller) return a.isBestSeller ? -1 : 1;
      return (
        new Date(b.publishedAt || b.updatedAt).getTime() -
        new Date(a.publishedAt || a.updatedAt).getTime()
      );
    });
  }

  const defaultLimit = Math.min(48, Math.max(4, Math.floor(Number(shopConfig.store.defaultProductsPerPage) || 12)));
  const page = Math.max(1, Math.floor(Number(params?.page) || 1));
  const limit = Math.min(48, Math.max(1, Math.floor(Number(params?.limit) || defaultLimit)));
  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / limit));
  const safePage = Math.min(page, totalPages);
  const offset = (safePage - 1) * limit;

  const orderedStaticBanners = activeBanners
    .filter((b) => isStaticSlotPlacement(b.placement))
    .sort((a, b) => {
      const orderDiff = (Number(a.displayOrder) || 99) - (Number(b.displayOrder) || 99);
      if (orderDiff !== 0) return orderDiff;
      const slotA = a.staticSlotConfig?.slotPosition ?? (a.placement === 'SHOP_STATIC_1' ? 1 : a.placement === 'SHOP_STATIC_2' ? 2 : 3);
      const slotB = b.staticSlotConfig?.slotPosition ?? (b.placement === 'SHOP_STATIC_1' ? 1 : b.placement === 'SHOP_STATIC_2' ? 2 : 3);
      if (slotA !== slotB) return slotA - slotB;
      return a.placement.localeCompare(b.placement);
    });

  return {
    products: filtered.slice(offset, offset + limit),
    featuredProducts,
    latestProducts,
    categories,
    banners: {
      hero: activeBanners.filter((b) => b.placement === 'SHOP_HERO'),
      promo: activeBanners.filter((b) => b.placement === 'SHOP_PROMO'),
      categoryPromo: activeBanners.filter((b) => b.placement === 'CATEGORY_PROMO'),
      staticBanners: {
        slot1: orderedStaticBanners.find((b) => b.placement === 'SHOP_STATIC_1') || null,
        slot2: orderedStaticBanners.find((b) => b.placement === 'SHOP_STATIC_2') || null,
        slot3: orderedStaticBanners.find((b) => b.placement === 'SHOP_STATIC_3') || null,
        items: orderedStaticBanners,
        configuredSlots: {
          slot1: allBanners.some((b) => b.placement === 'SHOP_STATIC_1'),
          slot2: allBanners.some((b) => b.placement === 'SHOP_STATIC_2'),
          slot3: allBanners.some((b) => b.placement === 'SHOP_STATIC_3'),
        },
        version: now.toISOString(),
      },
    },
    availableBrands: Array.from(brandSet).sort((a, b) => a.localeCompare(b)),
    availableModels: Array.from(modelSet).sort((a, b) => a.localeCompare(b)),
    totalPublishedCount: visiblePublished.length,
    hasPublicPricedProducts,
    priceRange,
    pagination: {
      page: safePage,
      limit,
      total,
      totalPages,
    },
  };
}

export async function getPublicShopProductDetail(
  idOrSlug: string
): Promise<{
  product: ShopProductRecord | null;
  relatedProducts: ShopProductRecord[];
  redirectTo?: string;
  redirectStatusCode?: 301 | 302;
} | null> {
  const allPublished = await listShopProducts({ publicOnly: true });
  const targetLower = String(idOrSlug || '').trim().toLowerCase();
  const product = allPublished.find(
    (p) => p.id.toLowerCase() === targetLower || p.slug.toLowerCase() === targetLower
  );

  if (!product) {
    const matchedRedirect = await resolveShopRedirect(`/shop/${targetLower}`, { recordHit: false });
    if (matchedRedirect && matchedRedirect.targetPath) {
      return {
        product: null,
        relatedProducts: [],
        redirectTo: matchedRedirect.targetPath,
        redirectStatusCode: matchedRedirect.statusCode,
      };
    }
    return null;
  }

  const others = allPublished.filter((p) => p.id !== product.id);
  const scored = others
    .map((candidate) => {
      let score = 0;
      if (product.categoryId && candidate.categoryId === product.categoryId) score += 4;
      else if (product.category && candidate.category.toLowerCase() === product.category.toLowerCase()) score += 3;
      if (product.brand && candidate.brand && product.brand.toLowerCase() === candidate.brand.toLowerCase()) score += 2;
      if (candidate.isFeatured) score += 1;
      return { candidate, score };
    })
    .sort((a, b) => b.score - a.score || new Date(b.candidate.updatedAt).getTime() - new Date(a.candidate.updatedAt).getTime())
    .slice(0, 4)
    .map((item) => item.candidate);

  return {
    product,
    relatedProducts: scored,
  };
}

export async function getShopStorefrontPreviewData(includeDrafts: boolean): Promise<ShopStorefrontPreviewResponse> {
  const [allProducts, rawCategories, allBanners] = await Promise.all([
    listShopProducts(),
    listShopCategories({ includeArchived: false }),
    listShopBanners(),
  ]);

  const products = includeDrafts
    ? allProducts.filter((p) => p.status !== 'ARCHIVED')
    : allProducts.filter((p) => p.status === 'PUBLISHED');

  const countByCatId = new Map<string, number>();
  const countByCatName = new Map<string, number>();
  for (const p of products) {
    if (p.categoryId) {
      countByCatId.set(p.categoryId, (countByCatId.get(p.categoryId) || 0) + 1);
    } else if (p.category) {
      const k = p.category.trim().toLowerCase();
      countByCatName.set(k, (countByCatName.get(k) || 0) + 1);
    }
  }

  const categories = (includeDrafts ? rawCategories : rawCategories.filter((c) => c.status === 'ACTIVE')).map((cat) => ({
    ...cat,
    productCount: (countByCatId.get(cat.id) || 0) + (countByCatName.get(cat.name.trim().toLowerCase()) || 0),
  }));

  const now = new Date();
  const activeEligibleBanners = allBanners
    .map((b) => resolvePublishedBannerForPublic(b))
    .filter((b): b is ShopBannerRecord => Boolean(b && isShopBannerCurrentlyEligible(b, now)));
  const banners = includeDrafts ? allBanners : activeEligibleBanners;

  return {
    includeDrafts,
    products,
    categories,
    banners,
    counts: {
      totalProducts: allProducts.length,
      publishedProducts: allProducts.filter((p) => p.status === 'PUBLISHED').length,
      draftProducts: allProducts.filter((p) => p.status === 'DRAFT' || p.status === 'UNPUBLISHED').length,
      activeEligibleBanners: activeEligibleBanners.length,
      totalBanners: allBanners.length,
    },
  };
}

// ============================================================================
// PHASE 2: WHATSAPP ENQUIRY INITIATION LOGGING & STAFF INBOX
// ============================================================================

function normalizeEnquiryRecord(raw: any): ShopEnquiryRecord {
  const statusRaw = String(raw?.status || 'NEW').trim().toUpperCase() as ShopEnquiryStatus;
  const status: ShopEnquiryStatus = VALID_ENQUIRY_STATUSES.has(statusRaw) ? statusRaw : 'NEW';
  const sourceRaw = String(raw?.source || 'PRODUCT_DETAIL').trim().toUpperCase() as ShopEnquirySource;
  const source: ShopEnquirySource = VALID_ENQUIRY_SOURCES.has(sourceRaw) ? sourceRaw : 'PRODUCT_DETAIL';

  return {
    id: String(raw?.id || uuidv4()),
    productId: sanitizeOptionalText(raw?.productId, 80),
    productTitle: sanitizeSafeText(raw?.productTitle, 200) || 'Storefront Product Enquiry',
    productSlug: sanitizeOptionalText(raw?.productSlug, 140),
    productSku: sanitizeOptionalText(raw?.productSku, 80),
    productUrl: sanitizeSafeText(raw?.productUrl, 600) || '/shop',
    categoryName: sanitizeOptionalText(raw?.categoryName, 120),
    whatsappNumber: sanitizeSafeText(raw?.whatsappNumber, 40) || MTS_SHOP_WHATSAPP_NUMBER,
    whatsappMessage: sanitizeSafeText(raw?.whatsappMessage, 1200) || '',
    source,
    status,
    internalNotes: sanitizeOptionalText(raw?.internalNotes, 2000),
    handledById: raw?.handledById || null,
    handledByName: raw?.handledByName || null,
    createdAt: raw?.createdAt || new Date().toISOString(),
    updatedAt: raw?.updatedAt || new Date().toISOString(),
  };
}

export async function createShopEnquiryInitiation(input: {
  productId?: string | null;
  productTitle?: string | null;
  productSlug?: string | null;
  productSku?: string | null;
  productUrl?: string | null;
  categoryName?: string | null;
  whatsappMessage?: string | null;
  source?: string | null;
}): Promise<ShopEnquiryRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  let matchedProduct: ShopProductRecord | null = null;
  if (input.productId) {
    matchedProduct = await getShopProductById(String(input.productId), true);
  } else if (input.productSlug) {
    matchedProduct = await getShopProductById(String(input.productSlug), true);
  }

  const productTitle =
    matchedProduct?.name ||
    sanitizeSafeText(input.productTitle, 200);

  if (!productTitle) {
    throw Object.assign(new Error('Product title or product identifier is required.'), { status: 400 });
  }

  const settings = await getShopSettings();
  const rawSource = String(input.source || 'PRODUCT_DETAIL').trim().toUpperCase() as ShopEnquirySource;
  const source: ShopEnquirySource = VALID_ENQUIRY_SOURCES.has(rawSource) ? rawSource : 'PRODUCT_DETAIL';
  const safeUrl = sanitizeShopCtaUrl(input.productUrl) || (matchedProduct ? `/shop/${matchedProduct.slug}` : '/shop');
  const now = new Date().toISOString();

  const configuredPhone =
    String(settings.whatsapp.whatsappNumber || MTS_SHOP_WHATSAPP_NUMBER).replace(/[^\d]/g, '') ||
    MTS_SHOP_WHATSAPP_NUMBER;

  const record: ShopEnquiryRecord = {
    id: uuidv4(),
    productId: matchedProduct?.id || sanitizeOptionalText(input.productId, 80),
    productTitle,
    productSlug: matchedProduct?.slug || sanitizeOptionalText(input.productSlug, 140),
    productSku: matchedProduct?.sku || sanitizeOptionalText(input.productSku, 80),
    productUrl: safeUrl,
    categoryName: matchedProduct?.category || sanitizeOptionalText(input.categoryName, 120),
    whatsappNumber: configuredPhone,
    whatsappMessage:
      sanitizeSafeText(input.whatsappMessage, 1200) ||
      `Namaste MTS Lab, I am interested in ${productTitle}. Product link: ${safeUrl}`,
    source,
    status: 'NEW',
    internalNotes: null,
    handledById: null,
    handledByName: null,
    createdAt: now,
    updatedAt: now,
  };

  if (shopEnquiryTableSupported) {
    const { error } = await supabaseAdmin.from('ShopEnquiry').insert([record]);
    if (error) {
      console.error('[SHOP ENQUIRY INSERT ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to persist shop enquiry to database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop enquiry database table is not available.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    memorySnapshot.enquiries[record.id] = record;
    saveLocalSnapshot(memorySnapshot);
  }
  await broadcastServerChange('ShopEnquiry', 'CREATE', record.id, record);

  return record;
}

export async function listShopEnquiries(filters?: {
  status?: string;
  productId?: string;
  search?: string;
  fromDate?: string;
  toDate?: string;
}): Promise<ShopEnquiryRecord[]> {
  await detectSchemaCapabilities();
  const snapshot = await hydrateSnapshotFromSupabase();
  const useLocalSnapshot = isLocalSnapshotEnabled();
  const enquiryMap = new Map<string, any>();

  if (shopEnquiryTableSupported) {
    const { data, error } = await supabaseAdmin
      .from('ShopEnquiry')
      .select('*')
      .order('createdAt', { ascending: false })
      .limit(1000);
    if (error) {
      if (isSchemaOrDevPermissionUnavailableError(error)) {
        shopEnquiryTableSupported = false;
      } else {
        console.error('[SHOP ENQUIRIES DB READ ERROR]', { code: error.code, message: error.message });
        throw Object.assign(new Error('Failed to load shop enquiries from database.'), { status: 503 });
      }
    } else if (Array.isArray(data)) {
      for (const row of data) {
        enquiryMap.set(row.id, row);
      }
    }
  }

  if (useLocalSnapshot) {
    for (const [id, item] of Object.entries(snapshot.enquiries)) {
      enquiryMap.set(id, { ...(enquiryMap.get(id) || {}), ...item });
    }
  }

  let list = Array.from(enquiryMap.values()).map(normalizeEnquiryRecord);

  if (filters?.status && filters.status !== 'ALL') {
    const targetStatus = String(filters.status).trim().toUpperCase();
    list = list.filter((e) => e.status === targetStatus);
  }

  if (filters?.productId && filters.productId !== 'ALL') {
    list = list.filter((e) => e.productId === filters.productId);
  }

  if (filters?.fromDate) {
    const fromMs = new Date(`${filters.fromDate}T00:00:00.000Z`).getTime();
    if (!Number.isNaN(fromMs)) {
      list = list.filter((e) => new Date(e.createdAt).getTime() >= fromMs);
    }
  }

  if (filters?.toDate) {
    const toMs = new Date(`${filters.toDate}T23:59:59.999Z`).getTime();
    if (!Number.isNaN(toMs)) {
      list = list.filter((e) => new Date(e.createdAt).getTime() <= toMs);
    }
  }

  if (filters?.search && filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    list = list.filter(
      (e) =>
        e.productTitle.toLowerCase().includes(q) ||
        (e.productSlug || '').toLowerCase().includes(q) ||
        (e.productSku || '').toLowerCase().includes(q) ||
        (e.categoryName || '').toLowerCase().includes(q) ||
        (e.internalNotes || '').toLowerCase().includes(q)
    );
  }

  return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export async function updateShopEnquiry(
  id: string,
  input: { status?: string; internalNotes?: string | null },
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<ShopEnquiryRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const existingList = await listShopEnquiries();
  const existing = existingList.find((e) => e.id === id);
  if (!existing) {
    throw Object.assign(new Error('Product enquiry record not found.'), { status: 404 });
  }

  let nextStatus = existing.status;
  if (input.status !== undefined) {
    const candidate = String(input.status).trim().toUpperCase() as ShopEnquiryStatus;
    if (!VALID_ENQUIRY_STATUSES.has(candidate)) {
      throw Object.assign(new Error('Invalid enquiry status.'), { status: 400 });
    }
    nextStatus = candidate;
  }

  const updated: ShopEnquiryRecord = {
    ...existing,
    status: nextStatus,
    internalNotes:
      input.internalNotes !== undefined
        ? sanitizeOptionalText(input.internalNotes, 2000)
        : existing.internalNotes,
    handledById: actor?.id || existing.handledById,
    handledByName: actor?.name || existing.handledByName,
    updatedAt: new Date().toISOString(),
  };

  if (shopEnquiryTableSupported) {
    const { error } = await supabaseAdmin
      .from('ShopEnquiry')
      .update({
        status: updated.status,
        internalNotes: updated.internalNotes,
        handledById: updated.handledById,
        handledByName: updated.handledByName,
        updatedAt: updated.updatedAt,
      })
      .eq('id', id);
    if (error) {
      console.error('[SHOP ENQUIRY UPDATE ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to update shop enquiry in database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop enquiry database table is not available.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    memorySnapshot.enquiries[id] = updated;
    saveLocalSnapshot(memorySnapshot);
  }
  await broadcastServerChange('ShopEnquiry', 'UPDATE', id, updated);

  return updated;
}

export async function deleteShopEnquiry(
  id: string,
  actor?: { id?: string; email?: string; name?: string; role?: string }
): Promise<void> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  if (shopEnquiryTableSupported) {
    const { error } = await supabaseAdmin.from('ShopEnquiry').delete().eq('id', id);
    if (error) {
      console.error('[SHOP ENQUIRY DELETE ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to delete shop enquiry from database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop enquiry database table is not available.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    delete memorySnapshot.enquiries[id];
    saveLocalSnapshot(memorySnapshot);
  }
  await broadcastServerChange('ShopEnquiry', 'DELETE', id);
}

// ============================================================================
// PHASE 3: GLOBAL SHOP SETTINGS, HOMEPAGE SECTIONS, WHATSAPP CONFIG, ROBOTS
// ============================================================================

export function getDefaultShopSettings(): ShopSettingsPayload {
  const shopSeo = STATIC_PAGES_SEO['/shop'];
  return {
    seo: {
      shopSeoTitle: shopSeo.title,
      metaDescription: shopSeo.description,
      canonicalUrl: `${MTS_SHOP_PUBLIC_ORIGIN}/shop`,
      ogTitle: shopSeo.title,
      ogDescription: shopSeo.description,
      ogImageUrl: `${MTS_SHOP_PUBLIC_ORIGIN}/mts-logo.jpg`,
      twitterCardType: 'summary_large_image',
      defaultProductSeoTemplate: '{productName} | {category} | MTS Lab Kathmandu',
      defaultProductDescTemplate:
        '{shortDescription} Genuine smartphone hardware & accessories available for enquiry at MTS Lab, New Road, Kathmandu.',
      defaultCategorySeoTemplate: '{categoryName} Hardware & Parts | MTS Lab Shop Kathmandu',
      allowIndexing: true,
      allowFollowing: true,
    },
    homepageSections: [
      {
        key: 'HERO_BANNER',
        title: 'Storefront Hero Banner',
        subtitle: 'Primary showcase banners configured in Banner Management',
        enabled: true,
        displayOrder: 1,
      },
      {
        key: 'CATEGORIES_STRIP',
        title: 'Shop by Category',
        subtitle: 'Quick category filter navigation cards',
        enabled: true,
        displayOrder: 2,
      },
      {
        key: 'PROMO_BANNER',
        title: 'Promotional Showcase Strip',
        subtitle: 'Mid-page promotional campaign banners',
        enabled: true,
        displayOrder: 3,
      },
      {
        key: 'FEATURED_PRODUCTS',
        title: 'Featured Lab Picks',
        subtitle: 'Curated displays, batteries, and workshop hardware',
        enabled: true,
        displayOrder: 4,
      },
      {
        key: 'CATALOG_GRID',
        title: 'Full Product Showcase Catalog',
        subtitle: 'Filterable showcase catalog with direct WhatsApp enquiry',
        enabled: true,
        displayOrder: 5,
      },
      {
        key: 'LAB_GUARANTEE',
        title: 'Why Enquire With MTS Lab',
        subtitle: 'New Road technician support, quality checks, and direct desk pickup',
        enabled: true,
        displayOrder: 6,
      },
    ],
    whatsapp: {
      whatsappNumber: MTS_SHOP_WHATSAPP_NUMBER,
      displayPhone: MTS_SHOP_WHATSAPP_DISPLAY,
      defaultMessageTemplate: DEFAULT_WHATSAPP_ENQUIRY_TEMPLATE,
      ctaButtonLabel: 'Enquire on WhatsApp',
      enquiryIntroText:
        'Questions about compatibility, fitting, or stock? Message our Pakosadak Lab desk directly on WhatsApp.',
      enableInitiationTracking: true,
    },
    store: {
      storefrontTitle: 'MTS Lab Hardware & Accessories Shop',
      storefrontTagline:
        'Explore genuine smartphone displays, batteries, cables, and precision repair tools available at our New Road, Kathmandu lab.',
      enquiryOnlyNotice: 'Showcase & WhatsApp Enquiry Only — No Online Checkout',
      defaultProductsPerPage: 12,
      defaultShowPublicPrice: true,
      showOutOfStockInCatalog: true,
      labAddressLine: "Pakosadak, New Road (Opposite People's Plaza back gate), Kathmandu",
      labHoursSummary: 'Sun–Fri: 10:20 AM – 6:30 PM | Sat: 10:20 AM – 6:00 PM',
      heroAutoplayEnabled: true,
      heroSlideDurationMs: 5500,
    },
    robots: {
      customDirectives: '',
      allowPublicShop: true,
      allowPublicServices: true,
      crawlDelaySeconds: null,
      updatedAt: null,
    },
    updatedAt: new Date().toISOString(),
    updatedByName: 'System',
  };
}

function mergeShopSettings(raw: any): ShopSettingsPayload {
  const defaults = getDefaultShopSettings();
  const seoSrc = raw?.seo || raw?.seoJson || {};
  const sectionsSrc = Array.isArray(raw?.homepageSections)
    ? raw.homepageSections
    : Array.isArray(raw?.homepageSectionsJson)
    ? raw.homepageSectionsJson
    : null;
  const waSrc = raw?.whatsapp || raw?.whatsappJson || {};
  const storeSrc = raw?.store || raw?.storeJson || {};
  const robotsSrc = raw?.robots || raw?.robotsJson || {};

  const mergedSections: ShopHomepageSectionConfig[] = sectionsSrc
    ? defaults.homepageSections.map((def) => {
        const match = sectionsSrc.find((s: any) => s?.key === def.key);
        return match
          ? {
              key: def.key,
              title: sanitizeSafeText(match.title, 120) || def.title,
              subtitle: sanitizeOptionalText(match.subtitle, 240) ?? def.subtitle,
              enabled: match.enabled !== undefined ? Boolean(match.enabled) : def.enabled,
              displayOrder:
                typeof match.displayOrder === 'number' && Number.isFinite(match.displayOrder)
                  ? match.displayOrder
                  : def.displayOrder,
            }
          : def;
      })
    : defaults.homepageSections;

  mergedSections.sort((a, b) => a.displayOrder - b.displayOrder);

  return {
    seo: {
      shopSeoTitle: sanitizeSafeText(seoSrc.shopSeoTitle, 160) || defaults.seo.shopSeoTitle,
      metaDescription: sanitizeSafeText(seoSrc.metaDescription, 320) || defaults.seo.metaDescription,
      canonicalUrl:
        normalizeSeoCanonicalInput(seoSrc.canonicalUrl) || defaults.seo.canonicalUrl,
      ogTitle: sanitizeSafeText(seoSrc.ogTitle, 160) || sanitizeSafeText(seoSrc.shopSeoTitle, 160) || defaults.seo.ogTitle,
      ogDescription:
        sanitizeSafeText(seoSrc.ogDescription, 320) ||
        sanitizeSafeText(seoSrc.metaDescription, 320) ||
        defaults.seo.ogDescription,
      ogImageUrl: isValidShopImageUrl(seoSrc.ogImageUrl)
        ? String(seoSrc.ogImageUrl).trim()
        : defaults.seo.ogImageUrl,
      twitterCardType:
        seoSrc.twitterCardType === 'summary' ? 'summary' : 'summary_large_image',
      defaultProductSeoTemplate:
        sanitizeSafeText(seoSrc.defaultProductSeoTemplate, 200) ||
        defaults.seo.defaultProductSeoTemplate,
      defaultProductDescTemplate:
        sanitizeSafeText(seoSrc.defaultProductDescTemplate, 400) ||
        defaults.seo.defaultProductDescTemplate,
      defaultCategorySeoTemplate:
        sanitizeSafeText(seoSrc.defaultCategorySeoTemplate, 200) ||
        defaults.seo.defaultCategorySeoTemplate,
      allowIndexing:
        seoSrc.allowIndexing !== undefined ? Boolean(seoSrc.allowIndexing) : defaults.seo.allowIndexing,
      allowFollowing:
        seoSrc.allowFollowing !== undefined ? Boolean(seoSrc.allowFollowing) : defaults.seo.allowFollowing,
    },
    homepageSections: mergedSections.map((sec, idx) => ({ ...sec, displayOrder: idx + 1 })),
    whatsapp: {
      whatsappNumber:
        String(waSrc.whatsappNumber || '').replace(/[^\d]/g, '') || defaults.whatsapp.whatsappNumber,
      displayPhone: sanitizeSafeText(waSrc.displayPhone, 40) || defaults.whatsapp.displayPhone,
      defaultMessageTemplate:
        sanitizeSafeText(waSrc.defaultMessageTemplate, 800) ||
        defaults.whatsapp.defaultMessageTemplate,
      ctaButtonLabel: sanitizeSafeText(waSrc.ctaButtonLabel, 60) || defaults.whatsapp.ctaButtonLabel,
      enquiryIntroText:
        sanitizeSafeText(waSrc.enquiryIntroText, 400) || defaults.whatsapp.enquiryIntroText,
      enableInitiationTracking:
        waSrc.enableInitiationTracking !== undefined
          ? Boolean(waSrc.enableInitiationTracking)
          : defaults.whatsapp.enableInitiationTracking,
    },
    store: {
      storefrontTitle: sanitizeSafeText(storeSrc.storefrontTitle, 160) || defaults.store.storefrontTitle,
      storefrontTagline:
        sanitizeSafeText(storeSrc.storefrontTagline, 400) || defaults.store.storefrontTagline,
      enquiryOnlyNotice:
        sanitizeSafeText(storeSrc.enquiryOnlyNotice, 160) || defaults.store.enquiryOnlyNotice,
      defaultProductsPerPage: Math.min(
        48,
        Math.max(4, Math.floor(Number(storeSrc.defaultProductsPerPage) || defaults.store.defaultProductsPerPage))
      ),
      defaultShowPublicPrice:
        storeSrc.defaultShowPublicPrice !== undefined
          ? Boolean(storeSrc.defaultShowPublicPrice)
          : defaults.store.defaultShowPublicPrice,
      showOutOfStockInCatalog:
        storeSrc.showOutOfStockInCatalog !== undefined
          ? Boolean(storeSrc.showOutOfStockInCatalog)
          : defaults.store.showOutOfStockInCatalog,
      labAddressLine: sanitizeSafeText(storeSrc.labAddressLine, 240) || defaults.store.labAddressLine,
      labHoursSummary:
        sanitizeSafeText(storeSrc.labHoursSummary, 200) || defaults.store.labHoursSummary,
      heroAutoplayEnabled:
        storeSrc.heroAutoplayEnabled !== undefined
          ? Boolean(storeSrc.heroAutoplayEnabled)
          : defaults.store.heroAutoplayEnabled,
      heroSlideDurationMs: Math.min(
        15000,
        Math.max(
          2500,
          Math.floor(Number(storeSrc.heroSlideDurationMs) || defaults.store.heroSlideDurationMs || 5500)
        )
      ),
    },
    robots: {
      customDirectives: sanitizeSafeText(robotsSrc.customDirectives, 4000),
      allowPublicShop:
        robotsSrc.allowPublicShop !== undefined
          ? Boolean(robotsSrc.allowPublicShop)
          : defaults.robots.allowPublicShop,
      allowPublicServices:
        robotsSrc.allowPublicServices !== undefined
          ? Boolean(robotsSrc.allowPublicServices)
          : defaults.robots.allowPublicServices,
      crawlDelaySeconds:
        robotsSrc.crawlDelaySeconds !== null &&
        robotsSrc.crawlDelaySeconds !== undefined &&
        Number(robotsSrc.crawlDelaySeconds) > 0
          ? Math.min(60, Math.floor(Number(robotsSrc.crawlDelaySeconds)))
          : null,
      updatedAt: robotsSrc.updatedAt || null,
    },
    updatedAt: raw?.updatedAt || defaults.updatedAt,
    updatedByName: raw?.updatedByName || defaults.updatedByName,
  };
}

export async function getShopSettings(): Promise<ShopSettingsPayload> {
  await detectSchemaCapabilities();
  const snapshot = await hydrateSnapshotFromSupabase();
  let dbRow: any = null;

  if (shopSettingsTableSupported) {
    const { data, error } = await supabaseAdmin
      .from('ShopSettings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle();
    if (error) {
      if (isSchemaOrDevPermissionUnavailableError(error)) {
        shopSettingsTableSupported = false;
      } else {
        console.error('[SHOP SETTINGS DB READ ERROR]', { code: error.code, message: error.message });
        throw Object.assign(new Error('Failed to load shop settings from database.'), { status: 503 });
      }
    } else if (data) {
      dbRow = data;
    }
  }

  return mergeShopSettings(dbRow || (isLocalSnapshotEnabled() ? snapshot.settings : null) || {});
}

export async function getPublicShopConfig(): Promise<ShopPublicConfigResponse> {
  const full = await getShopSettings();
  return {
    seo: full.seo,
    homepageSections: full.homepageSections,
    whatsapp: full.whatsapp,
    store: full.store,
  };
}

export async function updateShopSettingsSection(
  section: 'seo' | 'homepageSections' | 'whatsapp' | 'store' | 'robots' | 'all',
  data: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<ShopSettingsPayload> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const current = await getShopSettings();
  const now = new Date().toISOString();

  const candidate: any = {
    seo: section === 'seo' ? { ...current.seo, ...(data || {}) } : section === 'all' && data?.seo ? { ...current.seo, ...data.seo } : current.seo,
    homepageSections:
      section === 'homepageSections'
        ? Array.isArray(data)
          ? data
          : Array.isArray(data?.homepageSections)
          ? data.homepageSections
          : current.homepageSections
        : section === 'all' && Array.isArray(data?.homepageSections)
        ? data.homepageSections
        : current.homepageSections,
    whatsapp:
      section === 'whatsapp'
        ? { ...current.whatsapp, ...(data || {}) }
        : section === 'all' && data?.whatsapp
        ? { ...current.whatsapp, ...data.whatsapp }
        : current.whatsapp,
    store:
      section === 'store'
        ? { ...current.store, ...(data || {}) }
        : section === 'all' && data?.store
        ? { ...current.store, ...data.store }
        : current.store,
    robots:
      section === 'robots'
        ? { ...current.robots, ...(data || {}), updatedAt: now }
        : section === 'all' && data?.robots
        ? { ...current.robots, ...data.robots, updatedAt: now }
        : current.robots,
    updatedAt: now,
    updatedByName: actor?.name || 'Admin',
  };

  const merged = mergeShopSettings(candidate);

  if (shopSettingsTableSupported) {
    const dbRow = {
      id: 'default',
      seoJson: merged.seo,
      homepageSectionsJson: merged.homepageSections,
      whatsappJson: merged.whatsapp,
      storeJson: merged.store,
      robotsJson: merged.robots,
      updatedById: actor?.id || null,
      updatedByName: merged.updatedByName,
      updatedAt: merged.updatedAt,
    };
    const { error } = await supabaseAdmin.from('ShopSettings').upsert([dbRow], { onConflict: 'id' });
    if (error) {
      console.error('[SHOP SETTINGS UPSERT ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to save shop settings to database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop settings database table is not available.'), { status: 503 });
  }

  if (isLocalSnapshotEnabled()) {
    memorySnapshot.settings = merged;
    saveLocalSnapshot(memorySnapshot);
  }
  notifyShopSeoChanged();
  await broadcastServerChange('ShopSettings', 'UPDATE', 'default', merged);

  return merged;
}

// ============================================================================
// PHASE 3: URL REDIRECT MANAGER & SAFE SLUG REDIRECT LIFECYCLE
// ============================================================================

export function normalizeShopRedirectPath(rawPath?: string | null): string | null {
  if (!rawPath || typeof rawPath !== 'string') return null;
  let trimmed = rawPath.trim();
  if (!trimmed) return null;

  // Reject dangerous schemes
  if (/^(javascript|data|vbscript):/i.test(trimmed)) return null;
  if (/^\/\//.test(trimmed)) return null;

  // Strip domain if user pasted full canonical URL for our domain
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      trimmed = `${parsed.pathname}${parsed.search}`;
    } catch {
      return null;
    }
  }

  if (!trimmed.startsWith('/')) {
    trimmed = `/${trimmed}`;
  }

  const [pathOnly, queryPart] = trimmed.split('?');
  const cleanPath = (pathOnly.replace(/\/+$/, '') || '/').toLowerCase();
  if (queryPart && queryPart.trim()) {
    const params = new URLSearchParams(queryPart.trim());
    const normalizedQuery = params.toString();
    return normalizedQuery ? `${cleanPath}?${normalizedQuery}` : cleanPath;
  }
  return cleanPath;
}

function normalizeRedirectRecord(raw: any): ShopRedirectRecord {
  const statusCode = Number(raw?.statusCode) === 302 ? 302 : 301;
  const etRaw = String(raw?.entityType || 'MANUAL').trim().toUpperCase();
  const entityType: ShopRedirectEntityType =
    etRaw === 'PRODUCT' || etRaw === 'CATEGORY' ? etRaw : 'MANUAL';

  return {
    id: String(raw?.id || uuidv4()),
    sourcePath: normalizeShopRedirectPath(raw?.sourcePath) || '/shop/unknown',
    targetPath: normalizeShopRedirectPath(raw?.targetPath) || '/shop',
    statusCode,
    entityType,
    entityId: sanitizeOptionalText(raw?.entityId, 80),
    isAuto: Boolean(raw?.isAuto),
    isActive: raw?.isActive !== undefined ? Boolean(raw.isActive) : true,
    hitCount: Math.max(0, Math.floor(Number(raw?.hitCount ?? 0) || 0)),
    lastHitAt: raw?.lastHitAt || null,
    notes: sanitizeOptionalText(raw?.notes, 300),
    createdById: raw?.createdById || null,
    updatedById: raw?.updatedById || null,
    createdAt: raw?.createdAt || new Date().toISOString(),
    updatedAt: raw?.updatedAt || new Date().toISOString(),
  };
}

export async function listShopRedirects(): Promise<ShopRedirectRecord[]> {
  await detectSchemaCapabilities();
  const snapshot = await hydrateSnapshotFromSupabase();
  const useLocalSnapshot = isLocalSnapshotEnabled();
  const map = new Map<string, any>();

  if (shopRedirectTableSupported) {
    const { data, error } = await supabaseAdmin
      .from('ShopRedirect')
      .select('*')
      .order('updatedAt', { ascending: false });
    if (error) {
      if (isSchemaOrDevPermissionUnavailableError(error)) {
        shopRedirectTableSupported = false;
      } else {
        console.error('[SHOP REDIRECTS DB READ ERROR]', { code: error.code, message: error.message });
        throw Object.assign(new Error('Failed to load shop redirects from database.'), { status: 503 });
      }
    } else if (Array.isArray(data)) {
      for (const row of data) {
        if (!useLocalSnapshot || !snapshot.deletedRedirectIds.includes(row.id)) {
          map.set(row.id, row);
        }
      }
    }
  }

  if (useLocalSnapshot) {
    for (const [id, rec] of Object.entries(snapshot.redirects)) {
      if (!snapshot.deletedRedirectIds.includes(id)) {
        map.set(id, { ...(map.get(id) || {}), ...rec });
      }
    }
  }

  return Array.from(map.values())
    .map(normalizeRedirectRecord)
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
}

function assertNoRedirectLoop(
  sourcePath: string,
  targetPath: string,
  existing: ShopRedirectRecord[],
  excludeId?: string
) {
  if (sourcePath === targetPath) {
    throw Object.assign(new Error('Source path and target path cannot be identical.'), { status: 400 });
  }
  const activeBySource = new Map<string, string>();
  for (const r of existing) {
    if (r.id === excludeId || !r.isActive) continue;
    activeBySource.set(r.sourcePath, r.targetPath);
  }
  activeBySource.set(sourcePath, targetPath);

  const visited = new Set<string>([sourcePath]);
  let cursor = targetPath;
  for (let hop = 0; hop < 12; hop++) {
    if (visited.has(cursor)) {
      throw Object.assign(
        new Error(`Redirect rule would create a loop (${sourcePath} -> ${targetPath}).`),
        { status: 400 }
      );
    }
    visited.add(cursor);
    const nextTarget = activeBySource.get(cursor);
    if (!nextTarget) break;
    cursor = nextTarget;
  }
}

async function persistRedirectRecord(
  record: ShopRedirectRecord,
  actor?: { id?: string; email?: string; name?: string; role?: string }
) {
  if (shopRedirectTableSupported) {
    const { error } = await supabaseAdmin.from('ShopRedirect').upsert([record], { onConflict: 'id' });
    if (error) {
      console.error('[SHOP REDIRECT UPSERT ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to persist shop redirect to database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop redirect database table is not available.'), { status: 503 });
  }
  if (isLocalSnapshotEnabled()) {
    memorySnapshot.redirects[record.id] = record;
    memorySnapshot.deletedRedirectIds = memorySnapshot.deletedRedirectIds.filter((d) => d !== record.id);
    saveLocalSnapshot(memorySnapshot);
  }
}

export async function upsertAutoSlugRedirect(params: {
  sourcePath: string;
  targetPath: string;
  entityType: 'PRODUCT' | 'CATEGORY';
  entityId: string;
  notes?: string;
  actor?: { id?: string; email?: string; name?: string; role?: string };
}) {
  const sourcePath = normalizeShopRedirectPath(params.sourcePath);
  const targetPath = normalizeShopRedirectPath(params.targetPath);
  if (!sourcePath || !targetPath || sourcePath === targetPath) return;

  const all = await listShopRedirects();
  const now = new Date().toISOString();

  // Flatten any chains currently pointing TO sourcePath so they point straight to targetPath
  for (const item of all) {
    if (item.targetPath === sourcePath && item.sourcePath !== targetPath && item.isActive) {
      const flattened: ShopRedirectRecord = {
        ...item,
        targetPath,
        updatedAt: now,
      };
      await persistRedirectRecord(flattened, params.actor);
    }
  }

  // If a redirect already exists from targetPath -> sourcePath (user reverted a slug back), deactivate it
  const reverse = all.find((r) => r.sourcePath === targetPath);
  if (reverse && reverse.isActive) {
    await persistRedirectRecord({ ...reverse, isActive: false, updatedAt: now }, params.actor);
  }

  const existingSameSource = all.find((r) => r.sourcePath === sourcePath);
  const record: ShopRedirectRecord = existingSameSource
    ? {
        ...existingSameSource,
        targetPath,
        statusCode: 301,
        entityType: params.entityType,
        entityId: params.entityId,
        isAuto: true,
        isActive: true,
        notes: params.notes || existingSameSource.notes,
        updatedById: params.actor?.id || existingSameSource.updatedById,
        updatedAt: now,
      }
    : {
        id: uuidv4(),
        sourcePath,
        targetPath,
        statusCode: 301,
        entityType: params.entityType,
        entityId: params.entityId,
        isAuto: true,
        isActive: true,
        hitCount: 0,
        lastHitAt: null,
        notes: params.notes || null,
        createdById: params.actor?.id || null,
        updatedById: params.actor?.id || null,
        createdAt: now,
        updatedAt: now,
      };

  await persistRedirectRecord(record, params.actor);
}

export async function deactivateRedirectsForTarget(
  targetPathRaw: string,
  actor?: { id?: string; email?: string; name?: string; role?: string }
) {
  const targetPath = normalizeShopRedirectPath(targetPathRaw);
  if (!targetPath) return;
  const all = await listShopRedirects();
  const now = new Date().toISOString();
  for (const item of all) {
    if (item.isActive && item.targetPath === targetPath) {
      await persistRedirectRecord({ ...item, isActive: false, updatedAt: now }, actor);
    }
  }
}

export async function createShopRedirect(
  input: {
    sourcePath: string;
    targetPath: string;
    statusCode?: number;
    entityType?: ShopRedirectEntityType;
    isActive?: boolean;
    notes?: string | null;
  },
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<ShopRedirectRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const sourcePath = normalizeShopRedirectPath(input?.sourcePath);
  const targetPath = normalizeShopRedirectPath(input?.targetPath);
  if (!sourcePath || !sourcePath.startsWith('/shop')) {
    throw Object.assign(
      new Error('Source path must be a valid relative path inside /shop (e.g. /shop/old-slug).'),
      { status: 400 }
    );
  }
  if (!targetPath) {
    throw Object.assign(new Error('Target path must be a valid relative URL path.'), { status: 400 });
  }

  const all = await listShopRedirects();
  if (all.some((r) => r.sourcePath === sourcePath)) {
    throw Object.assign(new Error(`A redirect rule for "${sourcePath}" already exists.`), { status: 409 });
  }

  assertNoRedirectLoop(sourcePath, targetPath, all);

  const now = new Date().toISOString();
  const record: ShopRedirectRecord = {
    id: uuidv4(),
    sourcePath,
    targetPath,
    statusCode: Number(input?.statusCode) === 302 ? 302 : 301,
    entityType:
      input?.entityType === 'PRODUCT' || input?.entityType === 'CATEGORY'
        ? input.entityType
        : 'MANUAL',
    entityId: null,
    isAuto: false,
    isActive: input?.isActive !== undefined ? Boolean(input.isActive) : true,
    hitCount: 0,
    lastHitAt: null,
    notes: sanitizeOptionalText(input?.notes, 300),
    createdById: actor?.id || null,
    updatedById: actor?.id || null,
    createdAt: now,
    updatedAt: now,
  };

  await persistRedirectRecord(record, actor);
  notifyShopSeoChanged();
  await broadcastServerChange('ShopRedirect', 'CREATE', record.id, record);
  return record;
}

export async function updateShopRedirect(
  id: string,
  input: {
    sourcePath?: string;
    targetPath?: string;
    statusCode?: number;
    isActive?: boolean;
    notes?: string | null;
  },
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<ShopRedirectRecord> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const all = await listShopRedirects();
  const existing = all.find((r) => r.id === id);
  if (!existing) {
    throw Object.assign(new Error('Redirect rule not found.'), { status: 404 });
  }

  const sourcePath =
    input?.sourcePath !== undefined ? normalizeShopRedirectPath(input.sourcePath) : existing.sourcePath;
  const targetPath =
    input?.targetPath !== undefined ? normalizeShopRedirectPath(input.targetPath) : existing.targetPath;

  if (!sourcePath || !sourcePath.startsWith('/shop')) {
    throw Object.assign(new Error('Source path must start with /shop.'), { status: 400 });
  }
  if (!targetPath) {
    throw Object.assign(new Error('Invalid target path.'), { status: 400 });
  }

  if (all.some((r) => r.id !== id && r.sourcePath === sourcePath)) {
    throw Object.assign(new Error(`Another redirect already exists for "${sourcePath}".`), { status: 409 });
  }

  const nextActive = input?.isActive !== undefined ? Boolean(input.isActive) : existing.isActive;
  if (nextActive) {
    assertNoRedirectLoop(sourcePath, targetPath, all, id);
  }

  const updated: ShopRedirectRecord = {
    ...existing,
    sourcePath,
    targetPath,
    statusCode:
      input?.statusCode !== undefined
        ? Number(input.statusCode) === 302
          ? 302
          : 301
        : existing.statusCode,
    isActive: nextActive,
    notes: input?.notes !== undefined ? sanitizeOptionalText(input.notes, 300) : existing.notes,
    updatedById: actor?.id || existing.updatedById,
    updatedAt: new Date().toISOString(),
  };

  await persistRedirectRecord(updated, actor);
  notifyShopSeoChanged();
  await broadcastServerChange('ShopRedirect', 'UPDATE', id, updated);
  return updated;
}

export async function deleteShopRedirect(
  id: string,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<void> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const all = await listShopRedirects();
  const existing = all.find((r) => r.id === id);
  if (!existing) {
    throw Object.assign(new Error('Redirect rule not found.'), { status: 404 });
  }

  if (shopRedirectTableSupported) {
    const { error } = await supabaseAdmin.from('ShopRedirect').delete().eq('id', id);
    if (error) {
      console.error('[SHOP REDIRECT DELETE ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to delete shop redirect from database.'), { status: 503 });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Shop redirect database table is not available.'), { status: 503 });
  }
  if (isLocalSnapshotEnabled()) {
    delete memorySnapshot.redirects[id];
    if (!memorySnapshot.deletedRedirectIds.includes(id)) {
      memorySnapshot.deletedRedirectIds.push(id);
    }
    saveLocalSnapshot(memorySnapshot);
  }
  notifyShopSeoChanged();
  await broadcastServerChange('ShopRedirect', 'DELETE', id);
}

export async function resolveShopRedirect(
  rawRequestUrlOrPath: string,
  options?: { recordHit?: boolean }
): Promise<ShopRedirectRecord | null> {
  const normalizedFull = normalizeShopRedirectPath(rawRequestUrlOrPath);
  if (!normalizedFull) return null;
  const pathOnly = normalizedFull.split('?')[0];

  const all = await listShopRedirects();
  const activeMap = new Map<string, ShopRedirectRecord>();
  for (const r of all) {
    if (r.isActive) activeMap.set(r.sourcePath, r);
  }

  const direct = activeMap.get(normalizedFull) || (normalizedFull !== pathOnly ? activeMap.get(pathOnly) : undefined);
  if (!direct) return null;

  // Follow chain up to 5 hops in memory to return final destination directly
  let finalTarget = direct.targetPath;
  const visited = new Set<string>([direct.sourcePath]);
  for (let i = 0; i < 5; i++) {
    if (visited.has(finalTarget)) break;
    visited.add(finalTarget);
    const hop = activeMap.get(finalTarget);
    if (!hop) break;
    finalTarget = hop.targetPath;
  }

  const resolved: ShopRedirectRecord = { ...direct, targetPath: finalTarget };

  if (options?.recordHit) {
    const now = new Date().toISOString();
    const bumped: ShopRedirectRecord = {
      ...direct,
      hitCount: (direct.hitCount || 0) + 1,
      lastHitAt: now,
    };
    if (isLocalSnapshotEnabled()) {
      memorySnapshot.redirects[direct.id] = bumped;
      saveLocalSnapshot(memorySnapshot);
    }
    if (shopRedirectTableSupported) {
      supabaseAdmin
        .from('ShopRedirect')
        .update({ hitCount: bumped.hitCount, lastHitAt: now })
        .eq('id', direct.id)
        .then(
          () => {},
          () => {}
        );
    }
  }

  return resolved;
}

// ============================================================================
// PHASE 3: ROBOTS.TXT BUILDER & ADVISORY SEO/AEO AUDIT ENGINE
// ============================================================================

export async function buildDynamicRobotsTxt(): Promise<{
  content: string;
  robotsConfig: ShopRobotsConfig;
  lockedRules: string[];
}> {
  const settings = await getShopSettings();
  const rc = settings.robots;

  const lockedRules = [
    'Allow: /api/public/',
    'Disallow: /dashboard',
    'Disallow: /dashboard/',
    'Disallow: /login',
    'Disallow: /forgot-password',
    'Disallow: /reset-password',
    'Disallow: /pending-approval',
    'Disallow: /rejected-access',
    'Disallow: /api/',
  ];

  // Sanitize admin custom directives so sensitive system routes can never be exposed
  const blockedPatterns = [
    /^allow:\s*\/dashboard/i,
    /^allow:\s*\/login/i,
    /^allow:\s*\/api\/(?!public\/)/i,
    /^sitemap:/i,
  ];
  const customLines = (rc.customDirectives || '')
    .split('\n')
    .map((line) => line.replace(/[\u0000-\u001F\u007F]/g, '').trim())
    .filter((line) => line.length > 0 && !blockedPatterns.some((re) => re.test(line)));

  const lines: string[] = [
    '# MTS Lab Kathmandu Authoritative Robots.txt',
    'User-agent: *',
    'Allow: /',
    rc.allowPublicServices ? 'Allow: /services' : 'Disallow: /services',
    rc.allowPublicShop ? 'Allow: /shop' : 'Disallow: /shop',
    'Allow: /about',
    'Allow: /contact',
    'Allow: /track',
    ...lockedRules,
  ];

  if (rc.crawlDelaySeconds && rc.crawlDelaySeconds > 0) {
    lines.push(`Crawl-delay: ${rc.crawlDelaySeconds}`);
  }

  if (customLines.length > 0) {
    lines.push('', '# Custom Storefront & Search Directives', ...customLines);
  }

  lines.push(
    '',
    '# AI Search & Answer Engine Crawlers (AEO)',
    'User-agent: OAI-SearchBot',
    'Allow: /',
    rc.allowPublicShop ? 'Allow: /shop' : 'Disallow: /shop',
    'Allow: /api/public/',
    'Disallow: /dashboard',
    'Disallow: /dashboard/',
    'Disallow: /login',
    'Disallow: /api/',
    '',
    'User-agent: PerplexityBot',
    'Allow: /',
    rc.allowPublicShop ? 'Allow: /shop' : 'Disallow: /shop',
    'Allow: /api/public/',
    'Disallow: /dashboard',
    'Disallow: /dashboard/',
    'Disallow: /login',
    'Disallow: /api/',
    '',
    `Sitemap: ${SITE_URL}/sitemap.xml`,
    ''
  );

  return {
    content: lines.join('\n'),
    robotsConfig: rc,
    lockedRules,
  };
}

export async function buildShopSeoAuditReport(): Promise<ShopSeoAuditSummary> {
  const [products, categories, redirects, settings] = await Promise.all([
    listShopProducts(),
    listShopCategories({ includeArchived: false }),
    listShopRedirects(),
    getShopSettings(),
  ]);

  const activeProducts = products.filter((p) => p.status !== 'ARCHIVED');
  const publishedProducts = activeProducts.filter((p) => p.status === 'PUBLISHED');
  const indexableProducts = publishedProducts.filter((p) => !p.noIndex && settings.seo.allowIndexing);
  const noIndexProducts = publishedProducts.filter((p) => Boolean(p.noIndex));

  const items: ShopSeoIssueItem[] = [];
  let productsMissingSeoTitle = 0;
  let productsMissingMetaDesc = 0;
  let productsMissingAltText = 0;
  let productsMissingOgImage = 0;
  let productsWithAeoAnswer = 0;
  let productsWithFaqs = 0;

  for (const prod of activeProducts) {
    if (!prod.seoTitle?.trim()) productsMissingSeoTitle += 1;
    if (!prod.seoMetaDescription?.trim()) productsMissingMetaDesc += 1;
    if (!prod.imageUrl && !prod.ogImageUrl) productsMissingOgImage += 1;
    if (prod.galleryImages.some((g) => !g.altText || g.altText.trim().length < 3)) {
      productsMissingAltText += 1;
    }
    if (prod.aeoDirectAnswer?.trim()) productsWithAeoAnswer += 1;
    const validFaqCount = (prod.aeoFaqs || []).filter((f) => f.question?.trim() && f.answer?.trim()).length;
    if (validFaqCount > 0) productsWithFaqs += 1;

    const report = validateShopProductSeoAeo(prod);
    const specCount =
      (prod.specifications?.items?.length || 0) +
      (prod.specifications?.deviceCompatibility ? 1 : 0) +
      (prod.specifications?.qualityGrade ? 1 : 0) +
      (prod.specifications?.condition ? 1 : 0) +
      (prod.specifications?.warrantyInfo ? 1 : 0);

    items.push({
      id: prod.id,
      entityType: 'PRODUCT',
      entityName: prod.name,
      slug: prod.slug,
      status: prod.status,
      severity: report.severity,
      issues: report.issues,
      advisoryScore: report.advisoryScore,
      hasCustomSeoTitle: Boolean(prod.seoTitle?.trim()),
      hasCustomMetaDescription: Boolean(prod.seoMetaDescription?.trim()),
      hasFocusKeyword: Boolean(prod.focusKeyword?.trim()),
      hasOgImage: Boolean(prod.ogImageUrl || prod.imageUrl),
      noIndex: Boolean(prod.noIndex),
      hasAeoAnswer: Boolean(prod.aeoDirectAnswer?.trim()),
      faqCount: validFaqCount,
      specCount,
    });
  }

  let categoriesMissingSeo = 0;
  for (const cat of categories) {
    const catIssues: string[] = [];
    let catScore = 100;
    if (!cat.seoMetaTitle?.trim()) {
      catIssues.push('Missing category SEO title override (uses template fallback)');
      catScore -= 15;
    }
    if (!cat.seoMetaDescription?.trim()) {
      catIssues.push('Missing category meta description');
      catScore -= 15;
    }
    if (!cat.shortDescription?.trim()) {
      catIssues.push('Missing category short description');
      catScore -= 10;
    }
    if (catIssues.length > 0) categoriesMissingSeo += 1;

    // Preview template resolution cleanly
    applyProductSeoTemplate(settings.seo.defaultCategorySeoTemplate, { name: cat.name, category: cat.name });

    items.push({
      id: cat.id,
      entityType: 'CATEGORY',
      entityName: cat.name,
      slug: cat.slug,
      status: cat.status,
      severity: catScore < 75 ? 'MEDIUM' : 'INFO',
      issues: catIssues,
      advisoryScore: catScore,
      hasCustomSeoTitle: Boolean(cat.seoMetaTitle?.trim()),
      hasCustomMetaDescription: Boolean(cat.seoMetaDescription?.trim()),
      hasFocusKeyword: Boolean(cat.seoCanonicalSlug?.trim()),
      hasOgImage: Boolean(cat.imageUrl),
      noIndex: cat.status !== 'ACTIVE',
      hasAeoAnswer: Boolean(cat.shortDescription?.trim()),
      faqCount: 0,
      specCount: cat.productCount || 0,
    });
  }

  const activeCategories = categories.filter((c) => c.status === 'ACTIVE' && !c.isArchived);
  const activeRedirectsCount = redirects.filter((r) => r.isActive).length;

  return {
    totalPublishedProducts: publishedProducts.length,
    indexableProducts: indexableProducts.length,
    noIndexProducts: noIndexProducts.length,
    productsMissingSeoTitle,
    productsMissingMetaDesc,
    productsMissingAltText,
    productsMissingOgImage,
    productsWithAeoAnswer,
    productsWithFaqs,
    totalCategories: categories.length,
    activeCategories: activeCategories.length,
    categoriesMissingSeo,
    activeRedirectsCount,
    sitemapUrlCount: indexableProducts.length + activeCategories.length + 1,
    items: items.sort((a, b) => a.advisoryScore - b.advisoryScore),
  };
}

// ============================================================================
// HOMEPAGE SHOWCASE & SECTION BUILDER (PRODUCTS, SERVICES, STATIC IMAGE SLOTS)
// ============================================================================

const HOMEPAGE_SHOWCASE_SETTINGS_ID = 'homepage-product-showcase';

type RepairServicesLoader = () => Promise<any[]>;
let customRepairServicesLoader: RepairServicesLoader | null = null;

export function registerRepairServicesLoaderForShowcase(loader: RepairServicesLoader | null): void {
  customRepairServicesLoader = loader;
}

const VALID_SERVICE_PRICE_TYPES = new Set<HomepageServicePriceType>([
  'FIXED',
  'STARTING_FROM',
  'ON_INSPECTION',
  'CONTACT_FOR_PRICE',
]);

interface RawHomepageShowcaseState {
  version: 2;
  sections: HomepageShowcaseSectionRecord[];
  staticSlots: HomepageStaticSlotRecord[];
  updatedAt: string;
  updatedByName: string | null;
}

function normalizeHomepageShowcaseConfig(raw: any): HomepageShowcaseConfig {
  const defaults = DEFAULT_HOMEPAGE_SHOWCASE_CONFIG;
  const src = raw && typeof raw === 'object' ? raw : {};
  const maxItemsNum = Number(src.maxItems);
  const maxItems =
    Number.isFinite(maxItemsNum) && maxItemsNum >= 1
      ? Math.max(1, Math.min(48, Math.floor(maxItemsNum)))
      : defaults.maxItems;

  return {
    enabled: src.enabled !== undefined ? Boolean(src.enabled) : defaults.enabled,
    heading: sanitizeSafeText(src.heading, 120) || defaults.heading,
    subtitle:
      src.subtitle === null || src.subtitle === ''
        ? null
        : sanitizeOptionalText(src.subtitle, 280) ?? defaults.subtitle,
    maxItems,
    updatedAt: typeof src.updatedAt === 'string' && src.updatedAt ? src.updatedAt : defaults.updatedAt,
    updatedByName: sanitizeOptionalText(src.updatedByName, 120) ?? null,
  };
}

function normalizeHomepageShowcaseItemRecord(raw: any, index = 0): HomepageShowcaseItemRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const rawType = String(raw.itemType || '').trim().toUpperCase();
  const itemType: HomepageShowcaseItemType =
    rawType === 'EXISTING_PRODUCT'
      ? 'EXISTING_PRODUCT'
      : rawType === 'EXISTING_SERVICE'
      ? 'EXISTING_SERVICE'
      : 'MANUAL';

  const id = sanitizeSafeText(raw.id, 80) || uuidv4();
  const displayOrder =
    typeof raw.displayOrder === 'number' && Number.isFinite(raw.displayOrder)
      ? Math.max(1, Math.floor(raw.displayOrder))
      : index + 1;
  const isActive = raw.isActive !== undefined ? Boolean(raw.isActive) : true;
  const now = new Date().toISOString();
  const createdAt = typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : now;
  const updatedAt = typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now;

  if (itemType === 'EXISTING_PRODUCT') {
    const productId = sanitizeOptionalText(raw.productId, 80);
    if (!productId) return null;
    return {
      id,
      itemType: 'EXISTING_PRODUCT',
      productId,
      serviceId: null,
      itemKind: 'PRODUCT',
      displayOrder,
      isActive,
      title: null,
      imageUrl: null,
      shortDescription: null,
      price: null,
      originalPrice: null,
      priceType: null,
      category: null,
      brand: null,
      model: null,
      deviceType: null,
      estimatedTime: null,
      destinationUrl: null,
      linkedProductId: null,
      createdAt,
      updatedAt,
    };
  }

  if (itemType === 'EXISTING_SERVICE') {
    const serviceId = sanitizeOptionalText(raw.serviceId, 80);
    if (!serviceId) return null;
    const imageUrl = isValidShopImageUrl(raw.imageUrl) ? String(raw.imageUrl).trim() : null;
    return {
      id,
      itemType: 'EXISTING_SERVICE',
      productId: null,
      serviceId,
      itemKind: 'SERVICE',
      displayOrder,
      isActive,
      title: null,
      imageUrl,
      shortDescription: null,
      price: null,
      originalPrice: null,
      priceType: null,
      category: null,
      brand: null,
      model: null,
      deviceType: null,
      estimatedTime: null,
      destinationUrl: null,
      linkedProductId: null,
      createdAt,
      updatedAt,
    };
  }

  const title = sanitizeSafeText(raw.title, 160);
  if (!title) return null;

  const rawPrice = raw.price;
  let price: number | null = null;
  if (rawPrice !== null && rawPrice !== undefined && rawPrice !== '') {
    const parsedPrice = Number(rawPrice);
    if (Number.isFinite(parsedPrice) && parsedPrice > 0) {
      price = Math.round(parsedPrice * 100) / 100;
    }
  }

  const rawOrig = raw.originalPrice;
  let originalPrice: number | null = null;
  if (rawOrig !== null && rawOrig !== undefined && rawOrig !== '') {
    const parsedOrig = Number(rawOrig);
    if (Number.isFinite(parsedOrig) && parsedOrig > 0) {
      originalPrice = Math.round(parsedOrig * 100) / 100;
    }
  }

  const rawPriceType = String(raw.priceType || '').trim().toUpperCase() as HomepageServicePriceType;
  const priceType = VALID_SERVICE_PRICE_TYPES.has(rawPriceType) ? rawPriceType : null;
  const imageUrl = isValidShopImageUrl(raw.imageUrl) ? String(raw.imageUrl).trim() : null;
  const destinationUrl = sanitizeShopCtaUrl(raw.destinationUrl);
  const linkedProductId = sanitizeOptionalText(raw.linkedProductId, 80);
  const itemKind = String(raw.itemKind || '').trim().toUpperCase() === 'SERVICE' ? 'SERVICE' : 'PRODUCT';

  return {
    id,
    itemType: 'MANUAL',
    productId: null,
    serviceId: null,
    itemKind,
    displayOrder,
    isActive,
    title,
    imageUrl,
    shortDescription: sanitizeOptionalText(raw.shortDescription, 320),
    price,
    originalPrice,
    priceType,
    category: sanitizeOptionalText(raw.category, 80),
    brand: sanitizeOptionalText(raw.brand, 80),
    model: sanitizeOptionalText(raw.model, 120),
    deviceType: sanitizeOptionalText(raw.deviceType, 60),
    estimatedTime: sanitizeOptionalText(raw.estimatedTime, 80),
    destinationUrl,
    linkedProductId,
    createdAt,
    updatedAt,
  };
}

function normalizeHomepageShowcaseItemList(rawList: any): HomepageShowcaseItemRecord[] {
  if (!Array.isArray(rawList)) return [];
  const seenProductIds = new Set<string>();
  const seenServiceIds = new Set<string>();
  const normalized: HomepageShowcaseItemRecord[] = [];

  for (let i = 0; i < rawList.length; i++) {
    const record = normalizeHomepageShowcaseItemRecord(rawList[i], i);
    if (!record) continue;
    if (record.itemType === 'EXISTING_PRODUCT' && record.productId) {
      if (seenProductIds.has(record.productId)) continue;
      seenProductIds.add(record.productId);
    }
    if (record.itemType === 'EXISTING_SERVICE' && record.serviceId) {
      if (seenServiceIds.has(record.serviceId)) continue;
      seenServiceIds.add(record.serviceId);
    }
    normalized.push(record);
  }

  return normalized
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((item, idx) => ({ ...item, displayOrder: idx + 1 }));
}

function inferSectionContentSource(items: HomepageShowcaseItemRecord[], rawSource?: any): HomepageSectionSourceMode {
  const hasExisting = items.some((i) => i.itemType === 'EXISTING_PRODUCT' || i.itemType === 'EXISTING_SERVICE');
  const hasManual = items.some((i) => i.itemType === 'MANUAL');
  if (hasExisting && hasManual) return 'MIXED';
  if (hasExisting) return 'EXISTING';
  if (hasManual) return 'MANUAL';
  const upper = String(rawSource || '').trim().toUpperCase();
  if (upper === 'EXISTING' || upper === 'MANUAL' || upper === 'MIXED') {
    return upper as HomepageSectionSourceMode;
  }
  return 'MIXED';
}

function normalizeHomepageSectionRecord(raw: any, index = 0): HomepageShowcaseSectionRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeSafeText(raw.id, 80) || uuidv4();
  const title = sanitizeSafeText(raw.title || raw.heading, 120);
  if (!title) return null;

  const rawSectionType = String(raw.sectionType || '').trim().toUpperCase();
  const sectionType: HomepageSectionContentType =
    rawSectionType === 'SERVICES' ? 'SERVICES' : 'PRODUCTS';

  const rawLayout = String(raw.layout || '').trim().toUpperCase();
  const layout: HomepageSectionLayout =
    rawLayout === 'GRID' || rawLayout === 'NORMAL' ? 'GRID' : 'HORIZONTAL';

  const items = normalizeHomepageShowcaseItemList(raw.items).map((item) =>
    item.itemType === 'MANUAL'
      ? { ...item, itemKind: sectionType === 'SERVICES' ? 'SERVICE' : 'PRODUCT' as 'PRODUCT' | 'SERVICE' }
      : item
  );

  let maxItems: number | null = null;
  if (raw.maxItems !== null && raw.maxItems !== undefined && raw.maxItems !== '') {
    const parsedMax = Number(raw.maxItems);
    if (Number.isFinite(parsedMax) && parsedMax >= 1) {
      maxItems = Math.max(1, Math.min(48, Math.floor(parsedMax)));
    }
  }

  const displayOrder =
    typeof raw.displayOrder === 'number' && Number.isFinite(raw.displayOrder)
      ? Math.max(1, Math.floor(raw.displayOrder))
      : index + 1;
  const isActive = raw.isActive !== undefined ? Boolean(raw.isActive) : true;
  const isPublished = raw.isPublished !== undefined ? Boolean(raw.isPublished) : true;
  const now = new Date().toISOString();

  return {
    id,
    title,
    subtitle:
      raw.subtitle === null || raw.subtitle === ''
        ? null
        : sanitizeOptionalText(raw.subtitle, 280) ?? null,
    sectionType,
    layout,
    contentSource: inferSectionContentSource(items, raw.contentSource),
    displayOrder,
    maxItems,
    isActive,
    isPublished,
    ctaLabel: sanitizeOptionalText(raw.ctaLabel, 60),
    ctaUrl: sanitizeShopCtaUrl(raw.ctaUrl),
    items,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now,
  };
}

function normalizeHomepageStaticSlotRecord(raw: any, index = 0): HomepageStaticSlotRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = sanitizeSafeText(raw.id, 80) || uuidv4();
  const name = sanitizeSafeText(raw.name || raw.title || raw.heading, 120);
  const imageUrl = isValidShopImageUrl(raw.imageUrl) ? String(raw.imageUrl).trim() : '';
  if (!name || !imageUrl) return null;

  const mobileImageUrl = isValidShopImageUrl(raw.mobileImageUrl)
    ? String(raw.mobileImageUrl).trim()
    : null;
  const destinationUrl = sanitizeShopCtaUrl(raw.destinationUrl);
  const isExternalUrl = Boolean(destinationUrl && /^https?:\/\//i.test(destinationUrl));
  const displayOrder =
    typeof raw.displayOrder === 'number' && Number.isFinite(raw.displayOrder)
      ? Math.max(1, Math.floor(raw.displayOrder))
      : index + 1;
  const now = new Date().toISOString();

  return {
    id,
    name,
    heading: sanitizeOptionalText(raw.heading, 140),
    description: sanitizeOptionalText(raw.description, 320),
    imageUrl,
    mobileImageUrl,
    altText: sanitizeSafeText(raw.altText, 240) || name,
    destinationUrl,
    isExternalUrl,
    displayOrder,
    isActive: raw.isActive !== undefined ? Boolean(raw.isActive) : true,
    isPublished: raw.isPublished !== undefined ? Boolean(raw.isPublished) : true,
    createdAt: typeof raw.createdAt === 'string' && raw.createdAt ? raw.createdAt : now,
    updatedAt: typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : now,
  };
}

function migrateLegacyPayloadToState(
  rawConfig: any,
  rawItems: any,
  fallbackUpdatedAt?: string | null,
  fallbackUpdatedByName?: string | null
): RawHomepageShowcaseState {
  const cfg = normalizeHomepageShowcaseConfig({
    ...(rawConfig || {}),
    updatedAt: fallbackUpdatedAt || rawConfig?.updatedAt,
    updatedByName: fallbackUpdatedByName ?? rawConfig?.updatedByName ?? null,
  });
  const items = normalizeHomepageShowcaseItemList(rawItems);
  const hasExplicitLegacyData =
    Boolean(rawConfig && typeof rawConfig === 'object' && Object.keys(rawConfig).length > 0) ||
    items.length > 0;

  if (!hasExplicitLegacyData) {
    return {
      version: 2,
      sections: [],
      staticSlots: [],
      updatedAt: cfg.updatedAt,
      updatedByName: cfg.updatedByName ?? null,
    };
  }

  const now = cfg.updatedAt || new Date().toISOString();
  const legacySection: HomepageShowcaseSectionRecord = {
    id: 'default-products-showcase',
    title: cfg.heading || DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.heading,
    subtitle: cfg.subtitle ?? DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.subtitle,
    sectionType: 'PRODUCTS',
    layout: 'HORIZONTAL',
    contentSource: inferSectionContentSource(items),
    displayOrder: 1,
    maxItems: cfg.maxItems || 12,
    isActive: cfg.enabled,
    isPublished: cfg.enabled,
    ctaLabel: null,
    ctaUrl: null,
    items,
    createdAt: now,
    updatedAt: now,
  };

  return {
    version: 2,
    sections: [legacySection],
    staticSlots: [],
    updatedAt: cfg.updatedAt,
    updatedByName: cfg.updatedByName ?? null,
  };
}

function normalizeRawHomepageShowcaseFromRow(
  storeJson: any,
  sectionsJson: any,
  rowUpdatedAt?: string | null,
  rowUpdatedByName?: string | null
): RawHomepageShowcaseState {
  if (sectionsJson && typeof sectionsJson === 'object' && !Array.isArray(sectionsJson)) {
    const rawSections = Array.isArray(sectionsJson.sections) ? sectionsJson.sections : [];
    const rawSlots = Array.isArray(sectionsJson.staticSlots) ? sectionsJson.staticSlots : [];
    const sections = rawSections
      .map((s: any, idx: number) => normalizeHomepageSectionRecord(s, idx))
      .filter((s): s is HomepageShowcaseSectionRecord => Boolean(s))
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((s, idx) => ({ ...s, displayOrder: idx + 1 }));
    const staticSlots = rawSlots
      .map((slot: any, idx: number) => normalizeHomepageStaticSlotRecord(slot, idx))
      .filter((slot): slot is HomepageStaticSlotRecord => Boolean(slot))
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((slot, idx) => ({ ...slot, displayOrder: idx + 1 }));

    const updatedAt =
      (typeof rowUpdatedAt === 'string' && rowUpdatedAt) ||
      (typeof storeJson?.updatedAt === 'string' && storeJson.updatedAt) ||
      DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.updatedAt;
    const updatedByName =
      sanitizeOptionalText(rowUpdatedByName ?? storeJson?.updatedByName, 120) ?? null;

    return {
      version: 2,
      sections,
      staticSlots,
      updatedAt,
      updatedByName,
    };
  }

  return migrateLegacyPayloadToState(storeJson, sectionsJson, rowUpdatedAt, rowUpdatedByName);
}

async function readRawHomepageShowcaseState(): Promise<RawHomepageShowcaseState> {
  await detectSchemaCapabilities();
  const snapshot = await hydrateSnapshotFromSupabase();
  let dbRow: any = null;

  if (shopSettingsTableSupported) {
    const { data, error } = await supabaseAdmin
      .from('ShopSettings')
      .select('*')
      .eq('id', HOMEPAGE_SHOWCASE_SETTINGS_ID)
      .maybeSingle();

    if (error) {
      if (isSchemaOrDevPermissionUnavailableError(error)) {
        shopSettingsTableSupported = false;
      } else {
        console.error('[HOMEPAGE SHOWCASE DB READ ERROR]', { code: error.code, message: error.message });
        throw Object.assign(new Error('Failed to load homepage showcase from database.'), {
          status: 503,
        });
      }
    } else if (data) {
      dbRow = data;
    }
  }

  if (dbRow) {
    return normalizeRawHomepageShowcaseFromRow(
      dbRow.storeJson,
      dbRow.homepageSectionsJson,
      dbRow.updatedAt,
      dbRow.updatedByName
    );
  }

  if (isLocalSnapshotEnabled() && snapshot.homepageShowcase) {
    const snap = snapshot.homepageShowcase;
    if (Array.isArray(snap.sections) || Array.isArray(snap.staticSlots)) {
      return normalizeRawHomepageShowcaseFromRow(
        { updatedAt: snap.updatedAt, updatedByName: snap.updatedByName },
        { version: 2, sections: snap.sections || [], staticSlots: snap.staticSlots || [] },
        snap.updatedAt,
        snap.updatedByName
      );
    }
    return migrateLegacyPayloadToState(snap.config, snap.items, snap.config?.updatedAt, snap.config?.updatedByName);
  }

  return {
    version: 2,
    sections: [],
    staticSlots: [],
    updatedAt: DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.updatedAt,
    updatedByName: null,
  };
}

async function persistHomepageShowcaseState(
  state: Pick<RawHomepageShowcaseState, 'sections' | 'staticSlots'>,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<RawHomepageShowcaseState> {
  await detectSchemaCapabilities();
  await hydrateSnapshotFromSupabase();

  const now = new Date().toISOString();
  const updatedByName = actor?.name || 'Admin';
  const nextSections = state.sections
    .slice()
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((section, idx) => ({
      ...section,
      displayOrder: idx + 1,
      contentSource: inferSectionContentSource(section.items, section.contentSource),
      items: section.items
        .slice()
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((item, itemIdx) => ({ ...item, displayOrder: itemIdx + 1 })),
    }));
  const nextStaticSlots = state.staticSlots
    .slice()
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .map((slot, idx) => ({
      ...slot,
      displayOrder: idx + 1,
    }));

  const legacyFirst = nextSections[0];
  const legacyConfig: HomepageShowcaseConfig = legacyFirst
    ? {
        enabled: legacyFirst.isActive && legacyFirst.isPublished,
        heading: legacyFirst.title,
        subtitle: legacyFirst.subtitle,
        maxItems: legacyFirst.maxItems || 12,
        updatedAt: now,
        updatedByName,
      }
    : {
        ...DEFAULT_HOMEPAGE_SHOWCASE_CONFIG,
        updatedAt: now,
        updatedByName,
      };

  const storeJson = {
    ...legacyConfig,
    version: 2,
  };
  const homepageSectionsJson = {
    version: 2,
    sections: nextSections,
    staticSlots: nextStaticSlots,
  };

  if (shopSettingsTableSupported) {
    const dbRow = {
      id: HOMEPAGE_SHOWCASE_SETTINGS_ID,
      storeJson,
      homepageSectionsJson,
      updatedById: actor?.id || null,
      updatedByName,
      updatedAt: now,
    };
    const { error } = await supabaseAdmin.from('ShopSettings').upsert([dbRow], { onConflict: 'id' });
    if (error) {
      console.error('[HOMEPAGE SHOWCASE UPSERT ERROR]', { code: error.code, message: error.message });
      throw Object.assign(new Error('Failed to save homepage showcase to database.'), {
        status: 503,
      });
    }
  } else if (!isLocalSnapshotEnabled()) {
    throw Object.assign(new Error('Homepage showcase database table is not available.'), {
      status: 503,
    });
  }

  if (isLocalSnapshotEnabled()) {
    memorySnapshot.homepageShowcase = {
      version: 2,
      config: legacyConfig,
      sections: nextSections,
      staticSlots: nextStaticSlots,
      updatedAt: now,
      updatedByName,
    };
    saveLocalSnapshot(memorySnapshot);
  }

  notifyShopSeoChanged();
  await broadcastServerChange('HomepageShowcase', 'UPDATE', HOMEPAGE_SHOWCASE_SETTINGS_ID, {
    sectionCount: nextSections.length,
    staticSlotCount: nextStaticSlots.length,
    updatedAt: now,
  });

  return {
    version: 2,
    sections: nextSections,
    staticSlots: nextStaticSlots,
    updatedAt: now,
    updatedByName,
  };
}

export async function listRepairServicesForShowcase(): Promise<HomepageShowcaseLinkedServiceSummary[]> {
  let rawParsedRows: any[] = [];

  if (customRepairServicesLoader) {
    try {
      rawParsedRows = await customRepairServicesLoader();
    } catch (err: any) {
      if (!isSchemaOrDevPermissionUnavailableError(err)) {
        console.error('[SHOWCASE CUSTOM SERVICE LOADER ERROR]', err?.message || err);
      }
      rawParsedRows = [];
    }
  } else {
    try {
      const { data, error } = await supabaseAdmin
        .from('RepairPrice')
        .select('*')
        .order('brand', { ascending: true })
        .order('model', { ascending: true });

      if (error) {
        if (!isSchemaOrDevPermissionUnavailableError(error)) {
          console.error('[SHOWCASE REPAIR SERVICE DB READ ERROR]', {
            code: error.code,
            message: error.message,
          });
        }
        return [];
      }
      rawParsedRows = (data || []).map((row: any) =>
        parseServiceItem(row, false, sanitizeServiceDescription)
      );
    } catch (err: any) {
      if (!isSchemaOrDevPermissionUnavailableError(err)) {
        console.error('[SHOWCASE REPAIR SERVICE EXCEPTION]', err?.message || err);
      }
      return [];
    }
  }

  if (!Array.isArray(rawParsedRows) || rawParsedRows.length === 0) {
    return [];
  }

  const normalizedServices = rawParsedRows
    .filter((item) => item && item.id)
    .map((item) => {
      const rawPriceType = String(item.priceType || 'FIXED').toUpperCase() as HomepageServicePriceType;
      const priceType: HomepageServicePriceType = VALID_SERVICE_PRICE_TYPES.has(rawPriceType)
        ? rawPriceType
        : 'FIXED';
      const status: 'ACTIVE' | 'INACTIVE' =
        String(item.status || 'ACTIVE').toUpperCase() === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';

      return {
        id: String(item.id),
        brand: String(item.brand || '').trim(),
        model: String(item.model || '').trim(),
        variant: item.variant ? String(item.variant).trim() : null,
        deviceType: item.deviceType ? String(item.deviceType).trim() : 'Smartphone',
        category: String(item.category || 'General').trim(),
        problem: item.problem ? String(item.problem).trim() : null,
        serviceName: String(item.serviceName || item.problem || item.category || 'Repair Service').trim(),
        description: item.description ? String(item.description).trim() : null,
        price: Number.isFinite(Number(item.price)) ? Number(item.price) : 0,
        originalPrice:
          item.originalPrice !== null && item.originalPrice !== undefined && Number(item.originalPrice) > 0
            ? Number(item.originalPrice)
            : null,
        priceType,
        status,
        estimatedTime: item.estimatedTime ? String(item.estimatedTime).trim() : null,
        warrantyDays:
          item.warrantyDays !== null && item.warrantyDays !== undefined && Number.isFinite(Number(item.warrantyDays))
            ? Number(item.warrantyDays)
            : null,
      };
    });

  const { serviceIdToSlug } = buildSlugMap(normalizedServices);

  return normalizedServices.map((service) => {
    const slug = serviceIdToSlug.get(service.id) || '';
    return {
      ...service,
      slug,
      destinationUrl: slug ? `/services/${slug}` : '/services',
    };
  });
}

function getShowcaseProductImage(product: ShopProductRecord): string | null {
  const mainGalleryUrl = product.galleryImages?.find((g) => g.isMain)?.url;
  const firstGalleryUrl = product.galleryImages?.[0]?.url;
  const candidate = (product.imageUrl || mainGalleryUrl || firstGalleryUrl || '').trim();
  return candidate && isValidShopImageUrl(candidate) ? candidate : null;
}

function resolveShowcaseItemForConsumer(
  item: HomepageShowcaseItemRecord,
  productMap: Map<string, ShopProductRecord>,
  serviceMap: Map<string, HomepageShowcaseLinkedServiceSummary>,
  isPublic: boolean
): HomepageShowcaseResolvedItem {
  if (item.itemType === 'EXISTING_PRODUCT') {
    const product = item.productId ? productMap.get(item.productId) || null : null;
    if (!product) {
      return {
        id: item.id,
        itemType: 'EXISTING_PRODUCT',
        itemKind: 'PRODUCT',
        displayOrder: item.displayOrder,
        isActive: item.isActive,
        productId: item.productId || null,
        serviceId: null,
        sourceStatus: 'MISSING',
        isSourceAvailable: false,
        product: null,
        linkedProduct: null,
        service: null,
        title: 'Unavailable Catalog Product',
        shortDescription: null,
        imageUrl: null,
        category: null,
        brand: null,
        model: null,
        deviceType: null,
        price: null,
        originalPrice: null,
        priceType: null,
        priceLabel: null,
        estimatedTime: null,
        showPrice: false,
        availabilityStatus: null,
        availabilityLabel: null,
        destinationUrl: null,
        isExternalUrl: false,
        linkedProductId: null,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
    }

    const isPublished = product.status === 'PUBLISHED';
    const effectivePrice = getPublicShopProductEffectivePrice(product);
    const showPrice = Boolean(product.showPublicPrice && effectivePrice !== null && effectivePrice > 0);
    const basePrice = Number(product.price ?? 0);
    const discountPrice =
      product.discountPrice !== null && product.discountPrice !== undefined
        ? Number(product.discountPrice)
        : null;
    const hasOriginalStrikethrough =
      showPrice &&
      discountPrice !== null &&
      Number.isFinite(discountPrice) &&
      discountPrice > 0 &&
      discountPrice < basePrice;
    const availability = resolveShopProductAvailability(product);
    const destinationUrl = `/shop/${product.slug || product.id}`;

    const publicSafeProduct: ShopProductRecord | null = isPublic
      ? {
          id: product.id,
          name: product.name,
          slug: product.slug,
          sku: product.sku || null,
          categoryId: product.categoryId || null,
          category: product.category,
          brand: product.brand || null,
          model: product.model || null,
          shortDescription: product.shortDescription || null,
          fullDescription: null,
          description: product.shortDescription || product.description || null,
          price: showPrice ? basePrice : 0,
          discountPrice: hasOriginalStrikethrough ? discountPrice : null,
          priceLabel: showPrice ? null : product.priceLabel || null,
          showPublicPrice: Boolean(product.showPublicPrice),
          availabilityStatus: product.availabilityStatus,
          stockQuantity: product.stockQuantity,
          trackStock: product.trackStock,
          imageUrl: getShowcaseProductImage(product),
          galleryImages: [],
          specifications: product.specifications || { items: [] },
          status: product.status,
          isFeatured: product.isFeatured,
          isBestSeller: product.isBestSeller,
          rating: product.rating,
          createdAt: product.createdAt,
          updatedAt: product.updatedAt,
        }
      : product;

    return {
      id: item.id,
      itemType: 'EXISTING_PRODUCT',
      itemKind: 'PRODUCT',
      displayOrder: item.displayOrder,
      isActive: item.isActive,
      productId: product.id,
      serviceId: null,
      sourceStatus: product.status,
      isSourceAvailable: isPublished,
      product: publicSafeProduct,
      linkedProduct: null,
      service: null,
      title: product.name,
      shortDescription: product.shortDescription || product.description || null,
      imageUrl: getShowcaseProductImage(product),
      category: product.category || null,
      brand: product.brand || null,
      model: product.model || null,
      deviceType: null,
      price: showPrice ? effectivePrice : null,
      originalPrice: hasOriginalStrikethrough ? basePrice : null,
      priceType: null,
      priceLabel: !showPrice ? product.priceLabel || null : null,
      estimatedTime: null,
      showPrice,
      availabilityStatus: availability.status,
      availabilityLabel: availability.label,
      destinationUrl,
      isExternalUrl: false,
      linkedProductId: null,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  }

  if (item.itemType === 'EXISTING_SERVICE') {
    const service = item.serviceId ? serviceMap.get(item.serviceId) || null : null;
    if (!service) {
      return {
        id: item.id,
        itemType: 'EXISTING_SERVICE',
        itemKind: 'SERVICE',
        displayOrder: item.displayOrder,
        isActive: item.isActive,
        productId: null,
        serviceId: item.serviceId || null,
        sourceStatus: 'MISSING',
        isSourceAvailable: false,
        product: null,
        linkedProduct: null,
        service: null,
        title: 'Unavailable Repair Service',
        shortDescription: null,
        imageUrl: item.imageUrl && isValidShopImageUrl(item.imageUrl) ? item.imageUrl : null,
        category: null,
        brand: null,
        model: null,
        deviceType: null,
        price: null,
        originalPrice: null,
        priceType: null,
        priceLabel: null,
        estimatedTime: null,
        showPrice: false,
        availabilityStatus: null,
        availabilityLabel: null,
        destinationUrl: null,
        isExternalUrl: false,
        linkedProductId: null,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
      };
    }

    const isServiceActive = service.status === 'ACTIVE';
    const hasNumericPrice =
      (service.priceType === 'FIXED' || service.priceType === 'STARTING_FROM') &&
      service.price > 0;
    const priceLabel =
      service.priceType === 'ON_INSPECTION'
        ? 'On Inspection'
        : service.priceType === 'CONTACT_FOR_PRICE'
        ? 'Contact for Price'
        : null;

    return {
      id: item.id,
      itemType: 'EXISTING_SERVICE',
      itemKind: 'SERVICE',
      displayOrder: item.displayOrder,
      isActive: item.isActive,
      productId: null,
      serviceId: service.id,
      sourceStatus: service.status,
      isSourceAvailable: isServiceActive,
      product: null,
      linkedProduct: null,
      service,
      title: service.serviceName,
      shortDescription: service.description || null,
      imageUrl: item.imageUrl && isValidShopImageUrl(item.imageUrl) ? item.imageUrl : null,
      category: service.category || null,
      brand: service.brand || null,
      model: service.model || null,
      deviceType: service.deviceType || 'Smartphone',
      price: hasNumericPrice ? service.price : null,
      originalPrice:
        hasNumericPrice && service.originalPrice && service.originalPrice > service.price
          ? service.originalPrice
          : null,
      priceType: service.priceType,
      priceLabel,
      estimatedTime: service.estimatedTime || null,
      showPrice: Boolean(hasNumericPrice || priceLabel),
      availabilityStatus: null,
      availabilityLabel: null,
      destinationUrl: service.destinationUrl,
      isExternalUrl: false,
      linkedProductId: null,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
    };
  }

  const linked = item.linkedProductId ? productMap.get(item.linkedProductId) || null : null;
  const linkedIsPublished = Boolean(linked && linked.status === 'PUBLISHED');
  const linkedSummary =
    linked && (!isPublic || linkedIsPublished)
      ? {
          id: linked.id,
          name: linked.name,
          slug: linked.slug,
          status: linked.status,
          category: linked.category,
          price: linked.price,
          discountPrice: linked.discountPrice ?? null,
          showPublicPrice: linked.showPublicPrice,
          imageUrl: getShowcaseProductImage(linked),
        }
      : null;

  const explicitUrl = sanitizeShopCtaUrl(item.destinationUrl);
  const resolvedUrl =
    explicitUrl || (linkedSummary ? `/shop/${linkedSummary.slug || linkedSummary.id}` : null);
  const isExternalUrl = Boolean(resolvedUrl && /^https?:\/\//i.test(resolvedUrl));
  const showNumericPrice =
    typeof item.price === 'number' && Number.isFinite(item.price) && item.price > 0;
  const priceType = item.priceType || (showNumericPrice ? 'FIXED' : null);
  const priceLabel =
    priceType === 'ON_INSPECTION'
      ? 'On Inspection'
      : priceType === 'CONTACT_FOR_PRICE'
      ? 'Contact for Price'
      : null;

  return {
    id: item.id,
    itemType: 'MANUAL',
    itemKind: item.itemKind || 'PRODUCT',
    displayOrder: item.displayOrder,
    isActive: item.isActive,
    productId: null,
    serviceId: null,
    sourceStatus: null,
    isSourceAvailable: true,
    product: null,
    linkedProduct: linkedSummary,
    service: null,
    title: item.title || 'Showcase Item',
    shortDescription: item.shortDescription || null,
    imageUrl: item.imageUrl && isValidShopImageUrl(item.imageUrl) ? item.imageUrl : null,
    category: item.category || null,
    brand: item.brand || null,
    model: item.model || null,
    deviceType: item.deviceType || null,
    price: showNumericPrice ? item.price! : null,
    originalPrice:
      showNumericPrice && item.originalPrice && item.originalPrice > (item.price || 0)
        ? item.originalPrice
        : null,
    priceType,
    priceLabel,
    estimatedTime: item.estimatedTime || null,
    showPrice: Boolean(showNumericPrice || priceLabel),
    availabilityStatus: null,
    availabilityLabel: null,
    destinationUrl: resolvedUrl,
    isExternalUrl,
    linkedProductId: item.linkedProductId || null,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

function buildSectionCounts(items: HomepageShowcaseResolvedItem[]): HomepageShowcaseSectionCounts {
  return {
    total: items.length,
    active: items.filter((item) => item.isActive).length,
    existingProducts: items.filter((item) => item.itemType === 'EXISTING_PRODUCT').length,
    existingServices: items.filter((item) => item.itemType === 'EXISTING_SERVICE').length,
    manualItems: items.filter((item) => item.itemType === 'MANUAL').length,
    unavailableSource: items.filter(
      (item) =>
        (item.itemType === 'EXISTING_PRODUCT' || item.itemType === 'EXISTING_SERVICE') &&
        !item.isSourceAvailable
    ).length,
  };
}

function resolveSectionForAdmin(
  section: HomepageShowcaseSectionRecord,
  productMap: Map<string, ShopProductRecord>,
  serviceMap: Map<string, HomepageShowcaseLinkedServiceSummary>
): HomepageShowcaseResolvedSection {
  const items = section.items.map((item) =>
    resolveShowcaseItemForConsumer(item, productMap, serviceMap, false)
  );
  return {
    ...section,
    items,
    counts: buildSectionCounts(items),
  };
}

function buildAdminPayloadFromState(
  rawState: RawHomepageShowcaseState,
  products: ShopProductRecord[],
  services: HomepageShowcaseLinkedServiceSummary[]
): HomepageShowcaseAdminPayload {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const serviceMap = new Map(services.map((s) => [s.id, s]));

  const sections = rawState.sections.map((section) =>
    resolveSectionForAdmin(section, productMap, serviceMap)
  );

  const firstSection = sections[0];
  const config: HomepageShowcaseConfig = firstSection
    ? {
        enabled: firstSection.isActive && firstSection.isPublished,
        heading: firstSection.title,
        subtitle: firstSection.subtitle,
        maxItems: firstSection.maxItems || 12,
        updatedAt: rawState.updatedAt,
        updatedByName: rawState.updatedByName,
      }
    : {
        ...DEFAULT_HOMEPAGE_SHOWCASE_CONFIG,
        updatedAt: rawState.updatedAt,
        updatedByName: rawState.updatedByName,
      };

  const flattenedItems = sections.flatMap((s) => s.items);
  const firstItems = firstSection?.items || [];

  return {
    config,
    items: firstItems,
    sections,
    staticSlots: rawState.staticSlots,
    updatedAt: rawState.updatedAt,
    updatedByName: rawState.updatedByName,
    counts: {
      total: flattenedItems.length,
      active: flattenedItems.filter((i) => i.isActive).length,
      existingProducts: flattenedItems.filter((i) => i.itemType === 'EXISTING_PRODUCT').length,
      existingServices: flattenedItems.filter((i) => i.itemType === 'EXISTING_SERVICE').length,
      manualItems: flattenedItems.filter((i) => i.itemType === 'MANUAL').length,
      unavailableSource: flattenedItems.filter(
        (i) =>
          (i.itemType === 'EXISTING_PRODUCT' || i.itemType === 'EXISTING_SERVICE') &&
          !i.isSourceAvailable
      ).length,
      totalSections: sections.length,
      activeSections: sections.filter((s) => s.isActive).length,
      publishedSections: sections.filter((s) => s.isActive && s.isPublished).length,
      productSections: sections.filter((s) => s.sectionType === 'PRODUCTS').length,
      serviceSections: sections.filter((s) => s.sectionType === 'SERVICES').length,
      staticSlots: rawState.staticSlots.length,
      activeStaticSlots: rawState.staticSlots.filter((s) => s.isActive).length,
      publishedStaticSlots: rawState.staticSlots.filter((s) => s.isActive && s.isPublished).length,
    },
  };
}

export async function getHomepageShowcaseAdmin(): Promise<HomepageShowcaseAdminPayload> {
  const [rawState, products, services] = await Promise.all([
    readRawHomepageShowcaseState(),
    listShopProducts(),
    listRepairServicesForShowcase(),
  ]);
  return buildAdminPayloadFromState(rawState, products, services);
}

export async function getHomepageShowcaseServiceCatalog(): Promise<
  HomepageShowcaseLinkedServiceSummary[]
> {
  return listRepairServicesForShowcase();
}

export async function getPublicHomepageProductShowcase(): Promise<HomepageShowcasePublicPayload> {
  const [rawState, products, services] = await Promise.all([
    readRawHomepageShowcaseState(),
    listShopProducts({ publicOnly: true }),
    listRepairServicesForShowcase(),
  ]);

  const publishedProductMap = new Map(products.map((p) => [p.id, p]));
  const activeServiceMap = new Map(
    services.filter((s) => s.status === 'ACTIVE').map((s) => [s.id, s])
  );

  const publicSections: HomepageShowcaseResolvedSection[] = rawState.sections
    .filter((section) => section.isActive && section.isPublished)
    .map((section) => {
      const resolvedItems = section.items
        .filter((item) => item.isActive)
        .map((item) =>
          resolveShowcaseItemForConsumer(item, publishedProductMap, activeServiceMap, true)
        )
        .filter((item) => {
          if (item.itemType === 'EXISTING_PRODUCT') {
            return item.isSourceAvailable && Boolean(item.product);
          }
          if (item.itemType === 'EXISTING_SERVICE') {
            return item.isSourceAvailable && Boolean(item.service);
          }
          return Boolean(item.title);
        });

      const cappedItems =
        section.maxItems && section.maxItems > 0
          ? resolvedItems.slice(0, section.maxItems)
          : resolvedItems;

      return {
        ...section,
        items: cappedItems,
        counts: buildSectionCounts(cappedItems),
      };
    })
    .filter((section) => section.items.length > 0);

  const publicStaticSlots = rawState.staticSlots
    .filter((slot) => slot.isActive && slot.isPublished && isValidShopImageUrl(slot.imageUrl))
    .sort((a, b) => a.displayOrder - b.displayOrder);

  const primaryProductSection =
    publicSections.find((s) => s.sectionType === 'PRODUCTS') || publicSections[0] || null;

  return {
    enabled: publicSections.length > 0 || publicStaticSlots.length > 0,
    heading: primaryProductSection?.title || DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.heading,
    subtitle:
      primaryProductSection?.subtitle ?? DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.subtitle,
    maxItems: primaryProductSection?.maxItems || DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.maxItems,
    items: primaryProductSection?.items || [],
    sections: publicSections,
    staticSlots: publicStaticSlots,
    updatedAt: rawState.updatedAt,
  };
}

function parseValidatedSectionInput(
  input: any,
  existing?: HomepageShowcaseSectionRecord
): {
  title: string;
  subtitle: string | null;
  sectionType: HomepageSectionContentType;
  layout: HomepageSectionLayout;
  contentSource: HomepageSectionSourceMode;
  maxItems: number | null;
  isActive: boolean;
  isPublished: boolean;
  ctaLabel: string | null;
  ctaUrl: string | null;
} {
  const title = sanitizeSafeText(
    input?.title !== undefined ? input.title : input?.heading !== undefined ? input.heading : existing?.title,
    120
  );
  if (!title || title.length < 2) {
    throw Object.assign(new Error('Section title must be at least 2 characters.'), { status: 400 });
  }

  const subtitle =
    input?.subtitle !== undefined
      ? sanitizeOptionalText(input.subtitle, 280)
      : existing?.subtitle ?? null;

  const rawType =
    input?.sectionType !== undefined
      ? String(input.sectionType).trim().toUpperCase()
      : existing?.sectionType || 'PRODUCTS';
  if (rawType !== 'PRODUCTS' && rawType !== 'SERVICES') {
    throw Object.assign(new Error('Section type must be PRODUCTS or SERVICES.'), { status: 400 });
  }

  const rawLayout =
    input?.layout !== undefined
      ? String(input.layout).trim().toUpperCase()
      : existing?.layout || 'HORIZONTAL';
  const layout: HomepageSectionLayout =
    rawLayout === 'GRID' || rawLayout === 'NORMAL'
      ? 'GRID'
      : rawLayout === 'HORIZONTAL'
      ? 'HORIZONTAL'
      : (() => {
          throw Object.assign(new Error('Section layout must be HORIZONTAL or GRID.'), { status: 400 });
        })();

  let maxItems: number | null = existing?.maxItems ?? 12;
  if (input?.maxItems !== undefined) {
    if (input.maxItems === null || input.maxItems === '') {
      maxItems = null;
    } else {
      const parsed = Number(input.maxItems);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 48) {
        throw Object.assign(new Error('Maximum items must be between 1 and 48 (or left empty for unlimited).'), {
          status: 400,
        });
      }
      maxItems = Math.floor(parsed);
    }
  }

  let ctaUrl: string | null = existing?.ctaUrl ?? null;
  if (input?.ctaUrl !== undefined) {
    const rawCta = String(input.ctaUrl || '').trim();
    if (!rawCta) {
      ctaUrl = null;
    } else {
      const cleanCta = sanitizeShopCtaUrl(rawCta);
      if (!cleanCta) {
        throw Object.assign(new Error('CTA link must be a valid internal /path or http(s) URL.'), {
          status: 400,
        });
      }
      ctaUrl = cleanCta;
    }
  }

  const rawSource = String(input?.contentSource || existing?.contentSource || 'MIXED')
    .trim()
    .toUpperCase();
  const contentSource: HomepageSectionSourceMode =
    rawSource === 'EXISTING' || rawSource === 'MANUAL' ? (rawSource as HomepageSectionSourceMode) : 'MIXED';

  return {
    title,
    subtitle,
    sectionType: rawType as HomepageSectionContentType,
    layout,
    contentSource,
    maxItems,
    isActive: input?.isActive !== undefined ? Boolean(input.isActive) : existing?.isActive ?? true,
    isPublished:
      input?.isPublished !== undefined ? Boolean(input.isPublished) : existing?.isPublished ?? true,
    ctaLabel:
      input?.ctaLabel !== undefined
        ? sanitizeOptionalText(input.ctaLabel, 60)
        : existing?.ctaLabel ?? null,
    ctaUrl,
  };
}

export async function createHomepageShowcaseSection(
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<{ payload: HomepageShowcaseAdminPayload; sectionId: string }> {
  const current = await readRawHomepageShowcaseState();
  const fields = parseValidatedSectionInput(input);
  const now = new Date().toISOString();
  const sectionId = uuidv4();

  const newSection: HomepageShowcaseSectionRecord = {
    id: sectionId,
    ...fields,
    displayOrder: current.sections.length + 1,
    items: [],
    createdAt: now,
    updatedAt: now,
  };

  await persistHomepageShowcaseState(
    {
      sections: [...current.sections, newSection],
      staticSlots: current.staticSlots,
    },
    actor
  );

  return {
    payload: await getHomepageShowcaseAdmin(),
    sectionId,
  };
}

export async function updateHomepageShowcaseSection(
  sectionId: string,
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const current = await readRawHomepageShowcaseState();
  const idx = current.sections.findIndex((s) => s.id === sectionId);
  if (idx === -1) {
    throw Object.assign(new Error('Homepage showcase section not found.'), { status: 404 });
  }

  const existing = current.sections[idx];
  const fields = parseValidatedSectionInput(input, existing);
  const nextSections = [...current.sections];
  nextSections[idx] = {
    ...existing,
    ...fields,
    contentSource: inferSectionContentSource(existing.items, fields.contentSource),
    updatedAt: new Date().toISOString(),
  };

  await persistHomepageShowcaseState(
    { sections: nextSections, staticSlots: current.staticSlots },
    actor
  );
  return getHomepageShowcaseAdmin();
}

export async function duplicateHomepageShowcaseSection(
  sectionId: string,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<{ payload: HomepageShowcaseAdminPayload; sectionId: string }> {
  const current = await readRawHomepageShowcaseState();
  const source = current.sections.find((s) => s.id === sectionId);
  if (!source) {
    throw Object.assign(new Error('Homepage showcase section not found.'), { status: 404 });
  }

  const now = new Date().toISOString();
  const duplicatedId = uuidv4();
  const copyTitle = sanitizeSafeText(`${source.title} (Copy)`, 120) || 'Section Copy';

  const clonedItems: HomepageShowcaseItemRecord[] = source.items.map((item, idx) => ({
    ...item,
    id: uuidv4(),
    displayOrder: idx + 1,
    createdAt: now,
    updatedAt: now,
  }));

  const clonedSection: HomepageShowcaseSectionRecord = {
    ...source,
    id: duplicatedId,
    title: copyTitle,
    displayOrder: current.sections.length + 1,
    isPublished: false,
    items: clonedItems,
    createdAt: now,
    updatedAt: now,
  };

  await persistHomepageShowcaseState(
    { sections: [...current.sections, clonedSection], staticSlots: current.staticSlots },
    actor
  );

  return {
    payload: await getHomepageShowcaseAdmin(),
    sectionId: duplicatedId,
  };
}

export async function reorderHomepageShowcaseSections(
  orderedIds: string[],
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const current = await readRawHomepageShowcaseState();
  const cleanOrdered = Array.isArray(orderedIds)
    ? orderedIds.map((id) => sanitizeSafeText(id, 80)).filter(Boolean)
    : [];

  const byId = new Map(current.sections.map((s) => [s.id, s]));
  const reordered: HomepageShowcaseSectionRecord[] = [];
  const seen = new Set<string>();

  for (const id of cleanOrdered) {
    const found = byId.get(id);
    if (found && !seen.has(id)) {
      reordered.push(found);
      seen.add(id);
    }
  }
  for (const section of current.sections) {
    if (!seen.has(section.id)) {
      reordered.push(section);
    }
  }

  const now = new Date().toISOString();
  const numbered = reordered.map((section, idx) => ({
    ...section,
    displayOrder: idx + 1,
    updatedAt: now,
  }));

  await persistHomepageShowcaseState(
    { sections: numbered, staticSlots: current.staticSlots },
    actor
  );
  return getHomepageShowcaseAdmin();
}

export async function deleteHomepageShowcaseSection(
  sectionId: string,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const current = await readRawHomepageShowcaseState();
  const exists = current.sections.some((s) => s.id === sectionId);
  if (!exists) {
    throw Object.assign(new Error('Homepage showcase section not found.'), { status: 404 });
  }

  const remaining = current.sections
    .filter((s) => s.id !== sectionId)
    .map((s, idx) => ({ ...s, displayOrder: idx + 1 }));

  await persistHomepageShowcaseState(
    { sections: remaining, staticSlots: current.staticSlots },
    actor
  );
  return getHomepageShowcaseAdmin();
}

function parseValidatedManualShowcaseInput(
  input: any,
  productMap: Map<string, ShopProductRecord>,
  sectionType: HomepageSectionContentType
): {
  itemKind: 'PRODUCT' | 'SERVICE';
  title: string;
  imageUrl: string | null;
  shortDescription: string | null;
  price: number | null;
  originalPrice: number | null;
  priceType: HomepageServicePriceType | null;
  category: string | null;
  brand: string | null;
  model: string | null;
  deviceType: string | null;
  estimatedTime: string | null;
  destinationUrl: string | null;
  linkedProductId: string | null;
  isActive: boolean;
} {
  const title = sanitizeSafeText(input?.title, 160);
  if (!title || title.length < 2) {
    throw Object.assign(new Error('Showcase item title must be at least 2 characters.'), {
      status: 400,
    });
  }

  const rawImage = typeof input?.imageUrl === 'string' ? input.imageUrl.trim() : '';
  let imageUrl: string | null = null;
  if (rawImage) {
    if (!isValidShopImageUrl(rawImage)) {
      throw Object.assign(
        new Error('Image URL must be a valid uploaded asset or safe HTTPS image link.'),
        { status: 400 }
      );
    }
    imageUrl = rawImage;
  }

  let price: number | null = null;
  if (input?.price !== undefined && input?.price !== null && input?.price !== '') {
    const parsedPrice = Number(input.price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      throw Object.assign(new Error('Price must be a valid non-negative number.'), { status: 400 });
    }
    if (parsedPrice > 0) {
      price = Math.round(parsedPrice * 100) / 100;
    }
  }

  let originalPrice: number | null = null;
  if (input?.originalPrice !== undefined && input?.originalPrice !== null && input?.originalPrice !== '') {
    const parsedOrig = Number(input.originalPrice);
    if (!Number.isFinite(parsedOrig) || parsedOrig < 0) {
      throw Object.assign(new Error('Original price must be a valid non-negative number.'), {
        status: 400,
      });
    }
    if (parsedOrig > 0) {
      originalPrice = Math.round(parsedOrig * 100) / 100;
    }
  }

  const rawPriceType = String(input?.priceType || '').trim().toUpperCase() as HomepageServicePriceType;
  const priceType = VALID_SERVICE_PRICE_TYPES.has(rawPriceType) ? rawPriceType : null;

  const rawDest = typeof input?.destinationUrl === 'string' ? input.destinationUrl.trim() : '';
  let destinationUrl: string | null = null;
  if (rawDest) {
    destinationUrl = sanitizeShopCtaUrl(rawDest);
    if (!destinationUrl) {
      throw Object.assign(
        new Error('Destination URL must be an internal /path or valid http(s) URL.'),
        { status: 400 }
      );
    }
  }

  const linkedProductId = sanitizeOptionalText(input?.linkedProductId, 80);
  if (linkedProductId && !productMap.has(linkedProductId)) {
    throw Object.assign(new Error('Selected linked Shop product does not exist.'), { status: 400 });
  }

  return {
    itemKind: sectionType === 'SERVICES' ? 'SERVICE' : 'PRODUCT',
    title,
    imageUrl,
    shortDescription: sanitizeOptionalText(input?.shortDescription, 320),
    price,
    originalPrice,
    priceType,
    category: sanitizeOptionalText(input?.category, 80),
    brand: sanitizeOptionalText(input?.brand, 80),
    model: sanitizeOptionalText(input?.model, 120),
    deviceType: sanitizeOptionalText(input?.deviceType, 60),
    estimatedTime: sanitizeOptionalText(input?.estimatedTime, 80),
    destinationUrl,
    linkedProductId,
    isActive: input?.isActive !== undefined ? Boolean(input.isActive) : true,
  };
}

export async function addItemsToHomepageShowcaseSection(
  sectionId: string,
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<{ payload: HomepageShowcaseAdminPayload; addedCount: number; skippedDuplicates: number }> {
  const [current, products, services] = await Promise.all([
    readRawHomepageShowcaseState(),
    listShopProducts(),
    listRepairServicesForShowcase(),
  ]);

  const sectionIdx = current.sections.findIndex((s) => s.id === sectionId);
  if (sectionIdx === -1) {
    throw Object.assign(new Error('Homepage showcase section not found.'), { status: 404 });
  }

  const section = current.sections[sectionIdx];
  const productMap = new Map(products.map((p) => [p.id, p]));
  const serviceMap = new Map(services.map((s) => [s.id, s]));
  const now = new Date().toISOString();
  const nextItems = [...section.items];
  const rawType = String(input?.itemType || '').trim().toUpperCase();

  if (
    rawType === 'EXISTING_PRODUCT' ||
    Array.isArray(input?.productIds) ||
    Boolean(input?.productId)
  ) {
    const requestedIds: string[] = Array.from(
      new Set(
        (Array.isArray(input?.productIds)
          ? input.productIds
          : input?.productId
          ? [input.productId]
          : []
        )
          .map((id: any) => sanitizeSafeText(id, 80))
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      )
    );

    if (requestedIds.length === 0) {
      throw Object.assign(new Error('Select at least one Shop product to add.'), { status: 400 });
    }

    const existingProductIds = new Set(
      nextItems
        .filter((item) => item.itemType === 'EXISTING_PRODUCT' && item.productId)
        .map((item) => item.productId as string)
    );

    let addedCount = 0;
    let skippedDuplicates = 0;

    for (const productId of requestedIds) {
      if (!productMap.has(productId)) {
        throw Object.assign(new Error(`Product (${productId}) was not found in the Shop catalog.`), {
          status: 404,
        });
      }
      if (existingProductIds.has(productId)) {
        skippedDuplicates += 1;
        continue;
      }
      existingProductIds.add(productId);
      nextItems.push({
        id: uuidv4(),
        itemType: 'EXISTING_PRODUCT',
        productId,
        serviceId: null,
        itemKind: 'PRODUCT',
        displayOrder: nextItems.length + 1,
        isActive: input?.isActive !== undefined ? Boolean(input.isActive) : true,
        title: null,
        imageUrl: null,
        shortDescription: null,
        price: null,
        originalPrice: null,
        priceType: null,
        category: null,
        brand: null,
        model: null,
        deviceType: null,
        estimatedTime: null,
        destinationUrl: null,
        linkedProductId: null,
        createdAt: now,
        updatedAt: now,
      });
      addedCount += 1;
    }

    if (addedCount === 0 && skippedDuplicates > 0) {
      throw Object.assign(new Error('Selected product(s) are already in this section.'), {
        status: 409,
      });
    }

    const nextSections = [...current.sections];
    nextSections[sectionIdx] = {
      ...section,
      items: nextItems,
      updatedAt: now,
    };

    await persistHomepageShowcaseState(
      { sections: nextSections, staticSlots: current.staticSlots },
      actor
    );
    return { payload: await getHomepageShowcaseAdmin(), addedCount, skippedDuplicates };
  }

  if (
    rawType === 'EXISTING_SERVICE' ||
    Array.isArray(input?.serviceIds) ||
    Boolean(input?.serviceId)
  ) {
    const requestedIds: string[] = Array.from(
      new Set(
        (Array.isArray(input?.serviceIds)
          ? input.serviceIds
          : input?.serviceId
          ? [input.serviceId]
          : []
        )
          .map((id: any) => sanitizeSafeText(id, 80))
          .filter((id): id is string => typeof id === 'string' && id.length > 0)
      )
    );

    if (requestedIds.length === 0) {
      throw Object.assign(new Error('Select at least one repair service to add.'), { status: 400 });
    }

    const existingServiceIds = new Set(
      nextItems
        .filter((item) => item.itemType === 'EXISTING_SERVICE' && item.serviceId)
        .map((item) => item.serviceId as string)
    );

    let addedCount = 0;
    let skippedDuplicates = 0;

    for (const serviceId of requestedIds) {
      if (!serviceMap.has(serviceId)) {
        throw Object.assign(
          new Error(`Repair service (${serviceId}) was not found in the repair price catalog.`),
          { status: 404 }
        );
      }
      if (existingServiceIds.has(serviceId)) {
        skippedDuplicates += 1;
        continue;
      }
      existingServiceIds.add(serviceId);
      const customImageUrl =
        typeof input?.imageUrl === 'string' && isValidShopImageUrl(input.imageUrl.trim())
          ? input.imageUrl.trim()
          : null;

      nextItems.push({
        id: uuidv4(),
        itemType: 'EXISTING_SERVICE',
        productId: null,
        serviceId,
        itemKind: 'SERVICE',
        displayOrder: nextItems.length + 1,
        isActive: input?.isActive !== undefined ? Boolean(input.isActive) : true,
        title: null,
        imageUrl: customImageUrl,
        shortDescription: null,
        price: null,
        originalPrice: null,
        priceType: null,
        category: null,
        brand: null,
        model: null,
        deviceType: null,
        estimatedTime: null,
        destinationUrl: null,
        linkedProductId: null,
        createdAt: now,
        updatedAt: now,
      });
      addedCount += 1;
    }

    if (addedCount === 0 && skippedDuplicates > 0) {
      throw Object.assign(new Error('Selected repair service(s) are already in this section.'), {
        status: 409,
      });
    }

    const nextSections = [...current.sections];
    nextSections[sectionIdx] = {
      ...section,
      items: nextItems,
      updatedAt: now,
    };

    await persistHomepageShowcaseState(
      { sections: nextSections, staticSlots: current.staticSlots },
      actor
    );
    return { payload: await getHomepageShowcaseAdmin(), addedCount, skippedDuplicates };
  }

  const manualFields = parseValidatedManualShowcaseInput(input, productMap, section.sectionType);
  nextItems.push({
    id: uuidv4(),
    itemType: 'MANUAL',
    productId: null,
    serviceId: null,
    displayOrder: nextItems.length + 1,
    createdAt: now,
    updatedAt: now,
    ...manualFields,
  });

  const nextSections = [...current.sections];
  nextSections[sectionIdx] = {
    ...section,
    items: nextItems,
    updatedAt: now,
  };

  await persistHomepageShowcaseState(
    { sections: nextSections, staticSlots: current.staticSlots },
    actor
  );
  return { payload: await getHomepageShowcaseAdmin(), addedCount: 1, skippedDuplicates: 0 };
}

export async function updateItemInHomepageShowcaseSection(
  sectionId: string,
  itemId: string,
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const [current, products] = await Promise.all([
    readRawHomepageShowcaseState(),
    listShopProducts(),
  ]);

  const sectionIdx = current.sections.findIndex((s) => s.id === sectionId);
  if (sectionIdx === -1) {
    throw Object.assign(new Error('Homepage showcase section not found.'), { status: 404 });
  }

  const section = current.sections[sectionIdx];
  const itemIdx = section.items.findIndex((item) => item.id === itemId);
  if (itemIdx === -1) {
    throw Object.assign(new Error('Homepage showcase item not found.'), { status: 404 });
  }

  const existing = section.items[itemIdx];
  const productMap = new Map(products.map((p) => [p.id, p]));
  const now = new Date().toISOString();
  const nextItems = [...section.items];

  if (existing.itemType === 'EXISTING_PRODUCT') {
    nextItems[itemIdx] = {
      ...existing,
      isActive: input?.isActive !== undefined ? Boolean(input.isActive) : existing.isActive,
      updatedAt: now,
    };
  } else if (existing.itemType === 'EXISTING_SERVICE') {
    let nextImageUrl = existing.imageUrl ?? null;
    if (input?.imageUrl !== undefined) {
      const rawImg = typeof input.imageUrl === 'string' ? input.imageUrl.trim() : '';
      if (!rawImg) {
        nextImageUrl = null;
      } else if (!isValidShopImageUrl(rawImg)) {
        throw Object.assign(
          new Error('Image URL must be a valid uploaded asset or safe HTTPS image link.'),
          { status: 400 }
        );
      } else {
        nextImageUrl = rawImg;
      }
    }
    nextItems[itemIdx] = {
      ...existing,
      imageUrl: nextImageUrl,
      isActive: input?.isActive !== undefined ? Boolean(input.isActive) : existing.isActive,
      updatedAt: now,
    };
  } else {
    const mergedInput = {
      title: input?.title !== undefined ? input.title : existing.title,
      imageUrl: input?.imageUrl !== undefined ? input.imageUrl : existing.imageUrl,
      shortDescription:
        input?.shortDescription !== undefined ? input.shortDescription : existing.shortDescription,
      price: input?.price !== undefined ? input.price : existing.price,
      originalPrice:
        input?.originalPrice !== undefined ? input.originalPrice : existing.originalPrice,
      priceType: input?.priceType !== undefined ? input.priceType : existing.priceType,
      category: input?.category !== undefined ? input.category : existing.category,
      brand: input?.brand !== undefined ? input.brand : existing.brand,
      model: input?.model !== undefined ? input.model : existing.model,
      deviceType: input?.deviceType !== undefined ? input.deviceType : existing.deviceType,
      estimatedTime:
        input?.estimatedTime !== undefined ? input.estimatedTime : existing.estimatedTime,
      destinationUrl:
        input?.destinationUrl !== undefined ? input.destinationUrl : existing.destinationUrl,
      linkedProductId:
        input?.linkedProductId !== undefined ? input.linkedProductId : existing.linkedProductId,
      isActive: input?.isActive !== undefined ? input.isActive : existing.isActive,
    };

    const manualFields = parseValidatedManualShowcaseInput(
      mergedInput,
      productMap,
      section.sectionType
    );
    nextItems[itemIdx] = {
      ...existing,
      ...manualFields,
      updatedAt: now,
    };
  }

  const nextSections = [...current.sections];
  nextSections[sectionIdx] = { ...section, items: nextItems, updatedAt: now };

  await persistHomepageShowcaseState(
    { sections: nextSections, staticSlots: current.staticSlots },
    actor
  );
  return getHomepageShowcaseAdmin();
}

export async function toggleItemStatusInHomepageShowcaseSection(
  sectionId: string,
  itemId: string,
  isActive: boolean | undefined,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const current = await readRawHomepageShowcaseState();
  const sectionIdx = current.sections.findIndex((s) => s.id === sectionId);
  if (sectionIdx === -1) {
    throw Object.assign(new Error('Homepage showcase section not found.'), { status: 404 });
  }
  const section = current.sections[sectionIdx];
  const itemIdx = section.items.findIndex((i) => i.id === itemId);
  if (itemIdx === -1) {
    throw Object.assign(new Error('Homepage showcase item not found.'), { status: 404 });
  }

  const now = new Date().toISOString();
  const nextItems = [...section.items];
  nextItems[itemIdx] = {
    ...nextItems[itemIdx],
    isActive: isActive !== undefined ? Boolean(isActive) : !nextItems[itemIdx].isActive,
    updatedAt: now,
  };

  const nextSections = [...current.sections];
  nextSections[sectionIdx] = { ...section, items: nextItems, updatedAt: now };

  await persistHomepageShowcaseState(
    { sections: nextSections, staticSlots: current.staticSlots },
    actor
  );
  return getHomepageShowcaseAdmin();
}

export async function reorderItemsInHomepageShowcaseSection(
  sectionId: string,
  orderedIds: string[],
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const current = await readRawHomepageShowcaseState();
  const sectionIdx = current.sections.findIndex((s) => s.id === sectionId);
  if (sectionIdx === -1) {
    throw Object.assign(new Error('Homepage showcase section not found.'), { status: 404 });
  }

  const section = current.sections[sectionIdx];
  const cleanOrdered = Array.isArray(orderedIds)
    ? orderedIds.map((id) => sanitizeSafeText(id, 80)).filter(Boolean)
    : [];
  const itemById = new Map(section.items.map((item) => [item.id, item]));
  const reordered: HomepageShowcaseItemRecord[] = [];
  const seen = new Set<string>();

  for (const id of cleanOrdered) {
    const found = itemById.get(id);
    if (found && !seen.has(id)) {
      reordered.push(found);
      seen.add(id);
    }
  }
  for (const item of section.items) {
    if (!seen.has(item.id)) {
      reordered.push(item);
    }
  }

  const now = new Date().toISOString();
  const numbered = reordered.map((item, idx) => ({
    ...item,
    displayOrder: idx + 1,
    updatedAt: now,
  }));

  const nextSections = [...current.sections];
  nextSections[sectionIdx] = { ...section, items: numbered, updatedAt: now };

  await persistHomepageShowcaseState(
    { sections: nextSections, staticSlots: current.staticSlots },
    actor
  );
  return getHomepageShowcaseAdmin();
}

export async function deleteItemFromHomepageShowcaseSection(
  sectionId: string,
  itemId: string,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const current = await readRawHomepageShowcaseState();
  const sectionIdx = current.sections.findIndex((s) => s.id === sectionId);
  if (sectionIdx === -1) {
    throw Object.assign(new Error('Homepage showcase section not found.'), { status: 404 });
  }

  const section = current.sections[sectionIdx];
  if (!section.items.some((item) => item.id === itemId)) {
    throw Object.assign(new Error('Homepage showcase item not found.'), { status: 404 });
  }

  const remaining = section.items
    .filter((item) => item.id !== itemId)
    .map((item, idx) => ({ ...item, displayOrder: idx + 1 }));

  const nextSections = [...current.sections];
  nextSections[sectionIdx] = {
    ...section,
    items: remaining,
    updatedAt: new Date().toISOString(),
  };

  await persistHomepageShowcaseState(
    { sections: nextSections, staticSlots: current.staticSlots },
    actor
  );
  return getHomepageShowcaseAdmin();
}

// ============================================================================
// HOMEPAGE STATIC IMAGE SLOTS
// ============================================================================

function parseValidatedStaticSlotInput(
  input: any,
  existing?: HomepageStaticSlotRecord
): {
  name: string;
  heading: string | null;
  description: string | null;
  imageUrl: string;
  mobileImageUrl: string | null;
  altText: string;
  destinationUrl: string | null;
  isExternalUrl: boolean;
  isActive: boolean;
  isPublished: boolean;
} {
  const name = sanitizeSafeText(
    input?.name !== undefined ? input.name : input?.title !== undefined ? input.title : existing?.name,
    120
  );
  if (!name || name.length < 2) {
    throw Object.assign(new Error('Static slot name must be at least 2 characters.'), {
      status: 400,
    });
  }

  const rawImage =
    input?.imageUrl !== undefined
      ? typeof input.imageUrl === 'string'
        ? input.imageUrl.trim()
        : ''
      : existing?.imageUrl || '';
  if (!rawImage || !isValidShopImageUrl(rawImage)) {
    throw Object.assign(
      new Error('Static image slot requires a valid uploaded image or HTTPS image URL.'),
      { status: 400 }
    );
  }

  let mobileImageUrl: string | null = existing?.mobileImageUrl ?? null;
  if (input?.mobileImageUrl !== undefined) {
    const rawMobile = typeof input.mobileImageUrl === 'string' ? input.mobileImageUrl.trim() : '';
    if (!rawMobile) {
      mobileImageUrl = null;
    } else if (!isValidShopImageUrl(rawMobile)) {
      throw Object.assign(
        new Error('Mobile image URL must be a valid uploaded asset or safe HTTPS image link.'),
        { status: 400 }
      );
    } else {
      mobileImageUrl = rawMobile;
    }
  }

  let destinationUrl: string | null = existing?.destinationUrl ?? null;
  if (input?.destinationUrl !== undefined) {
    const rawDest = typeof input.destinationUrl === 'string' ? input.destinationUrl.trim() : '';
    if (!rawDest) {
      destinationUrl = null;
    } else {
      destinationUrl = sanitizeShopCtaUrl(rawDest);
      if (!destinationUrl) {
        throw Object.assign(
          new Error('Destination URL must be an internal /path or valid http(s) URL.'),
          { status: 400 }
        );
      }
    }
  }

  const heading =
    input?.heading !== undefined
      ? sanitizeOptionalText(input.heading, 140)
      : existing?.heading ?? null;
  const description =
    input?.description !== undefined
      ? sanitizeOptionalText(input.description, 320)
      : existing?.description ?? null;
  const altText =
    sanitizeSafeText(input?.altText !== undefined ? input.altText : existing?.altText, 240) || name;

  return {
    name,
    heading,
    description,
    imageUrl: rawImage,
    mobileImageUrl,
    altText,
    destinationUrl,
    isExternalUrl: Boolean(destinationUrl && /^https?:\/\//i.test(destinationUrl)),
    isActive: input?.isActive !== undefined ? Boolean(input.isActive) : existing?.isActive ?? true,
    isPublished:
      input?.isPublished !== undefined ? Boolean(input.isPublished) : existing?.isPublished ?? true,
  };
}

export async function createHomepageStaticSlot(
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<{ payload: HomepageShowcaseAdminPayload; slotId: string }> {
  const current = await readRawHomepageShowcaseState();
  const fields = parseValidatedStaticSlotInput(input);
  const now = new Date().toISOString();
  const slotId = uuidv4();

  const created: HomepageStaticSlotRecord = {
    id: slotId,
    ...fields,
    displayOrder: current.staticSlots.length + 1,
    createdAt: now,
    updatedAt: now,
  };

  await persistHomepageShowcaseState(
    { sections: current.sections, staticSlots: [...current.staticSlots, created] },
    actor
  );

  return {
    payload: await getHomepageShowcaseAdmin(),
    slotId,
  };
}

export async function updateHomepageStaticSlot(
  slotId: string,
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const current = await readRawHomepageShowcaseState();
  const idx = current.staticSlots.findIndex((s) => s.id === slotId);
  if (idx === -1) {
    throw Object.assign(new Error('Static image slot not found.'), { status: 404 });
  }

  const existing = current.staticSlots[idx];
  const fields = parseValidatedStaticSlotInput(input, existing);
  const nextSlots = [...current.staticSlots];
  nextSlots[idx] = {
    ...existing,
    ...fields,
    updatedAt: new Date().toISOString(),
  };

  await persistHomepageShowcaseState(
    { sections: current.sections, staticSlots: nextSlots },
    actor
  );
  return getHomepageShowcaseAdmin();
}

export async function reorderHomepageStaticSlots(
  orderedIds: string[],
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const current = await readRawHomepageShowcaseState();
  const cleanOrdered = Array.isArray(orderedIds)
    ? orderedIds.map((id) => sanitizeSafeText(id, 80)).filter(Boolean)
    : [];

  const byId = new Map(current.staticSlots.map((s) => [s.id, s]));
  const reordered: HomepageStaticSlotRecord[] = [];
  const seen = new Set<string>();

  for (const id of cleanOrdered) {
    const found = byId.get(id);
    if (found && !seen.has(id)) {
      reordered.push(found);
      seen.add(id);
    }
  }
  for (const slot of current.staticSlots) {
    if (!seen.has(slot.id)) {
      reordered.push(slot);
    }
  }

  const now = new Date().toISOString();
  const numbered = reordered.map((slot, idx) => ({
    ...slot,
    displayOrder: idx + 1,
    updatedAt: now,
  }));

  await persistHomepageShowcaseState(
    { sections: current.sections, staticSlots: numbered },
    actor
  );
  return getHomepageShowcaseAdmin();
}

export async function deleteHomepageStaticSlot(
  slotId: string,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const current = await readRawHomepageShowcaseState();
  if (!current.staticSlots.some((s) => s.id === slotId)) {
    throw Object.assign(new Error('Static image slot not found.'), { status: 404 });
  }

  const remaining = current.staticSlots
    .filter((s) => s.id !== slotId)
    .map((s, idx) => ({ ...s, displayOrder: idx + 1 }));

  await persistHomepageShowcaseState(
    { sections: current.sections, staticSlots: remaining },
    actor
  );
  return getHomepageShowcaseAdmin();
}

// ============================================================================
// BACKWARDS-COMPATIBLE SINGLE-SECTION LEGACY SHOWCASE WRAPPERS
// ============================================================================

async function ensureDefaultPrimarySection(
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<string> {
  const current = await readRawHomepageShowcaseState();
  if (current.sections.length > 0) {
    return current.sections[0].id;
  }
  const { sectionId } = await createHomepageShowcaseSection(
    {
      title: DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.heading,
      subtitle: DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.subtitle,
      sectionType: 'PRODUCTS',
      layout: 'HORIZONTAL',
      maxItems: DEFAULT_HOMEPAGE_SHOWCASE_CONFIG.maxItems,
      isActive: true,
      isPublished: true,
    },
    actor
  );
  return sectionId;
}

export async function updateHomepageShowcaseConfig(
  input: Partial<HomepageShowcaseConfig>,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const sectionId = await ensureDefaultPrimarySection(actor);
  return updateHomepageShowcaseSection(
    sectionId,
    {
      title: input?.heading,
      subtitle: input?.subtitle,
      maxItems: input?.maxItems,
      isActive: input?.enabled,
      isPublished: input?.enabled,
    },
    actor
  );
}

export async function addHomepageShowcaseItems(
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<{ payload: HomepageShowcaseAdminPayload; addedCount: number; skippedDuplicates: number }> {
  const sectionId = await ensureDefaultPrimarySection(actor);
  return addItemsToHomepageShowcaseSection(sectionId, input, actor);
}

export async function updateHomepageShowcaseItem(
  id: string,
  input: any,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const current = await readRawHomepageShowcaseState();
  const owner = current.sections.find((s) => s.items.some((i) => i.id === id));
  if (!owner) {
    throw Object.assign(new Error('Homepage showcase item not found.'), { status: 404 });
  }
  return updateItemInHomepageShowcaseSection(owner.id, id, input, actor);
}

export async function toggleHomepageShowcaseItemStatus(
  id: string,
  isActive: boolean | undefined,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const current = await readRawHomepageShowcaseState();
  const owner = current.sections.find((s) => s.items.some((i) => i.id === id));
  if (!owner) {
    throw Object.assign(new Error('Homepage showcase item not found.'), { status: 404 });
  }
  return toggleItemStatusInHomepageShowcaseSection(owner.id, id, isActive, actor);
}

export async function reorderHomepageShowcaseItems(
  orderedIds: string[],
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const current = await readRawHomepageShowcaseState();
  if (current.sections.length === 0) {
    throw Object.assign(new Error('Homepage showcase section not found.'), { status: 404 });
  }
  return reorderItemsInHomepageShowcaseSection(current.sections[0].id, orderedIds, actor);
}

export async function deleteHomepageShowcaseItem(
  id: string,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<HomepageShowcaseAdminPayload> {
  const current = await readRawHomepageShowcaseState();
  const owner = current.sections.find((s) => s.items.some((i) => i.id === id));
  if (!owner) {
    throw Object.assign(new Error('Homepage showcase item not found.'), { status: 404 });
  }
  return deleteItemFromHomepageShowcaseSection(owner.id, id, actor);
}

async function pruneDeletedProductFromHomepageShowcase(
  deletedProductId: string,
  actor: { id?: string; email?: string; name?: string; role?: string }
): Promise<void> {
  const current = await readRawHomepageShowcaseState();
  let changed = false;
  const now = new Date().toISOString();

  const nextSections = current.sections.map((section) => {
    const cleanedItems = section.items
      .filter((item) => {
        if (item.itemType === 'EXISTING_PRODUCT' && item.productId === deletedProductId) {
          changed = true;
          return false;
        }
        return true;
      })
      .map((item) => {
        if (item.itemType === 'MANUAL' && item.linkedProductId === deletedProductId) {
          changed = true;
          return { ...item, linkedProductId: null, updatedAt: now };
        }
        return item;
      });
    return {
      ...section,
      items: cleanedItems.map((item, idx) => ({ ...item, displayOrder: idx + 1 })),
    };
  });

  if (changed) {
    await persistHomepageShowcaseState(
      { sections: nextSections, staticSlots: current.staticSlots },
      actor
    );
  }
}

