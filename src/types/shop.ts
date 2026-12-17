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

export type ShopBannerPublishState = 'DRAFT' | 'PUBLISHED';

export type ShopBannerTargetDevice = 'all' | 'desktop' | 'tablet' | 'mobile';

export type ShopBannerDeviceViewport = 'desktop' | 'tablet' | 'mobile';

export type ShopBannerHorizontalAlign = 'left' | 'center' | 'right';

export type ShopBannerVerticalAlign = 'top' | 'center' | 'bottom';

export type ShopBannerTextPlacement = 'top' | 'center' | 'bottom' | 'left' | 'right';

export type ShopBannerFocalPoint =
  | 'center'
  | 'top'
  | 'bottom'
  | 'left'
  | 'right'
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

export type ShopBannerAspectRatio =
  | 'auto'
  | '21/9'
  | '16/9'
  | '16/10'
  | '3/2'
  | '4/3'
  | '1/1'
  | '4/5';

export type ShopBannerOverlayIntensity = 'none' | 'light' | 'medium' | 'dark';

export type ShopBannerBorderStyle = 'subtle' | 'solid' | 'none';

export interface ShopBannerLayoutConfig {
  visible?: boolean;
  slotPosition?: 1 | 2 | 3 | null;
  order?: number | null;
  gridColSpan?: 1 | 2 | 3 | null;
  gridRowSpan?: 1 | 2 | null;
  horizontalAlign?: ShopBannerHorizontalAlign;
  verticalPosition?: ShopBannerVerticalAlign;
  textPlacement?: ShopBannerTextPlacement;
  textAlign?: ShopBannerHorizontalAlign;
  objectFit?: 'cover' | 'contain';
  focalPoint?: ShopBannerFocalPoint;
  aspectRatio?: ShopBannerAspectRatio;
  minHeightPx?: number | null;
  maxHeightPx?: number | null;
  maxWidthPx?: number | null;
  borderRadiusPx?: number | null;
  paddingPx?: number | null;
  overlayIntensity?: ShopBannerOverlayIntensity;
  backgroundColor?: string | null;
  borderStyle?: ShopBannerBorderStyle;
}

export type ShopBannerDeviceConfigs = Partial<
  Record<ShopBannerDeviceViewport, ShopBannerLayoutConfig>
>;

export interface ShopBannerPublishedSnapshot {
  title: string;
  subtitle?: string | null;
  badgeText?: string | null;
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
  targetDevice?: ShopBannerTargetDevice;
  staticSlotConfig?: ShopBannerLayoutConfig | null;
  deviceConfigs?: ShopBannerDeviceConfigs | null;
}

