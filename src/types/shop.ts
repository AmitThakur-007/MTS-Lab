export type ShopDeviceNavKey =
  | 'all'
  | 'smartphones'
  | 'iphones'
  | 'android'
  | 'ipads'
  | 'tablets';

export type ShopProductStatus = 'DRAFT' | 'PUBLISHED' | 'UNPUBLISHED' | 'ARCHIVED';

export type ShopAvailabilityStatus =
  | 'IN_STOCK'
  | 'LIMITED_STOCK'
  | 'OUT_OF_STOCK'
  | 'ON_ORDER'
  | 'ENQUIRE';

export type ShopCategoryStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';

export interface ShopProductImage {
  id: string;
  mediaId?: string | null;
  url: string;
  altText: string;
  caption?: string;
  sortOrder: number;
  isMain: boolean;
}

export interface ShopProductSpecItem {
  id: string;
  name: string;
  value: string;
}

export interface ShopProductSpecifications {
  items: ShopProductSpecItem[];
  deviceCompatibility?: string;
  technicalDetails?: string;
  packageContents?: string;
  condition?: string;
  qualityGrade?: string;
  warrantyInfo?: string;
  notes?: string;
}

export interface ShopCategoryRecord {
  id: string;
  name: string;
  slug: string;
  imageUrl?: string | null;
  shortDescription?: string | null;
  displayOrder: number;
  status: ShopCategoryStatus;
  isArchived: boolean;
  seoMetaTitle?: string | null;
  seoMetaDescription?: string | null;
  seoCanonicalSlug?: string | null;
  productCount?: number;
  createdById?: string | null;
  updatedById?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShopProductFaqItem {
  id: string;
  question: string;
  answer: string;
}

export interface ShopProductRecord {
  id: string;
  name: string;
  slug: string;
  sku?: string | null;
  categoryId?: string | null;
  category: string;
  brand?: string | null;
  model?: string | null;
  shortDescription?: string | null;
  fullDescription?: string | null;
  description?: string | null;
  price: number;
  discountPrice?: number | null;
  priceLabel?: string | null;
  showPublicPrice: boolean;
  availabilityStatus: ShopAvailabilityStatus;
  stockQuantity: number;
  trackStock: boolean;
  customEnquiryMessage?: string | null;
  imageUrl?: string | null;
  galleryImages: ShopProductImage[];
  specifications: ShopProductSpecifications;
  status: ShopProductStatus;
  isFeatured: boolean;
  isBestSeller: boolean;
  rating?: number;
  seoTitle?: string | null;
  seoMetaDescription?: string | null;
  seoCanonicalUrl?: string | null;
  focusKeyword?: string | null;
  secondaryKeywords?: string | null;
  ogTitle?: string | null;
  ogDescription?: string | null;
  ogImageUrl?: string | null;
  noIndex?: boolean;
  aeoDirectAnswer?: string | null;
  aeoFaqs?: ShopProductFaqItem[];
  publishedAt?: string | null;
  createdById?: string | null;
  updatedById?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShopMediaRecord {
  id: string;
  url: string;
  secureUrl?: string | null;
  publicId?: string | null;
  storageProvider: 'CLOUDINARY' | 'LOCAL_STORAGE' | string;
  folder: string;
  fileName?: string | null;
  mimeType: string;
  format?: string | null;
  bytes: number;
  width?: number | null;
  height?: number | null;
  altText?: string | null;
  caption?: string | null;
  entityType: 'PRODUCT' | 'CATEGORY' | 'BANNER' | 'LIBRARY';
  entityId?: string | null;
  uploadedById?: string | null;
  uploadedByName?: string | null;
  usageCount?: number;
  usedByTitles?: string[];
  createdAt: string;
  updatedAt: string;
}

export type ShopBannerPlacement =
  | 'MAIN_HOME_HERO'
  | 'SHOP_HERO'
  | 'SHOP_STATIC_1'
  | 'SHOP_STATIC_2'
  | 'SHOP_STATIC_3'
  | 'SHOP_PROMO'
  | 'CATEGORY_PROMO';

export type ShopBannerStatus = 'ACTIVE' | 'INACTIVE';

export interface ShopBannerRecord {
  id: string;
  title: string;
  subtitle?: string | null;
  promotionalDescription?: string | null;
  desktopImageUrl: string;
  tabletImageUrl?: string | null;
  mobileImageUrl?: string | null;
  ctaText?: string | null;
  ctaUrl?: string | null;
  secondaryCtaText?: string | null;
  secondaryCtaUrl?: string | null;
  placement: ShopBannerPlacement;
  categoryId?: string | null;
  categoryName?: string | null;
  displayOrder: number;
  status: ShopBannerStatus;
  startsAt?: string | null;
  endsAt?: string | null;
  createdById?: string | null;
  updatedById?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ShopEnquiryStatus = 'NEW' | 'CONTACTED' | 'FOLLOW_UP' | 'RESOLVED';

export type ShopEnquirySource =
  | 'PRODUCT_CARD'
  | 'PRODUCT_DETAIL'
  | 'BANNER_CTA'
  | 'STOREFRONT';

export interface ShopEnquiryRecord {
  id: string;
  productId?: string | null;
  productTitle: string;
  productSlug?: string | null;
  productSku?: string | null;
  productUrl: string;
  categoryName?: string | null;
  whatsappNumber: string;
  whatsappMessage: string;
  source: ShopEnquirySource;
  status: ShopEnquiryStatus;
  internalNotes?: string | null;
  handledById?: string | null;
  handledByName?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShopPublicCatalogResponse {
  products: ShopProductRecord[];
  featuredProducts: ShopProductRecord[];
  latestProducts: ShopProductRecord[];
  categories: ShopCategoryRecord[];
  banners: {
    hero: ShopBannerRecord[];
    promo: ShopBannerRecord[];
    categoryPromo: ShopBannerRecord[];
    staticBanners?: {
      slot1: ShopBannerRecord | null;
      slot2: ShopBannerRecord | null;
      slot3: ShopBannerRecord | null;
      configuredSlots?: {
        slot1: boolean;
        slot2: boolean;
        slot3: boolean;
      };
    };
  };
  availableBrands: string[];
  availableModels?: string[];
  totalPublishedCount?: number;
  hasPublicPricedProducts?: boolean;
  priceRange?: { min: number; max: number } | null;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface ShopStorefrontPreviewResponse {
  includeDrafts: boolean;
  products: ShopProductRecord[];
  categories: ShopCategoryRecord[];
  banners: ShopBannerRecord[];
  counts: {
    totalProducts: number;
    publishedProducts: number;
    draftProducts: number;
    activeEligibleBanners: number;
    totalBanners: number;
  };
}

export interface ShopOverviewMetrics {
  totalProducts: number;
  publishedProducts: number;
  draftProducts: number;
  unpublishedProducts: number;
  archivedProducts: number;
  activeCategories: number;
  totalCategories: number;
  outOfStockProducts: number;
  totalMediaAssets: number;
  activeBanners?: number;
  totalBanners?: number;
  totalEnquiries?: number;
  newEnquiries?: number;
  recentlyAdded: ShopProductRecord[];
  recentlyUpdated: ShopProductRecord[];
}

export type ShopHomepageSectionKey =
  | 'HERO_BANNER'
  | 'CATEGORIES_STRIP'
  | 'PROMO_BANNER'
  | 'FEATURED_PRODUCTS'
  | 'CATALOG_GRID'
  | 'LAB_GUARANTEE';

export interface ShopHomepageSectionConfig {
  key: ShopHomepageSectionKey;
  title: string;
  subtitle?: string | null;
  enabled: boolean;
  displayOrder: number;
}

export interface ShopGlobalSeoConfig {
  shopSeoTitle: string;
  metaDescription: string;
  canonicalUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImageUrl: string;
  twitterCardType: 'summary' | 'summary_large_image';
  defaultProductSeoTemplate: string;
  defaultProductDescTemplate: string;
  defaultCategorySeoTemplate: string;
  allowIndexing: boolean;
  allowFollowing: boolean;
}

export interface ShopWhatsappSettingsConfig {
  whatsappNumber: string;
  displayPhone: string;
  defaultMessageTemplate: string;
  ctaButtonLabel: string;
  enquiryIntroText: string;
  enableInitiationTracking: boolean;
}

export interface ShopStoreSettingsConfig {
  storefrontTitle: string;
  storefrontTagline: string;
  enquiryOnlyNotice: string;
  defaultProductsPerPage: number;
  defaultShowPublicPrice: boolean;
  showOutOfStockInCatalog: boolean;
  labAddressLine: string;
  labHoursSummary: string;
  heroAutoplayEnabled?: boolean;
  heroSlideDurationMs?: number;
}

export interface ShopRobotsConfig {
  customDirectives: string;
  allowPublicShop: boolean;
  allowPublicServices: boolean;
  crawlDelaySeconds?: number | null;
  updatedAt?: string | null;
}

export interface ShopSettingsPayload {
  seo: ShopGlobalSeoConfig;
  homepageSections: ShopHomepageSectionConfig[];
  whatsapp: ShopWhatsappSettingsConfig;
  store: ShopStoreSettingsConfig;
  robots: ShopRobotsConfig;
  updatedAt: string;
  updatedByName?: string | null;
}

export interface ShopPublicConfigResponse {
  seo: ShopGlobalSeoConfig;
  homepageSections: ShopHomepageSectionConfig[];
  whatsapp: ShopWhatsappSettingsConfig;
  store: ShopStoreSettingsConfig;
}

export type ShopRedirectEntityType = 'PRODUCT' | 'CATEGORY' | 'MANUAL';

export interface ShopRedirectRecord {
  id: string;
  sourcePath: string;
  targetPath: string;
  statusCode: 301 | 302;
  entityType: ShopRedirectEntityType;
  entityId?: string | null;
  isAuto: boolean;
  isActive: boolean;
  hitCount: number;
  lastHitAt?: string | null;
  notes?: string | null;
  createdById?: string | null;
  updatedById?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ShopSeoIssueItem {
  id: string;
  entityType: 'PRODUCT' | 'CATEGORY';
  entityName: string;
  slug: string;
  status: string;
  severity: 'HIGH' | 'MEDIUM' | 'INFO';
  issues: string[];
  advisoryScore: number;
  hasCustomSeoTitle: boolean;
  hasCustomMetaDescription: boolean;
  hasFocusKeyword: boolean;
  hasOgImage: boolean;
  noIndex: boolean;
  hasAeoAnswer: boolean;
  faqCount: number;
  specCount: number;
}

export interface ShopSeoAuditSummary {
  totalPublishedProducts: number;
  indexableProducts: number;
  noIndexProducts: number;
  productsMissingSeoTitle: number;
  productsMissingMetaDesc: number;
  productsMissingAltText: number;
  productsMissingOgImage: number;
  productsWithAeoAnswer: number;
  productsWithFaqs: number;
  totalCategories: number;
  activeCategories: number;
  categoriesMissingSeo: number;
  activeRedirectsCount: number;
  sitemapUrlCount: number;
  items: ShopSeoIssueItem[];
}

export interface ShopRoleCapabilities {
  canAccessShopDashboard: boolean;
  canViewProducts: boolean;
  canCreateProducts: boolean;
  canEditPermittedProducts: boolean;
  canPublishProducts: boolean;
  canArchiveProducts: boolean;
  canDeleteProducts: boolean;
  canViewCategories: boolean;
  canManageCategories: boolean;
  canDeleteCategories: boolean;
  canViewMedia: boolean;
  canUploadMedia: boolean;
  canEditMediaMetadata: boolean;
  canDeleteMedia: boolean;
  canManageBanners: boolean;
  canViewEnquiries: boolean;
  canUpdateEnquiries: boolean;
  canManageSettings: boolean;
}

export function normalizeShopRoleKey(role?: string | null): string {
  return String(role || '')
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, '_')
    .replace(/^SUPERADMIN$/, 'SUPER_ADMIN');
}

export function getShopCapabilitiesForRole(role?: string | null): ShopRoleCapabilities {
  const normalized = normalizeShopRoleKey(role);
  const isSuperOrAdmin = normalized === 'SUPER_ADMIN' || normalized === 'ADMIN';
  const isReceptionist = normalized === 'RECEPTIONIST';
  const hasShopAccess = isSuperOrAdmin || isReceptionist;

  return {
    canAccessShopDashboard: hasShopAccess,
    canViewProducts: hasShopAccess,
    canCreateProducts: hasShopAccess,
    canEditPermittedProducts: hasShopAccess,
    canPublishProducts: isSuperOrAdmin,
    canArchiveProducts: isSuperOrAdmin,
    canDeleteProducts: isSuperOrAdmin,
    canViewCategories: hasShopAccess,
    canManageCategories: isSuperOrAdmin,
    canDeleteCategories: isSuperOrAdmin,
    canViewMedia: hasShopAccess,
    canUploadMedia: hasShopAccess,
    canEditMediaMetadata: hasShopAccess,
    canDeleteMedia: isSuperOrAdmin,
    canManageBanners: isSuperOrAdmin,
    canViewEnquiries: hasShopAccess,
    canUpdateEnquiries: hasShopAccess,
    canManageSettings: isSuperOrAdmin,
  };
}

export function slugifyShopText(input: string): string {
  return String(input || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/-{2,}/g, '-')
    .slice(0, 120);
}

export const MTS_SHOP_WHATSAPP_NUMBER = '9779869276668';
export const MTS_SHOP_WHATSAPP_DISPLAY = '+977 9869276668';
export const MTS_SHOP_PUBLIC_ORIGIN = 'https://www.mobiletechnologystation.com.np';

export function sanitizeShopCtaUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  // Reject dangerous or obfuscated URL schemes and protocol-relative open redirects
  if (/^\/\//.test(trimmed)) return null;
  if (trimmed.startsWith('/')) {
    return trimmed.replace(/[\u0000-\u001F\u007F]/g, '');
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function isShopBannerCurrentlyEligible(
  banner: Pick<ShopBannerRecord, 'status' | 'startsAt' | 'endsAt'>,
  now = new Date()
): boolean {
  if (!banner || banner.status !== 'ACTIVE') return false;
  const nowMs = now.getTime();

  if (banner.startsAt) {
    const startMs = new Date(banner.startsAt).getTime();
    if (!Number.isNaN(startMs) && nowMs < startMs) {
      return false;
    }
  }

  if (banner.endsAt) {
    const endMs = new Date(banner.endsAt).getTime();
    if (!Number.isNaN(endMs) && nowMs > endMs) {
      return false;
    }
  }

  return true;
}

export function buildShopProductCanonicalUrl(slugOrId: string, origin?: string): string {
  const cleanOrigin = (origin || MTS_SHOP_PUBLIC_ORIGIN).replace(/\/+$/, '');
  const cleanSlug = String(slugOrId || '').replace(/^\/+/, '');
  return `${cleanOrigin}/shop/${cleanSlug}`;
}

export const DEFAULT_WHATSAPP_ENQUIRY_TEMPLATE =
  'Namaste MTS Lab, I am interested in {productName}{skuPart}. Please provide more details, availability, and pricing.{customNotePart} Product link: {productUrl}';

export function buildShopWhatsAppEnquiryPayload(params: {
  productName: string;
  productSlug?: string | null;
  productId?: string | null;
  sku?: string | null;
  customEnquiryMessage?: string | null;
  origin?: string;
  whatsappNumber?: string | null;
  messageTemplate?: string | null;
}): {
  productUrl: string;
  message: string;
  whatsappUrl: string;
} {
  const slugOrId = params.productSlug || params.productId || '';
  const productUrl = slugOrId
    ? buildShopProductCanonicalUrl(slugOrId, params.origin)
    : `${(params.origin || MTS_SHOP_PUBLIC_ORIGIN).replace(/\/+$/, '')}/shop`;

  const cleanName = String(params.productName || 'MTS Lab Product').trim();
  const skuPart = params.sku ? ` (SKU: ${params.sku})` : '';
  const customNote = params.customEnquiryMessage ? params.customEnquiryMessage.trim() : '';
  const customNotePart = customNote ? ` Note: ${customNote}` : '';

  const template = (params.messageTemplate || '').trim();
  let message: string;
  if (template) {
    message = template
      .replace(/\{productName\}/g, cleanName)
      .replace(/\{sku\}/g, params.sku ? String(params.sku).trim() : 'N/A')
      .replace(/\{skuPart\}/g, skuPart)
      .replace(/\{productUrl\}/g, productUrl)
      .replace(/\{customNote\}/g, customNote)
      .replace(/\{customNotePart\}/g, customNotePart)
      .replace(/\s{2,}/g, ' ')
      .trim();
    if (!message.includes(productUrl)) {
      message = `${message} Product link: ${productUrl}`;
    }
  } else {
    message = `Namaste MTS Lab, I am interested in ${cleanName}${skuPart}. Please provide more details, availability, and pricing.${customNotePart} Product link: ${productUrl}`;
  }

  const sanitizedPhone = String(params.whatsappNumber || MTS_SHOP_WHATSAPP_NUMBER)
    .replace(/[^\d]/g, '') || MTS_SHOP_WHATSAPP_NUMBER;
  const whatsappUrl = `https://wa.me/${sanitizedPhone}?text=${encodeURIComponent(message)}`;

  return {
    productUrl,
    message,
    whatsappUrl,
  };
}

export const SHOP_AVAILABILITY_LABELS: Record<ShopAvailabilityStatus, string> = {
  IN_STOCK: 'In Stock',
  LIMITED_STOCK: 'Limited Stock',
  OUT_OF_STOCK: 'Out of Stock',
  ON_ORDER: 'Available on Order',
  ENQUIRE: 'Enquire for Availability',
};

export const SHOP_PRODUCT_STATUS_LABELS: Record<ShopProductStatus, string> = {
  DRAFT: 'Draft',
  PUBLISHED: 'Published',
  UNPUBLISHED: 'Unpublished',
  ARCHIVED: 'Archived',
};

export const SHOP_CATEGORY_STATUS_LABELS: Record<ShopCategoryStatus, string> = {
  ACTIVE: 'Active',
  INACTIVE: 'Inactive',
  ARCHIVED: 'Archived',
};

export const SHOP_BANNER_PLACEMENT_LABELS: Record<ShopBannerPlacement, string> = {
  MAIN_HOME_HERO: 'Main Homepage Hero (Home Page Only)',
  SHOP_HERO: 'Shop Main Hero Slider',
  SHOP_STATIC_1: 'Shop Static Banner 1 (iPhone Repair)',
  SHOP_STATIC_2: 'Shop Static Banner 2 (Android Repair)',
  SHOP_STATIC_3: 'Shop Static Banner 3 (Advanced Repair Lab)',
  SHOP_PROMO: 'Shop Promotional Banner',
  CATEGORY_PROMO: 'Category Promotional Banner',
};

export const SHOP_ENQUIRY_STATUS_LABELS: Record<ShopEnquiryStatus, string> = {
  NEW: 'New Enquiry',
  CONTACTED: 'Contacted',
  FOLLOW_UP: 'Follow-Up',
  RESOLVED: 'Resolved',
};

export function getPublicShopProductEffectivePrice(
  product: Pick<ShopProductRecord, 'showPublicPrice' | 'price' | 'discountPrice'>
): number | null {
  if (!product || !product.showPublicPrice) return null;
  const basePrice = Number(product.price ?? 0);
  const discount =
    product.discountPrice !== null && product.discountPrice !== undefined
      ? Number(product.discountPrice)
      : null;
  const resolved =
    discount !== null && Number.isFinite(discount) && discount > 0 && discount < basePrice
      ? discount
      : basePrice;
  return Number.isFinite(resolved) && resolved > 0 ? resolved : null;
}

export function hasAnyPublicPricedProducts(
  products: Array<Pick<ShopProductRecord, 'showPublicPrice' | 'price' | 'discountPrice'>>
): boolean {
  return Array.isArray(products) && products.some((p) => getPublicShopProductEffectivePrice(p) !== null);
}

export interface ResolvedShopAvailabilityDisplay {
  status: ShopAvailabilityStatus;
  label: string;
  tone: 'emerald' | 'amber' | 'sky' | 'cyan' | 'rose';
}

export function resolveShopProductAvailability(
  product: Partial<Pick<ShopProductRecord, 'availabilityStatus' | 'trackStock' | 'stockQuantity'>>,
  options?: { includeExactQuantity?: boolean }
): ResolvedShopAvailabilityDisplay {
  const raw = String(product?.availabilityStatus || '')
    .trim()
    .toUpperCase();
  const trackStock = Boolean(product?.trackStock);
  const qty = Math.max(0, Math.floor(Number(product?.stockQuantity ?? 0) || 0));

  if (
    raw === 'OUT_OF_STOCK' ||
    (trackStock && qty <= 0 && raw !== 'ON_ORDER' && raw !== 'ENQUIRE' && raw !== '')
  ) {
    return { status: 'OUT_OF_STOCK', label: 'Out of Stock', tone: 'rose' };
  }

  if (raw === 'LIMITED_STOCK') {
    return {
      status: 'LIMITED_STOCK',
      label: options?.includeExactQuantity && trackStock && qty > 0
        ? `Limited Stock (${qty} left)`
        : 'Limited Stock',
      tone: 'amber',
    };
  }

  if (raw === 'ON_ORDER') {
    return { status: 'ON_ORDER', label: 'Available on Order', tone: 'sky' };
  }

  if (raw === 'IN_STOCK') {
    return {
      status: 'IN_STOCK',
      label:
        options?.includeExactQuantity && trackStock && qty > 0
          ? `In Stock (${qty} available)`
          : trackStock && qty > 0
          ? `${qty} In Stock`
          : 'In Stock',
      tone: 'emerald',
    };
  }

  // Missing, empty, unknown, or explicit ENQUIRE never assumes IN_STOCK
  return {
    status: 'ENQUIRE',
    label: 'Enquire for Availability',
    tone: 'cyan',
  };
}