export interface ShopBannerRecord {
  id: string;
  title: string;
  subtitle?: string | null;
  badgeText?: string | null;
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
  publishState?: ShopBannerPublishState;
  hasUnpublishedChanges?: boolean;
  publishedAt?: string | null;
  publishedSnapshot?: ShopBannerPublishedSnapshot | null;
  targetDevice?: ShopBannerTargetDevice;
  staticSlotConfig?: ShopBannerLayoutConfig | null;
  deviceConfigs?: ShopBannerDeviceConfigs | null;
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
      items?: ShopBannerRecord[];
      configuredSlots?: {
        slot1: boolean;
        slot2: boolean;
        slot3: boolean;
      };
      version?: string;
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

export type HomepageShowcaseItemType = 'EXISTING_PRODUCT' | 'EXISTING_SERVICE' | 'MANUAL';
export type HomepageSectionContentType = 'PRODUCTS' | 'SERVICES';
export type HomepageSectionLayout = 'HORIZONTAL' | 'GRID';
export type HomepageSectionSourceMode = 'EXISTING' | 'MANUAL' | 'MIXED';
export type HomepageServicePriceType =
  | 'FIXED'
  | 'STARTING_FROM'
  | 'ON_INSPECTION'
  | 'CONTACT_FOR_PRICE';

export interface HomepageShowcaseConfig {
  enabled: boolean;
  heading: string;
  subtitle: string | null;
  maxItems: number;
  updatedAt: string;
  updatedByName?: string | null;
}

export const DEFAULT_HOMEPAGE_SHOWCASE_CONFIG: HomepageShowcaseConfig = {
  enabled: true,
  heading: 'Products & Accessories',
  subtitle: 'Explore smartphone accessories and essential products available at MTS Lab.',
  maxItems: 12,
  updatedAt: new Date(0).toISOString(),
  updatedByName: null,
};

export interface HomepageShowcaseItemRecord {
  id: string;
  itemType: HomepageShowcaseItemType;
  productId?: string | null;
  serviceId?: string | null;
  itemKind?: 'PRODUCT' | 'SERVICE';
  displayOrder: number;
  isActive: boolean;
  title?: string | null;
  imageUrl?: string | null;
  shortDescription?: string | null;
  price?: number | null;
  originalPrice?: number | null;
  priceType?: HomepageServicePriceType | null;
  category?: string | null;
  brand?: string | null;
  model?: string | null;
  deviceType?: string | null;
  estimatedTime?: string | null;
  destinationUrl?: string | null;
  linkedProductId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HomepageShowcaseLinkedProductSummary {
  id: string;
  name: string;
  slug: string;
  status: ShopProductStatus;
  category: string;
  price: number;
  discountPrice?: number | null;
  showPublicPrice: boolean;
  imageUrl?: string | null;
}

export interface HomepageShowcaseLinkedServiceSummary {
  id: string;
  brand: string;
  model: string;
  variant?: string | null;
  deviceType?: string | null;
  category: string;
  problem?: string | null;
  serviceName: string;
  description?: string | null;
  price: number;
  originalPrice?: number | null;
  priceType: HomepageServicePriceType;
  status: 'ACTIVE' | 'INACTIVE';
  estimatedTime?: string | null;
  warrantyDays?: number | null;
  slug: string;
  destinationUrl: string;
}

export interface HomepageShowcaseResolvedItem {
  id: string;
  itemType: HomepageShowcaseItemType;
  itemKind?: 'PRODUCT' | 'SERVICE';
  displayOrder: number;
  isActive: boolean;
  productId?: string | null;
  serviceId?: string | null;
  sourceStatus?: ShopProductStatus | 'ACTIVE' | 'INACTIVE' | 'MISSING' | null;
  isSourceAvailable: boolean;
  product?: ShopProductRecord | null;
  linkedProduct?: HomepageShowcaseLinkedProductSummary | null;
  service?: HomepageShowcaseLinkedServiceSummary | null;
  title: string;
  shortDescription?: string | null;
  imageUrl?: string | null;
  category?: string | null;
  brand?: string | null;
  model?: string | null;
  deviceType?: string | null;
  price?: number | null;
  originalPrice?: number | null;
  priceType?: HomepageServicePriceType | null;
  priceLabel?: string | null;
  estimatedTime?: string | null;
  showPrice: boolean;
  availabilityStatus?: ShopAvailabilityStatus | null;
  availabilityLabel?: string | null;
  destinationUrl?: string | null;
  isExternalUrl?: boolean;
  linkedProductId?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HomepageShowcaseSectionRecord {
  id: string;
  title: string;
  subtitle: string | null;
  sectionType: HomepageSectionContentType;
  layout: HomepageSectionLayout;
  contentSource: HomepageSectionSourceMode;
  displayOrder: number;
  maxItems: number | null;
  isActive: boolean;
  isPublished: boolean;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  items: HomepageShowcaseItemRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface HomepageShowcaseSectionCounts {
  total: number;
  active: number;
  existingProducts: number;
  existingServices: number;
  manualItems: number;
  unavailableSource: number;
}

export interface HomepageShowcaseResolvedSection {
  id: string;
  title: string;
  subtitle: string | null;
  sectionType: HomepageSectionContentType;
  layout: HomepageSectionLayout;
  contentSource: HomepageSectionSourceMode;
  displayOrder: number;
  maxItems: number | null;
  isActive: boolean;
  isPublished: boolean;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
  items: HomepageShowcaseResolvedItem[];
  counts: HomepageShowcaseSectionCounts;
  createdAt: string;
  updatedAt: string;
}

export interface HomepageStaticSlotRecord {
  id: string;
  name: string;
  heading?: string | null;
  description?: string | null;
  imageUrl: string;
  mobileImageUrl?: string | null;
  altText: string;
  destinationUrl?: string | null;
  isExternalUrl?: boolean;
  displayOrder: number;
  isActive: boolean;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface HomepageShowcaseAdminPayload {
  config: HomepageShowcaseConfig;
  items: HomepageShowcaseResolvedItem[];
  sections: HomepageShowcaseResolvedSection[];
  staticSlots: HomepageStaticSlotRecord[];
  updatedAt: string;
  updatedByName?: string | null;
  counts: {
    total: number;
    active: number;
    existingProducts: number;
    existingServices: number;
    manualItems: number;
    unavailableSource: number;
    totalSections: number;
    activeSections: number;
    publishedSections: number;
    productSections: number;
    serviceSections: number;
    staticSlots: number;
    activeStaticSlots: number;
    publishedStaticSlots: number;
  };
}

export interface HomepageShowcasePublicPayload {
  enabled: boolean;
  heading: string;
  subtitle: string | null;
  maxItems: number;
  items: HomepageShowcaseResolvedItem[];
  sections?: HomepageShowcaseResolvedSection[];
  staticSlots?: HomepageStaticSlotRecord[];
  updatedAt: string;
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

import { sanitizeSafeCtaUrl } from '@/lib/urlValidation';

export function sanitizeShopCtaUrl(rawUrl?: string | null): string | null {
  return sanitizeSafeCtaUrl(rawUrl, 2000);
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

export const STATIC_SLOT_PLACEMENTS: ReadonlyArray<'SHOP_STATIC_1' | 'SHOP_STATIC_2' | 'SHOP_STATIC_3'> = [
  'SHOP_STATIC_1',
  'SHOP_STATIC_2',
  'SHOP_STATIC_3',
];

export function isStaticSlotPlacement(placement?: string | null): boolean {
  return (
    placement === 'SHOP_STATIC_1' ||
    placement === 'SHOP_STATIC_2' ||
    placement === 'SHOP_STATIC_3'
  );
}

export function sanitizeBannerCssColor(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed === 'transparent') return 'transparent';
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(trimmed)) {
    return trimmed;
  }
  if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}(\s*,\s*(0|1|0?\.\d+))?\s*\)$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

export function clampBannerDimension(
  value: unknown,
  min: number,
  max: number
): number | null {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  if (!Number.isFinite(num)) return null;
  return Math.max(min, Math.min(max, Math.round(num)));
}

const VALID_FOCAL_POINTS = new Set<ShopBannerFocalPoint>([
  'center',
  'top',
  'bottom',
  'left',
  'right',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
]);

const VALID_ASPECT_RATIOS = new Set<ShopBannerAspectRatio>([
  'auto',
  '21/9',
  '16/9',
  '16/10',
  '3/2',
  '4/3',
  '1/1',
  '4/5',
]);

const VALID_OVERLAY_INTENSITIES = new Set<ShopBannerOverlayIntensity>([
  'none',
  'light',
  'medium',
  'dark',
]);

const VALID_BORDER_STYLES = new Set<ShopBannerBorderStyle>(['subtle', 'solid', 'none']);

export function normalizeBannerLayoutConfig(raw: any): ShopBannerLayoutConfig {
  const src = raw && typeof raw === 'object' ? raw : {};
  const slotPosNum = Number(src.slotPosition);
  const slotPosition: 1 | 2 | 3 | null =
    slotPosNum === 1 || slotPosNum === 2 || slotPosNum === 3 ? slotPosNum : null;

  const colSpanNum = Number(src.gridColSpan);
  const gridColSpan: 1 | 2 | 3 | null =
    colSpanNum === 1 || colSpanNum === 2 || colSpanNum === 3 ? colSpanNum : null;

  const rowSpanNum = Number(src.gridRowSpan);
  const gridRowSpan: 1 | 2 | null = rowSpanNum === 1 || rowSpanNum === 2 ? rowSpanNum : null;

  const focalPoint = VALID_FOCAL_POINTS.has(src.focalPoint) ? src.focalPoint : undefined;
  const aspectRatio = VALID_ASPECT_RATIOS.has(src.aspectRatio) ? src.aspectRatio : undefined;
  const overlayIntensity = VALID_OVERLAY_INTENSITIES.has(src.overlayIntensity)
    ? src.overlayIntensity
    : undefined;
  const borderStyle = VALID_BORDER_STYLES.has(src.borderStyle) ? src.borderStyle : undefined;

  const horizontalAlign =
    src.horizontalAlign === 'left' || src.horizontalAlign === 'center' || src.horizontalAlign === 'right'
      ? src.horizontalAlign
      : undefined;
  const verticalPosition =
    src.verticalPosition === 'top' || src.verticalPosition === 'center' || src.verticalPosition === 'bottom'
      ? src.verticalPosition
      : undefined;
  const textPlacement =
    src.textPlacement === 'top' ||
    src.textPlacement === 'center' ||
    src.textPlacement === 'bottom' ||
    src.textPlacement === 'left' ||
    src.textPlacement === 'right'
      ? src.textPlacement
      : undefined;
  const textAlign =
    src.textAlign === 'left' || src.textAlign === 'center' || src.textAlign === 'right'
      ? src.textAlign
      : undefined;
  const objectFit = src.objectFit === 'contain' || src.objectFit === 'cover' ? src.objectFit : undefined;

  const out: ShopBannerLayoutConfig = {};
  if (typeof src.visible === 'boolean') out.visible = src.visible;
  if (slotPosition !== null) out.slotPosition = slotPosition;
  if (src.order !== undefined && src.order !== null && Number.isFinite(Number(src.order))) {
    out.order = Math.max(1, Math.min(99, Math.round(Number(src.order))));
  }
  if (gridColSpan !== null) out.gridColSpan = gridColSpan;
  if (gridRowSpan !== null) out.gridRowSpan = gridRowSpan;
  if (horizontalAlign) out.horizontalAlign = horizontalAlign;
  if (verticalPosition) out.verticalPosition = verticalPosition;
  if (textPlacement) out.textPlacement = textPlacement;
  if (textAlign) out.textAlign = textAlign;
  if (objectFit) out.objectFit = objectFit;
  if (focalPoint) out.focalPoint = focalPoint;
  if (aspectRatio) out.aspectRatio = aspectRatio;

  const minH = clampBannerDimension(src.minHeightPx, 72, 600);
  const maxH = clampBannerDimension(src.maxHeightPx, 84, 800);
  const maxW = clampBannerDimension(src.maxWidthPx, 140, 1600);
  const radius = clampBannerDimension(src.borderRadiusPx, 0, 40);
  const padding = clampBannerDimension(src.paddingPx, 0, 40);

  if (minH !== null) out.minHeightPx = minH;
  if (maxH !== null) out.maxHeightPx = maxH !== null && minH !== null ? Math.max(minH, maxH) : maxH;
  if (maxW !== null) out.maxWidthPx = maxW;
  if (radius !== null) out.borderRadiusPx = radius;
  if (padding !== null) out.paddingPx = padding;
  if (overlayIntensity) out.overlayIntensity = overlayIntensity;
  const cleanBg = sanitizeBannerCssColor(src.backgroundColor);
  if (cleanBg) out.backgroundColor = cleanBg;
  if (borderStyle) out.borderStyle = borderStyle;

  return out;
}

export function resolveBannerImageForDevice(
  banner: Pick<ShopBannerRecord, 'desktopImageUrl' | 'tabletImageUrl' | 'mobileImageUrl'>,
  viewport: ShopBannerDeviceViewport
): string | null {
  const clean = (u?: string | null): string | null => {
    const trimmed = typeof u === 'string' ? u.trim() : '';
    return trimmed ? trimmed : null;
  };
  if (viewport === 'mobile') {
    return clean(banner.mobileImageUrl) || clean(banner.tabletImageUrl) || clean(banner.desktopImageUrl);
  }
  if (viewport === 'tablet') {
    return clean(banner.tabletImageUrl) || clean(banner.desktopImageUrl) || clean(banner.mobileImageUrl);
  }
  return clean(banner.desktopImageUrl) || clean(banner.tabletImageUrl) || clean(banner.mobileImageUrl);
}

export interface ResolvedBannerLayoutConfig extends Required<Omit<ShopBannerLayoutConfig, 'minHeightPx' | 'maxHeightPx' | 'maxWidthPx' | 'borderRadiusPx' | 'paddingPx' | 'backgroundColor' | 'slotPosition' | 'order' | 'gridColSpan' | 'gridRowSpan'>> {
  slotPosition: 1 | 2 | 3 | null;
  order: number;
  gridColSpan: 1 | 2 | 3 | null;
  gridRowSpan: 1 | 2 | null;
  minHeightPx: number | null;
  maxHeightPx: number | null;
  maxWidthPx: number | null;
  borderRadiusPx: number;
  paddingPx: number;
  backgroundColor: string | null;
}

export function resolveBannerDeviceConfig(
  banner: Pick<ShopBannerRecord, 'placement' | 'displayOrder' | 'targetDevice' | 'staticSlotConfig' | 'deviceConfigs'>,
  viewport: ShopBannerDeviceViewport
): ResolvedBannerLayoutConfig {
  const base = normalizeBannerLayoutConfig(banner.staticSlotConfig);
  const deviceOverride = normalizeBannerLayoutConfig(banner.deviceConfigs?.[viewport]);
  const fallbackTabletOrDesktop =
    viewport === 'mobile'
      ? normalizeBannerLayoutConfig(banner.deviceConfigs?.tablet)
      : undefined;

  const targetRestrictedOut =
    Boolean(banner.targetDevice && banner.targetDevice !== 'all' && banner.targetDevice !== viewport);

  const visible =
    targetRestrictedOut
      ? false
      : deviceOverride.visible !== undefined
      ? deviceOverride.visible
      : base.visible !== undefined
      ? base.visible
      : true;

  const placementSlotDefault: 1 | 2 | 3 | null =
    banner.placement === 'SHOP_STATIC_1'
      ? 1
      : banner.placement === 'SHOP_STATIC_2'
      ? 2
      : banner.placement === 'SHOP_STATIC_3'
      ? 3
      : null;

  return {
    visible,
    slotPosition:
      deviceOverride.slotPosition ?? base.slotPosition ?? placementSlotDefault,
    order: deviceOverride.order ?? base.order ?? (Number(banner.displayOrder) || 1),
    gridColSpan: deviceOverride.gridColSpan ?? base.gridColSpan ?? null,
    gridRowSpan: deviceOverride.gridRowSpan ?? base.gridRowSpan ?? null,
    horizontalAlign: deviceOverride.horizontalAlign ?? base.horizontalAlign ?? 'left',
    verticalPosition: deviceOverride.verticalPosition ?? base.verticalPosition ?? 'center',
    textPlacement: deviceOverride.textPlacement ?? base.textPlacement ?? 'bottom',
    textAlign: deviceOverride.textAlign ?? base.textAlign ?? 'left',
    objectFit: deviceOverride.objectFit ?? base.objectFit ?? 'cover',
    focalPoint: deviceOverride.focalPoint ?? base.focalPoint ?? 'center',
    aspectRatio:
      deviceOverride.aspectRatio ??
      base.aspectRatio ??
      fallbackTabletOrDesktop?.aspectRatio ??
      'auto',
    minHeightPx: deviceOverride.minHeightPx ?? base.minHeightPx ?? null,
    maxHeightPx: deviceOverride.maxHeightPx ?? base.maxHeightPx ?? null,
    maxWidthPx: deviceOverride.maxWidthPx ?? base.maxWidthPx ?? null,
    borderRadiusPx: deviceOverride.borderRadiusPx ?? base.borderRadiusPx ?? 16,
    paddingPx: deviceOverride.paddingPx ?? base.paddingPx ?? (viewport === 'desktop' ? 14 : 12),
    overlayIntensity: deviceOverride.overlayIntensity ?? base.overlayIntensity ?? 'medium',
    backgroundColor: deviceOverride.backgroundColor ?? base.backgroundColor ?? null,
    borderStyle: deviceOverride.borderStyle ?? base.borderStyle ?? 'subtle',
  };
}

export function extractBannerPublishedSnapshot(
  banner: ShopBannerRecord
): ShopBannerPublishedSnapshot {
  return {
    title: banner.title,
    subtitle: banner.subtitle ?? null,
    badgeText: banner.badgeText ?? null,
    promotionalDescription: banner.promotionalDescription ?? null,
    desktopImageUrl: banner.desktopImageUrl,
    tabletImageUrl: banner.tabletImageUrl ?? null,
    mobileImageUrl: banner.mobileImageUrl ?? null,
    ctaText: banner.ctaText ?? null,
    ctaUrl: banner.ctaUrl ?? null,
    secondaryCtaText: banner.secondaryCtaText ?? null,
    secondaryCtaUrl: banner.secondaryCtaUrl ?? null,
    placement: banner.placement,
    categoryId: banner.categoryId ?? null,
    categoryName: banner.categoryName ?? null,
    displayOrder: banner.displayOrder,
    status: banner.status,
    startsAt: banner.startsAt ?? null,
    endsAt: banner.endsAt ?? null,
    targetDevice: banner.targetDevice ?? 'all',
    staticSlotConfig: banner.staticSlotConfig ?? null,
    deviceConfigs: banner.deviceConfigs ?? null,
  };
}

export function resolvePublishedBannerForPublic(
  banner: ShopBannerRecord
): ShopBannerRecord | null {
  if (!banner) return null;
  if (banner.publishedSnapshot) {
    return {
      ...banner,
      ...banner.publishedSnapshot,
      id: banner.id,
      publishState: 'PUBLISHED',
      hasUnpublishedChanges: false,
      publishedSnapshot: null,
    };
  }
  if (banner.publishState === 'DRAFT') {
    return null;
  }
  return {
    ...banner,
    publishState: 'PUBLISHED',
    hasUnpublishedChanges: false,
  };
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
