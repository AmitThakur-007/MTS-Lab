import { Router, Request, Response } from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize, normalizeRole } from '../middleware/rbac';
import { logAuditFromRequest } from '../services/auditService';
import { isCloudinaryConfigured, uploadToCloudinary } from '../services/cloudinaryService';
import { serverCache, sendJsonWithEtag } from '../services/serverCache';
import { isLocalSnapshotEnabled } from '../utils/localSnapshot';
import { checkSharedRateLimit, extractTrustedClientIp } from '../utils/securityHelpers';
import {
  addHomepageShowcaseItems,
  addItemsToHomepageShowcaseSection,
  buildDynamicRobotsTxt,
  buildShopSeoAuditReport,
  cleanupUnattachedShopMedia,
  createHomepageShowcaseSection,
  createHomepageStaticSlot,
  createShopBanner,
  createShopCategory,
  createShopEnquiryInitiation,
  createShopMediaRecord,
  createShopProduct,
  createShopRedirect,
  deleteHomepageShowcaseItem,
  deleteHomepageShowcaseSection,
  deleteHomepageStaticSlot,
  deleteItemFromHomepageShowcaseSection,
  deleteOrArchiveShopCategory,
  deleteShopBanner,
  deleteShopEnquiry,
  deleteShopMediaAsset,
  deleteShopProduct,
  deleteShopRedirect,
  duplicateHomepageShowcaseSection,
  getHomepageShowcaseAdmin,
  getHomepageShowcaseServiceCatalog,
  getPublicHomepageProductShowcase,
  getPublicShopConfig,
  getPublicShopProductDetail,
  getShopBannerById,
  getShopOverviewMetrics,
  getShopProductById,
  getShopSettings,
  getShopStorefrontPreviewData,
  listShopBanners,
  listShopCategories,
  listShopEnquiries,
  listShopMedia,
  listShopProducts,
  listShopRedirects,
  notifyShopSeoChanged,
  publishAllPendingShopBanners,
  publishShopBanner,
  queryPublicShopCatalog,
  reorderHomepageShowcaseItems,
  reorderHomepageShowcaseSections,
  reorderHomepageStaticSlots,
  reorderItemsInHomepageShowcaseSection,
  reorderShopBanners,
  toggleHomepageShowcaseItemStatus,
  toggleItemStatusInHomepageShowcaseSection,
  updateHomepageShowcaseConfig,
  updateHomepageShowcaseItem,
  updateHomepageShowcaseSection,
  updateHomepageStaticSlot,
  updateItemInHomepageShowcaseSection,
  updateShopBanner,
  updateShopCategory,
  updateShopEnquiry,
  updateShopMediaMetadata,
  updateShopProduct,
  updateShopRedirect,
  updateShopSettingsSection,
} from '../services/shopStorage';
import { onRepairPricesChanged } from './repairPrices';
import { getShopCapabilitiesForRole } from '../../../src/types/shop';
import {
  getOrganizationJsonLd,
  getShopProductJsonLd,
  getShopStorefrontJsonLd,
  getWebSiteJsonLd,
  validateShopProductSeoAeo,
} from '../../../src/lib/seo';
import { generateDynamicSitemapSnapshot, invalidateShopSitemapCache } from './seo';

onRepairPricesChanged(() => {
  notifyShopSeoChanged();
});

const router = Router();

const SHOP_ACCESS_ROLES = ['SUPER_ADMIN', 'ADMIN', 'RECEPTIONIST'];
const SHOP_ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN'];

const ALLOWED_SHOP_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const MAX_SHOP_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

const shopImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_SHOP_IMAGE_BYTES },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_SHOP_IMAGE_MIMES.has(file.mimetype)) {
      cb(null, true);
    } else {
      cb(
        new Error(
          `Unsupported image format (${file.mimetype}). Only JPG, PNG, WEBP, and GIF images are permitted.`
        )
      );
    }
  },
});

function hasValidImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'image/gif') {
    const sig = buffer.subarray(0, 6).toString('ascii');
    return sig === 'GIF87a' || sig === 'GIF89a';
  }
  return false;
}

function saveShopImageLocally(buffer: Buffer, mimeType: string) {
  if (!isLocalSnapshotEnabled()) {
    const err: any = new Error(
      'Cloud media storage (Cloudinary) is not configured in this production environment. Please set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.'
    );
    err.status = 503;
    throw err;
  }
  const uploadsDir = path.join(process.cwd(), 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  const extMap: Record<string, string> = {
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
  };
  const ext = extMap[mimeType] || '.jpg';
  const filename = `shop-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  const fullPath = path.join(uploadsDir, filename);
  fs.writeFileSync(fullPath, buffer);
  return {
    url: `/uploads/${filename}`,
    secureUrl: `/uploads/${filename}`,
    publicId: filename,
    format: ext.replace('.', ''),
    bytes: buffer.length,
  };
}

// ============================================================================
// PUBLIC SHOP ENDPOINTS (ONLY PUBLISHED PRODUCTS & ACTIVE CATEGORIES)
// ============================================================================

export const publicShopRouter = Router();

// Shared sliding-window IP limiter for public WhatsApp enquiry initiation tracking
const enquiryTrackWindowMs = 10 * 60 * 1000;
const enquiryTrackMaxPerWindow = 40;

async function checkEnquiryTrackRateLimit(
  req: Request
): Promise<{ allowed: boolean; retryAfterSeconds?: number }> {
  const clientIp = extractTrustedClientIp(req);
  const res = await checkSharedRateLimit({
    bucket: 'shop-enquiry-track',
    key: clientIp,
    maxRequests: enquiryTrackMaxPerWindow,
    windowMs: enquiryTrackWindowMs,
    policy: 'degraded_memory',
  });
  return {
    allowed: res.allowed,
    retryAfterSeconds: res.retryAfterSeconds,
  };
}

const PUBLIC_SHOP_CACHE_CONTROL = 'public, max-age=0, must-revalidate';

async function handleGetPublicProducts(req: Request, res: Response) {
  try {
    const cacheKey = `shop-public:products:${String(req.query.category || '')}:${String(req.query.categoryId || '')}:${String(req.query.brand || '')}:${String(req.query.availability || '')}:${String(req.query.search || '').slice(0, 80)}`;
    const { value: products, status: cacheStatus } = await serverCache.getOrSet(
      cacheKey,
      { namespace: 'shop-public', ttlMs: 30_000, staleTtlMs: 120_000 },
      () =>
        listShopProducts({
          publicOnly: true,
          category: req.query.category ? String(req.query.category) : undefined,
          categoryId: req.query.categoryId ? String(req.query.categoryId) : undefined,
          brand: req.query.brand ? String(req.query.brand) : undefined,
          availabilityStatus: req.query.availability ? String(req.query.availability) : undefined,
          search: req.query.search ? String(req.query.search) : undefined,
        })
    );
    return sendJsonWithEtag(req, res, products, {
      cacheControl: PUBLIC_SHOP_CACHE_CONTROL,
      cacheStatus,
    });
  } catch (err: any) {
    const status = err?.status === 503 ? 503 : 500;
    console.error('[PUBLIC SHOP PRODUCTS ERROR]', { status, message: err?.message || 'Unknown error' });
    return res.status(status).json({
      error:
        status === 503
          ? 'Shop catalog database is temporarily unavailable.'
          : 'Failed to retrieve public shop products.',
    });
  }
}

async function handleGetPublicProductByIdOrSlug(req: Request, res: Response) {
  try {
    const slugKey = String(req.params.idOrSlug || '');
    const { value: detail, status: cacheStatus } = await serverCache.getOrSet(
      `shop-public:detail:${slugKey}`,
      { namespace: 'shop-public', ttlMs: 30_000, staleTtlMs: 120_000 },
      () => getPublicShopProductDetail(slugKey)
    );
    if (!detail) {
      return res.status(404).json({ error: 'Published product not found.' });
    }
    if (detail.redirectTo && !detail.product) {
      return sendJsonWithEtag(
        req,
        res,
        {
          redirectTo: detail.redirectTo,
          statusCode: detail.redirectStatusCode || 301,
        },
        { cacheControl: PUBLIC_SHOP_CACHE_CONTROL, cacheStatus }
      );
    }
    if (!detail.product) {
      return res.status(404).json({ error: 'Published product not found.' });
    }
    return sendJsonWithEtag(
      req,
      res,
      {
        ...detail.product,
        product: detail.product,
        relatedProducts: detail.relatedProducts,
      },
      { cacheControl: PUBLIC_SHOP_CACHE_CONTROL, cacheStatus }
    );
  } catch (err: any) {
    const status = err?.status === 503 ? 503 : 500;
    console.error('[PUBLIC SHOP PRODUCT DETAIL ERROR]', { status, message: err?.message || 'Unknown error' });
    return res.status(status).json({
      error:
        status === 503
          ? 'Shop catalog database is temporarily unavailable.'
          : 'Failed to retrieve product details.',
    });
  }
}

async function handleGetPublicCategories(req: Request, res: Response) {
  try {
    const { value: mapped, status: cacheStatus } = await serverCache.getOrSet(
      'shop-public:categories',
      { namespace: 'shop-public', ttlMs: 30_000, staleTtlMs: 120_000 },
      async () => {
        const [categories, publishedProducts] = await Promise.all([
          listShopCategories({ activeOnly: true, skipProductCounts: true }),
          listShopProducts({ publicOnly: true }),
        ]);

        const publishedCounts = new Map<string, number>();
        const publishedCountsByName = new Map<string, number>();
        for (const p of publishedProducts) {
          if (p.categoryId) {
            publishedCounts.set(p.categoryId, (publishedCounts.get(p.categoryId) || 0) + 1);
          } else if (p.category) {
            const k = p.category.trim().toLowerCase();
            publishedCountsByName.set(k, (publishedCountsByName.get(k) || 0) + 1);
          }
        }

        return categories.map((cat) => ({
          ...cat,
          productCount:
            (publishedCounts.get(cat.id) || 0) +
            (publishedCountsByName.get(cat.name.trim().toLowerCase()) || 0),
        }));
      }
    );

    return sendJsonWithEtag(req, res, mapped, {
      cacheControl: PUBLIC_SHOP_CACHE_CONTROL,
      cacheStatus,
    });
  } catch (err: any) {
    const status = err?.status === 503 ? 503 : 500;
    console.error('[PUBLIC SHOP CATEGORIES ERROR]', { status, message: err?.message || 'Unknown error' });
    return res.status(status).json({
      error:
        status === 503
          ? 'Shop categories database is temporarily unavailable.'
          : 'Failed to retrieve public shop categories.',
    });
  }
}

async function handleGetPublicBanners(req: Request, res: Response) {
  try {
    const cacheKey = `shop-public:banners:${String(req.query.placement || '')}:${String(req.query.categoryId || '')}`;
    const { value: banners, status: cacheStatus } = await serverCache.getOrSet(
      cacheKey,
      { namespace: 'shop-public', ttlMs: 30_000, staleTtlMs: 120_000 },
      () =>
        listShopBanners({
          placement: req.query.placement ? String(req.query.placement) : undefined,
          categoryId: req.query.categoryId ? String(req.query.categoryId) : undefined,
          activeEligibleOnly: true,
        })
    );
    return sendJsonWithEtag(req, res, banners, {
      cacheControl: PUBLIC_SHOP_CACHE_CONTROL,
      cacheStatus,
    });
  } catch (err: any) {
    const status = err?.status === 503 ? 503 : 500;
    console.error('[PUBLIC SHOP BANNERS ERROR]', { status, message: err?.message || 'Unknown error' });
    return res.status(status).json({
      error:
        status === 503
          ? 'Shop banners database is temporarily unavailable.'
          : 'Failed to retrieve public shop banners.',
    });
  }
}

async function handleGetPublicCatalog(req: Request, res: Response) {
  try {
    const cacheKey = `shop-public:catalog:${String(req.query.search || '').slice(0, 60)}:${String(req.query.category || '')}:${String(req.query.categoryId || '')}:${String(req.query.brand || '')}:${String(req.query.model || '')}:${String(req.query.availability || '')}:${String(req.query.minPrice || '')}:${String(req.query.maxPrice || '')}:${String(req.query.sort || '')}:${String(req.query.featured || '')}:${String(req.query.page || '1')}:${String(req.query.limit || '')}`;
    const { value: catalog, status: cacheStatus } = await serverCache.getOrSet(
      cacheKey,
      { namespace: 'shop-public', ttlMs: 30_000, staleTtlMs: 120_000 },
      () =>
        queryPublicShopCatalog({
          search: req.query.search ? String(req.query.search) : undefined,
          category: req.query.category ? String(req.query.category) : undefined,
          categoryId: req.query.categoryId ? String(req.query.categoryId) : undefined,
          brand: req.query.brand ? String(req.query.brand) : undefined,
          model: req.query.model ? String(req.query.model) : undefined,
          availability: req.query.availability ? String(req.query.availability) : undefined,
          minPrice:
            req.query.minPrice !== undefined && req.query.minPrice !== ''
              ? Number(req.query.minPrice)
              : undefined,
          maxPrice:
            req.query.maxPrice !== undefined && req.query.maxPrice !== ''
              ? Number(req.query.maxPrice)
              : undefined,
          sort: req.query.sort ? String(req.query.sort) : undefined,
          featuredOnly: String(req.query.featured || 'false') === 'true',
          page: req.query.page ? Number(req.query.page) : 1,
          limit: req.query.limit ? Number(req.query.limit) : undefined,
        })
    );
    return sendJsonWithEtag(req, res, catalog, {
      cacheControl: PUBLIC_SHOP_CACHE_CONTROL,
      cacheStatus,
    });
  } catch (err: any) {
    const status = err?.status === 503 ? 503 : 500;
    console.error('[PUBLIC SHOP CATALOG ERROR]', { status, message: err?.message || 'Unknown error' });
    return res.status(status).json({
      error:
        status === 503
          ? 'Shop storefront catalog database is temporarily unavailable.'
          : 'Failed to retrieve public shop storefront catalog.',
    });
  }
}

async function handleTrackPublicEnquiry(req: Request, res: Response) {
  try {
    const rate = await checkEnquiryTrackRateLimit(req);
    if (!rate.allowed) {
      if (rate.retryAfterSeconds) {
        res.setHeader('Retry-After', String(rate.retryAfterSeconds));
      }
      return res.status(429).json({ error: 'Too many enquiry tracking requests. Please try again shortly.' });
    }
    const created = await createShopEnquiryInitiation({
      productId: req.body?.productId,
      productTitle: req.body?.productTitle,
      productSlug: req.body?.productSlug,
      productSku: req.body?.productSku,
      productUrl: req.body?.productUrl,
      categoryName: req.body?.categoryName,
      whatsappMessage: req.body?.whatsappMessage,
      source: req.body?.source,
    });
    return res.status(201).json({ success: true, enquiryId: created.id });
  } catch (err: any) {
    const status = typeof err?.status === 'number' ? err.status : 500;
    if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to record enquiry initiation.' });
  }
}

async function handleGetPublicShopConfig(req: Request, res: Response) {
  try {
    const { value: config, status: cacheStatus } = await serverCache.getOrSet(
      'shop-public:config',
      { namespace: 'shop-public', ttlMs: 30_000, staleTtlMs: 120_000 },
      () => getPublicShopConfig()
    );
    return sendJsonWithEtag(req, res, config, {
      cacheControl: PUBLIC_SHOP_CACHE_CONTROL,
      cacheStatus,
    });
  } catch (err: any) {
    const status = err?.status === 503 ? 503 : 500;
    console.error('[PUBLIC SHOP CONFIG ERROR]', { status, message: err?.message || 'Unknown error' });
    return res.status(status).json({
      error:
        status === 503
          ? 'Shop storefront configuration database is temporarily unavailable.'
          : 'Failed to retrieve storefront configuration.',
    });
  }
}

async function handleGetPublicHomepageShowcase(req: Request, res: Response) {
  try {
    const { value: showcase, status: cacheStatus } = await serverCache.getOrSet(
      'shop-public:homepage-showcase',
      { namespace: 'shop-public', ttlMs: 30_000, staleTtlMs: 120_000 },
      () => getPublicHomepageProductShowcase()
    );
    return sendJsonWithEtag(req, res, showcase, {
      cacheControl: PUBLIC_SHOP_CACHE_CONTROL,
      cacheStatus,
    });
  } catch (err: any) {
    const status = err?.status === 503 ? 503 : 500;
    console.error('[PUBLIC HOMEPAGE SHOWCASE ERROR]', {
      status,
      message: err?.message || 'Unknown error',
    });
    return res.status(status).json({
      error:
        status === 503
          ? 'Homepage product showcase database is temporarily unavailable.'
          : 'Failed to retrieve homepage product showcase.',
    });
  }
}

publicShopRouter.get('/config', handleGetPublicShopConfig);
publicShopRouter.get('/products', handleGetPublicProducts);
publicShopRouter.get('/products/:idOrSlug', handleGetPublicProductByIdOrSlug);
publicShopRouter.get('/categories', handleGetPublicCategories);
publicShopRouter.get('/banners', handleGetPublicBanners);
publicShopRouter.get('/catalog', handleGetPublicCatalog);
publicShopRouter.get('/homepage-showcase', handleGetPublicHomepageShowcase);
publicShopRouter.post('/enquiries/track', handleTrackPublicEnquiry);

router.get('/public/config', handleGetPublicShopConfig);
router.get('/public/products', handleGetPublicProducts);
router.get('/public/products/:idOrSlug', handleGetPublicProductByIdOrSlug);
router.get('/public/categories', handleGetPublicCategories);
router.get('/public/banners', handleGetPublicBanners);
router.get('/public/catalog', handleGetPublicCatalog);
router.get('/public/homepage-showcase', handleGetPublicHomepageShowcase);
router.post('/public/enquiries/track', handleTrackPublicEnquiry);

// ============================================================================
// AUTHENTICATED INTERNAL SHOP MANAGEMENT ENDPOINTS
// ============================================================================

router.get(
  '/capabilities',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    return res.json({
      role: normalizeRole(req.user?.role),
      capabilities: getShopCapabilitiesForRole(req.user?.role),
    });
  }
);

router.get(
  '/overview',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (_req: AuthRequest, res: Response) => {
    try {
      const metrics = await getShopOverviewMetrics();
      return res.json(metrics);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to load Shop overview metrics.' });
    }
  }
);

// --- PRODUCTS ---

router.get(
  '/products',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const products = await listShopProducts({
        status: req.query.status ? String(req.query.status) : undefined,
        categoryId: req.query.categoryId ? String(req.query.categoryId) : undefined,
        category: req.query.category ? String(req.query.category) : undefined,
        availabilityStatus: req.query.availabilityStatus ? String(req.query.availabilityStatus) : undefined,
        brand: req.query.brand ? String(req.query.brand) : undefined,
        search: req.query.search ? String(req.query.search) : undefined,
      });
      return res.json({ products, total: products.length });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to load Shop products.' });
    }
  }
);

router.get(
  '/products/:id',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const product = await getShopProductById(req.params.id, false);
      if (!product) {
        return res.status(404).json({ error: 'Product not found.' });
      }
      return res.json(product);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to load product.' });
    }
  }
);

router.post(
  '/products',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const role = normalizeRole(req.user?.role);
      const caps = getShopCapabilitiesForRole(role);
      const requestedStatus = req.body?.status ? String(req.body.status).trim().toUpperCase() : 'DRAFT';

      if (!caps.canPublishProducts && requestedStatus !== 'DRAFT') {
        await logAuditFromRequest(req, {
          action: 'SHOP_PRODUCT_CREATE_DENIED',
          resource: 'ShopProduct',
          status: 'DENIED',
          details: `Receptionist attempted to create product directly with status ${requestedStatus}`,
        });
        return res.status(403).json({
          error: 'Only Super Admin or Admin can publish, unpublish, or archive products. Save new products as Draft.',
        });
      }

      const payload = {
        ...req.body,
        status: caps.canPublishProducts ? requestedStatus : 'DRAFT',
      };

      const created = await createShopProduct(payload, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_PRODUCT_CREATED',
        resource: 'ShopProduct',
        resourceId: created.id,
        details: `Created Shop product "${created.name}" (${created.status})`,
        newValue: { id: created.id, name: created.name, slug: created.slug, sku: created.sku, status: created.status },
      });

      return res.status(201).json({ ...created, product: created });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to create product.' });
    }
  }
);

router.put(
  '/products/:id',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const role = normalizeRole(req.user?.role);
      const caps = getShopCapabilitiesForRole(role);
      const existing = await getShopProductById(req.params.id, false);
      if (!existing) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      let sanitizedInput = { ...req.body };

      if (!caps.canPublishProducts) {
        const requestedStatus =
          req.body?.status !== undefined ? String(req.body.status).trim().toUpperCase() : existing.status;

        if (requestedStatus !== existing.status) {
          await logAuditFromRequest(req, {
            action: 'SHOP_PRODUCT_STATUS_DENIED',
            resource: 'ShopProduct',
            resourceId: existing.id,
            status: 'DENIED',
            details: `Receptionist attempted status transition ${existing.status} -> ${requestedStatus}`,
          });
          return res.status(403).json({
            error: 'Only Super Admin or Admin can publish, unpublish, or archive products.',
          });
        }

        // Strip privileged status/publishing flags for Receptionist updates
        delete sanitizedInput.status;
        delete sanitizedInput.publishedAt;
      }

      const updated = await updateShopProduct(req.params.id, sanitizedInput, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_PRODUCT_UPDATED',
        resource: 'ShopProduct',
        resourceId: updated.id,
        details: `Updated Shop product "${updated.name}"`,
        previousValue: { name: existing.name, status: existing.status, price: existing.price },
        newValue: { name: updated.name, status: updated.status, price: updated.price },
      });

      return res.json({ ...updated, product: updated });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update product.' });
    }
  }
);

router.patch(
  '/products/:id/status',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const nextStatus = String(req.body?.status || '').trim().toUpperCase();
      if (!['DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED'].includes(nextStatus)) {
        return res.status(400).json({ error: 'Invalid product status. Must be DRAFT, PUBLISHED, UNPUBLISHED, or ARCHIVED.' });
      }
      const existing = await getShopProductById(req.params.id, false);
      if (!existing) {
        return res.status(404).json({ error: 'Product not found.' });
      }

      const updated = await updateShopProduct(req.params.id, { status: nextStatus }, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_PRODUCT_STATUS_CHANGED',
        resource: 'ShopProduct',
        resourceId: updated.id,
        details: `Changed product "${updated.name}" status from ${existing.status} to ${updated.status}`,
        previousValue: { status: existing.status },
        newValue: { status: updated.status },
      });

      return res.json({ ...updated, product: updated });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update product status.' });
    }
  }
);

router.delete(
  '/products/:id',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const existing = await getShopProductById(req.params.id, false);
      if (!existing) {
        return res.status(404).json({ error: 'Product not found.' });
      }
      await deleteShopProduct(req.params.id, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_PRODUCT_DELETED',
        resource: 'ShopProduct',
        resourceId: req.params.id,
        details: `Deleted Shop product "${existing.name}"`,
        previousValue: { id: existing.id, name: existing.name, sku: existing.sku },
      });
      return res.json({ success: true, message: 'Product deleted.' });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to delete product.' });
    }
  }
);

// --- CATEGORIES ---

router.get(
  '/categories',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const includeArchived = String(req.query.includeArchived || 'false') === 'true';
      const categories = await listShopCategories({ includeArchived });
      return res.json({ categories, total: categories.length });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to load product categories.' });
    }
  }
);

router.post(
  '/categories',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const created = await createShopCategory(req.body, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_CATEGORY_CREATED',
        resource: 'ShopCategory',
        resourceId: created.id,
        details: `Created Shop category "${created.name}"`,
        newValue: { id: created.id, name: created.name, slug: created.slug },
      });
      return res.status(201).json({ ...created, category: created });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to create category.' });
    }
  }
);

router.put(
  '/categories/:id',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const updated = await updateShopCategory(req.params.id, req.body, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_CATEGORY_UPDATED',
        resource: 'ShopCategory',
        resourceId: updated.id,
        details: `Updated Shop category "${updated.name}"`,
      });
      return res.json({ ...updated, category: updated });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update category.' });
    }
  }
);

router.patch(
  '/categories/:id/archive',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const archive = Boolean(req.body?.archive);
      if (archive) {
        const result = await deleteOrArchiveShopCategory(
          req.params.id,
          { archiveOnly: true },
          req.user || {}
        );
        await logAuditFromRequest(req, {
          action: 'SHOP_CATEGORY_ARCHIVED',
          resource: 'ShopCategory',
          resourceId: req.params.id,
          details: `Archived Shop category (${req.params.id})`,
        });
        return res.json({ success: true, ...result });
      }
      const restored = await updateShopCategory(
        req.params.id,
        { isArchived: false, status: 'ACTIVE' },
        req.user || {}
      );
      await logAuditFromRequest(req, {
        action: 'SHOP_CATEGORY_RESTORED',
        resource: 'ShopCategory',
        resourceId: restored.id,
        details: `Restored Shop category "${restored.name}"`,
      });
      return res.json({ success: true, category: restored });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update category archival state.' });
    }
  }
);

router.delete(
  '/categories/:id',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const reassignToCategoryId =
        req.body?.reassignToCategoryId ||
        req.body?.reassignToId ||
        (req.query.reassignToCategoryId as string | undefined) ||
        (req.query.reassignToId as string | undefined) ||
        null;
      const archiveOnly =
        Boolean(req.body?.archiveOnly) || String(req.query.archiveOnly || 'false') === 'true';

      const result = await deleteOrArchiveShopCategory(
        req.params.id,
        { reassignToCategoryId, archiveOnly },
        req.user || {}
      );

      await logAuditFromRequest(req, {
        action: result.action === 'ARCHIVED' ? 'SHOP_CATEGORY_ARCHIVED' : 'SHOP_CATEGORY_DELETED',
        resource: 'ShopCategory',
        resourceId: req.params.id,
        details: `Category ${result.action.toLowerCase()} (reassigned ${result.reassignedCount} product(s))`,
      });

      return res.json({ success: true, ...result });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
      return res.status(status).json({
        error: status < 500 && err?.message ? err.message : 'Failed to delete category.',
        code: err?.code,
        productCount: err?.productCount,
      });
    }
  }
);

// --- MEDIA LIBRARY ---

router.get(
  '/media',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const media = await listShopMedia({
        entityType: req.query.entityType ? String(req.query.entityType) : undefined,
        search: req.query.search ? String(req.query.search) : undefined,
      });
      return res.json({ media, total: media.length });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to load Shop media library.' });
    }
  }
);

router.post(
  '/media/upload',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  (req: AuthRequest, res: Response, next) => {
    shopImageUpload.fields([
      { name: 'image', maxCount: 1 },
      { name: 'file', maxCount: 1 },
    ])(req as any, res as any, (err: any) => {
      if (err) {
        const msg =
          err.code === 'LIMIT_FILE_SIZE'
            ? 'Image file exceeds the 5MB maximum upload limit.'
            : err.message || 'Invalid image upload.';
        return res.status(400).json({ error: msg });
      }
      const filesMap = (req as any).files as Record<string, Express.Multer.File[]> | undefined;
      if (!req.file && filesMap) {
        (req as any).file = filesMap.image?.[0] || filesMap.file?.[0];
      }
      next();
    });
  },
  async (req: AuthRequest, res: Response) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No image file provided.' });
      }

      if (!hasValidImageMagicBytes(req.file.buffer, req.file.mimetype)) {
        return res.status(400).json({
          error: 'Uploaded file signature does not match a valid JPG, PNG, WEBP, or GIF image.',
        });
      }

      const entityTypeRaw = String(req.body?.entityType || 'PRODUCT').toUpperCase();
      const entityType = ['PRODUCT', 'CATEGORY', 'BANNER', 'LIBRARY'].includes(entityTypeRaw)
        ? (entityTypeRaw as 'PRODUCT' | 'CATEGORY' | 'BANNER' | 'LIBRARY')
        : 'PRODUCT';

      if (
        (entityType === 'CATEGORY' || entityType === 'BANNER') &&
        !SHOP_ADMIN_ROLES.includes(normalizeRole(req.user?.role))
      ) {
        return res.status(403).json({
          error: `Only Super Admin or Admin can upload ${entityType.toLowerCase()} assets.`,
        });
      }

      const folder = entityType === 'BANNER' ? 'mts_lab/banners' : 'mts_lab/products';
      let uploaded: {
        url: string;
        secureUrl: string;
        publicId: string | null;
        format: string;
        bytes: number;
        width?: number | null;
        height?: number | null;
        storageProvider: 'CLOUDINARY' | 'LOCAL_STORAGE';
      };

      if (isCloudinaryConfigured()) {
        const result = await uploadToCloudinary(req.file.buffer, {
          folder,
          resourceType: 'image',
        });
        uploaded = {
          url: result.secure_url,
          secureUrl: result.secure_url,
          publicId: result.public_id,
          format: result.format,
          bytes: result.bytes,
          width: result.width,
          height: result.height,
          storageProvider: 'CLOUDINARY',
        };
      } else {
        const local = saveShopImageLocally(req.file.buffer, req.file.mimetype);
        uploaded = {
          ...local,
          width: Number(req.body?.width) || null,
          height: Number(req.body?.height) || null,
          storageProvider: 'LOCAL_STORAGE',
        };
      }

      const created = await createShopMediaRecord(
        {
          url: uploaded.url,
          secureUrl: uploaded.secureUrl,
          publicId: uploaded.publicId,
          storageProvider: uploaded.storageProvider,
          folder,
          fileName: req.file.originalname,
          mimeType: req.file.mimetype,
          format: uploaded.format,
          bytes: uploaded.bytes,
          width: uploaded.width ?? null,
          height: uploaded.height ?? null,
          altText: req.body?.altText || null,
          caption: req.body?.caption || null,
          entityType,
          entityId: req.body?.entityId || null,
        },
        req.user || {}
      );

      await logAuditFromRequest(req, {
        action: 'SHOP_MEDIA_UPLOADED',
        resource: 'ShopMedia',
        resourceId: created.id,
        details: `Uploaded Shop image "${created.fileName || created.id}" (${created.storageProvider})`,
      });

      return res.status(201).json({ ...created, media: created });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to upload image.' });
    }
  }
);

router.patch(
  '/media/:id',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const updated = await updateShopMediaMetadata(
        req.params.id,
        {
          altText: req.body?.altText,
          caption: req.body?.caption,
          entityType: req.body?.entityType,
        },
        req.user || {}
      );
      return res.json(updated);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update media metadata.' });
    }
  }
);

router.post(
  '/media/cleanup-unattached',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const mediaIds = Array.isArray(req.body?.mediaIds) ? req.body.mediaIds.map(String) : [];
      const result = await cleanupUnattachedShopMedia(mediaIds, req.user || {});
      return res.json({ success: true, ...result });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to clean up unattached media.' });
    }
  }
);

router.delete(
  '/media/:id',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      await deleteShopMediaAsset(req.params.id, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_MEDIA_DELETED',
        resource: 'ShopMedia',
        resourceId: req.params.id,
        details: `Deleted Shop media asset (${req.params.id})`,
      });
      return res.json({ success: true, message: 'Media asset deleted.' });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to delete media asset.' });
    }
  }
);

// --- BANNER MANAGEMENT ---

router.get(
  '/banners',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const banners = await listShopBanners({
        placement: req.query.placement ? String(req.query.placement) : undefined,
        status: req.query.status ? String(req.query.status) : undefined,
      });
      return res.json({ banners, total: banners.length });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to load Shop banners.' });
    }
  }
);

router.post(
  '/banners',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const created = await createShopBanner(req.body, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_BANNER_CREATED',
        resource: 'ShopBanner',
        resourceId: created.id,
        details: `Created Shop banner "${created.title}" (${created.placement})`,
        newValue: { id: created.id, title: created.title, placement: created.placement, status: created.status },
      });
      return res.status(201).json({ ...created, banner: created });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to create banner.' });
    }
  }
);

router.patch(
  '/banners/reorder',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds.map(String) : [];
      const banners = await reorderShopBanners(orderedIds, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_BANNER_REORDERED',
        resource: 'ShopBanner',
        details: `Reordered ${banners.length} Shop banner(s)`,
      });
      return res.json({ banners, total: banners.length });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to reorder banners.' });
    }
  }
);

router.put(
  '/banners/:id',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const updated = await updateShopBanner(req.params.id, req.body, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_BANNER_UPDATED',
        resource: 'ShopBanner',
        resourceId: updated.id,
        details: `Updated Shop banner "${updated.title}"`,
      });
      return res.json({ ...updated, banner: updated });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update banner.' });
    }
  }
);

router.post(
  '/banners/publish-all',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await publishAllPendingShopBanners(req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_BANNERS_PUBLISHED_ALL',
        resource: 'ShopBanner',
        details: `Published ${result.publishedCount} pending Shop banner(s)`,
      });
      return res.json(result);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to publish pending banners.' });
    }
  }
);

router.post(
  '/banners/:id/publish',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const published = await publishShopBanner(req.params.id, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_BANNER_PUBLISHED',
        resource: 'ShopBanner',
        resourceId: published.id,
        details: `Published Shop banner "${published.title}"`,
      });
      return res.json({ ...published, banner: published });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to publish banner.' });
    }
  }
);

router.patch(
  '/banners/:id/status',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const existing = await getShopBannerById(req.params.id);
      if (!existing) {
        return res.status(404).json({ error: 'Banner not found.' });
      }
      const nextStatus = String(req.body?.status || (existing.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE'))
        .trim()
        .toUpperCase();
      const updated = await updateShopBanner(req.params.id, { status: nextStatus }, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_BANNER_STATUS_CHANGED',
        resource: 'ShopBanner',
        resourceId: updated.id,
        details: `Changed banner "${updated.title}" status to ${updated.status}`,
      });
      return res.json({ ...updated, banner: updated });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update banner status.' });
    }
  }
);

router.delete(
  '/banners/:id',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const existing = await getShopBannerById(req.params.id);
      if (!existing) {
        return res.status(404).json({ error: 'Banner not found.' });
      }
      await deleteShopBanner(req.params.id, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_BANNER_DELETED',
        resource: 'ShopBanner',
        resourceId: req.params.id,
        details: `Deleted Shop banner "${existing.title}"`,
      });
      return res.json({ success: true, message: 'Banner deleted.' });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to delete banner.' });
    }
  }
);

// --- PRODUCT ENQUIRY INBOX (WHATSAPP INITIATIONS) ---

router.get(
  '/enquiries',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const [all, filtered] = await Promise.all([
        listShopEnquiries(),
        listShopEnquiries({
          status: req.query.status ? String(req.query.status) : undefined,
          productId: req.query.productId ? String(req.query.productId) : undefined,
          search: req.query.search ? String(req.query.search) : undefined,
          fromDate: req.query.fromDate ? String(req.query.fromDate) : undefined,
          toDate: req.query.toDate ? String(req.query.toDate) : undefined,
        }),
      ]);

      const counts = {
        total: all.length,
        NEW: all.filter((e) => e.status === 'NEW').length,
        CONTACTED: all.filter((e) => e.status === 'CONTACTED').length,
        FOLLOW_UP: all.filter((e) => e.status === 'FOLLOW_UP').length,
        RESOLVED: all.filter((e) => e.status === 'RESOLVED').length,
      };

      return res.json({ enquiries: filtered, total: filtered.length, counts });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to load product enquiries.' });
    }
  }
);

router.patch(
  '/enquiries/:id',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const updated = await updateShopEnquiry(
        req.params.id,
        {
          status: req.body?.status,
          internalNotes: req.body?.internalNotes,
        },
        req.user || {}
      );
      await logAuditFromRequest(req, {
        action: 'SHOP_ENQUIRY_UPDATED',
        resource: 'ShopEnquiry',
        resourceId: updated.id,
        details: `Updated product enquiry "${updated.productTitle}" status to ${updated.status}`,
      });
      return res.json({ ...updated, enquiry: updated });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update product enquiry.' });
    }
  }
);

router.delete(
  '/enquiries/:id',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      await deleteShopEnquiry(req.params.id, req.user || {});
      return res.json({ success: true, message: 'Enquiry log removed.' });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to remove enquiry log.' });
    }
  }
);

// --- INTERNAL STOREFRONT PREVIEW (DRAFT + SCHEDULED ELIGIBILITY TESTING) ---

router.get(
  '/preview',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const includeDrafts = String(req.query.includeDrafts || 'true') === 'true';
      const data = await getShopStorefrontPreviewData(includeDrafts);
      return res.json(data);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to load Storefront Preview data.' });
    }
  }
);

// --- PHASE 3: HOMEPAGE SECTIONS ---

router.get(
  '/homepage-sections',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (_req: AuthRequest, res: Response) => {
    try {
      const settings = await getShopSettings();
      return res.json({
        homepageSections: settings.homepageSections,
        updatedAt: settings.updatedAt,
        updatedByName: settings.updatedByName,
      });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to load homepage sections.' });
    }
  }
);

router.put(
  '/homepage-sections',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const sectionsPayload = Array.isArray(req.body?.homepageSections)
        ? req.body.homepageSections
        : Array.isArray(req.body)
        ? req.body
        : null;
      if (!sectionsPayload) {
        return res.status(400).json({ error: 'homepageSections array is required.' });
      }
      const updated = await updateShopSettingsSection('homepageSections', sectionsPayload, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SECTIONS_UPDATED',
        resource: 'ShopSettings',
        resourceId: 'default',
        details: 'Updated storefront homepage section ordering & visibility',
      });
      return res.json({
        homepageSections: updated.homepageSections,
        updatedAt: updated.updatedAt,
        updatedByName: updated.updatedByName,
      });
    } catch (err: any) {
      console.error("[API ERROR]", err);
    return res.status(500).json({ error: 'Failed to update homepage sections.' });
    }
  }
);

// --- HOMEPAGE SHOWCASE & SECTION BUILDER (MULTI-SECTION + SERVICES + STATIC SLOTS) ---

router.get(
  '/homepage-showcase',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (_req: AuthRequest, res: Response) => {
    try {
      const payload = await getHomepageShowcaseAdmin();
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to load Homepage Product Showcase.' });
    }
  }
);

router.get(
  '/homepage-showcase/services',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const all = await getHomepageShowcaseServiceCatalog();
      const statusFilter = req.query.status ? String(req.query.status).trim().toUpperCase() : 'ALL';
      const categoryFilter = req.query.category ? String(req.query.category).trim().toLowerCase() : '';
      const brandFilter = req.query.brand ? String(req.query.brand).trim().toLowerCase() : '';
      const search = req.query.search ? String(req.query.search).trim().toLowerCase() : '';

      let filtered = all;
      if (statusFilter === 'ACTIVE' || statusFilter === 'INACTIVE') {
        filtered = filtered.filter((s) => s.status === statusFilter);
      }
      if (categoryFilter && categoryFilter !== 'all') {
        filtered = filtered.filter((s) => s.category.toLowerCase() === categoryFilter);
      }
      if (brandFilter && brandFilter !== 'all') {
        filtered = filtered.filter((s) => s.brand.toLowerCase() === brandFilter);
      }
      if (search) {
        filtered = filtered.filter((s) => {
          const hay = `${s.brand} ${s.model} ${s.category} ${s.serviceName} ${s.problem || ''}`.toLowerCase();
          return hay.includes(search);
        });
      }

      return res.json({ services: filtered, total: filtered.length });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to load repair services for showcase.' });
    }
  }
);

router.post(
  '/homepage-showcase/sections',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await createHomepageShowcaseSection(req.body || {}, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SECTION_CREATED',
        resource: 'ShopSettings',
        resourceId: result.sectionId,
        details: `Created Homepage Showcase section "${req.body?.title || 'Untitled'}"`,
      });
      return res.status(201).json(result);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to create showcase section.' });
    }
  }
);

router.patch(
  '/homepage-showcase/sections/reorder',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds.map(String) : [];
      if (orderedIds.length === 0) {
        return res.status(400).json({ error: 'orderedIds array is required.' });
      }
      const payload = await reorderHomepageShowcaseSections(orderedIds, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SECTIONS_REORDERED',
        resource: 'ShopSettings',
        resourceId: 'homepage-product-showcase',
        details: `Reordered ${orderedIds.length} Homepage Showcase section(s)`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to reorder showcase sections.' });
    }
  }
);

router.put(
  '/homepage-showcase/sections/:sectionId',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const payload = await updateHomepageShowcaseSection(
        req.params.sectionId,
        req.body || {},
        req.user || {}
      );
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SECTION_UPDATED',
        resource: 'ShopSettings',
        resourceId: req.params.sectionId,
        details: `Updated Homepage Showcase section (${req.params.sectionId})`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update showcase section.' });
    }
  }
);

router.post(
  '/homepage-showcase/sections/:sectionId/duplicate',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await duplicateHomepageShowcaseSection(req.params.sectionId, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SECTION_DUPLICATED',
        resource: 'ShopSettings',
        resourceId: result.sectionId,
        details: `Duplicated Homepage Showcase section (${req.params.sectionId} -> ${result.sectionId})`,
      });
      return res.status(201).json(result);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to duplicate showcase section.' });
    }
  }
);

router.delete(
  '/homepage-showcase/sections/:sectionId',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const payload = await deleteHomepageShowcaseSection(req.params.sectionId, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SECTION_DELETED',
        resource: 'ShopSettings',
        resourceId: req.params.sectionId,
        details: `Deleted Homepage Showcase section (${req.params.sectionId}) without touching source records`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to delete showcase section.' });
    }
  }
);

router.post(
  '/homepage-showcase/sections/:sectionId/items',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await addItemsToHomepageShowcaseSection(
        req.params.sectionId,
        req.body || {},
        req.user || {}
      );
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SECTION_ITEM_ADDED',
        resource: 'ShopSettings',
        resourceId: req.params.sectionId,
        details: `Added ${result.addedCount} item(s) to Homepage Showcase section (${req.params.sectionId})`,
      });
      return res.status(201).json(result.payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to add item(s) to section.' });
    }
  }
);

router.patch(
  '/homepage-showcase/sections/:sectionId/items/reorder',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds.map(String) : [];
      if (orderedIds.length === 0) {
        return res.status(400).json({ error: 'orderedIds array is required.' });
      }
      const payload = await reorderItemsInHomepageShowcaseSection(
        req.params.sectionId,
        orderedIds,
        req.user || {}
      );
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SECTION_ITEMS_REORDERED',
        resource: 'ShopSettings',
        resourceId: req.params.sectionId,
        details: `Reordered ${orderedIds.length} item(s) in section (${req.params.sectionId})`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to reorder section items.' });
    }
  }
);

router.put(
  '/homepage-showcase/sections/:sectionId/items/:itemId',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const payload = await updateItemInHomepageShowcaseSection(
        req.params.sectionId,
        req.params.itemId,
        req.body || {},
        req.user || {}
      );
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SECTION_ITEM_UPDATED',
        resource: 'ShopSettings',
        resourceId: req.params.itemId,
        details: `Updated item (${req.params.itemId}) in section (${req.params.sectionId})`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update section item.' });
    }
  }
);

router.patch(
  '/homepage-showcase/sections/:sectionId/items/:itemId/status',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const isActive =
        req.body?.isActive !== undefined ? Boolean(req.body.isActive) : undefined;
      const payload = await toggleItemStatusInHomepageShowcaseSection(
        req.params.sectionId,
        req.params.itemId,
        isActive,
        req.user || {}
      );
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SECTION_ITEM_STATUS',
        resource: 'ShopSettings',
        resourceId: req.params.itemId,
        details: `Toggled item (${req.params.itemId}) status in section (${req.params.sectionId})`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update item status.' });
    }
  }
);

router.delete(
  '/homepage-showcase/sections/:sectionId/items/:itemId',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const payload = await deleteItemFromHomepageShowcaseSection(
        req.params.sectionId,
        req.params.itemId,
        req.user || {}
      );
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SECTION_ITEM_REMOVED',
        resource: 'ShopSettings',
        resourceId: req.params.itemId,
        details: `Removed item (${req.params.itemId}) from section (${req.params.sectionId})`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to remove item from section.' });
    }
  }
);

// --- HOMEPAGE STATIC IMAGE SLOTS ---

router.post(
  '/homepage-showcase/static-slots',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await createHomepageStaticSlot(req.body || {}, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_STATIC_SLOT_CREATED',
        resource: 'ShopSettings',
        resourceId: result.slotId,
        details: `Created Homepage Static Image Slot "${req.body?.name || 'Untitled'}"`,
      });
      return res.status(201).json(result);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to create static image slot.' });
    }
  }
);

router.patch(
  '/homepage-showcase/static-slots/reorder',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds.map(String) : [];
      if (orderedIds.length === 0) {
        return res.status(400).json({ error: 'orderedIds array is required.' });
      }
      const payload = await reorderHomepageStaticSlots(orderedIds, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_STATIC_SLOTS_REORDERED',
        resource: 'ShopSettings',
        resourceId: 'homepage-product-showcase',
        details: `Reordered ${orderedIds.length} Homepage Static Image Slot(s)`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to reorder static image slots.' });
    }
  }
);

router.put(
  '/homepage-showcase/static-slots/:slotId',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const payload = await updateHomepageStaticSlot(req.params.slotId, req.body || {}, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_STATIC_SLOT_UPDATED',
        resource: 'ShopSettings',
        resourceId: req.params.slotId,
        details: `Updated Homepage Static Image Slot (${req.params.slotId})`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update static image slot.' });
    }
  }
);

router.delete(
  '/homepage-showcase/static-slots/:slotId',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const payload = await deleteHomepageStaticSlot(req.params.slotId, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_STATIC_SLOT_DELETED',
        resource: 'ShopSettings',
        resourceId: req.params.slotId,
        details: `Deleted Homepage Static Image Slot (${req.params.slotId}) without deleting shared media`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to delete static image slot.' });
    }
  }
);

// --- BACKWARDS-COMPATIBLE SINGLE-SECTION LEGACY ROUTES ---

router.put(
  '/homepage-showcase/settings',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const payload = await updateHomepageShowcaseConfig(req.body || {}, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SHOWCASE_SETTINGS_UPDATED',
        resource: 'ShopSettings',
        resourceId: 'homepage-product-showcase',
        details: `Updated Homepage Product Showcase config (visible=${payload.config.enabled}, maxItems=${payload.config.maxItems})`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update Homepage Showcase settings.' });
    }
  }
);

router.post(
  '/homepage-showcase/items',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const result = await addHomepageShowcaseItems(req.body || {}, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SHOWCASE_ITEM_ADDED',
        resource: 'ShopSettings',
        resourceId: 'homepage-product-showcase',
        details: `Added ${result.addedCount} item(s) to Homepage Product Showcase`,
      });
      return res.status(201).json(result.payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to add Homepage Showcase item.' });
    }
  }
);

router.patch(
  '/homepage-showcase/items/reorder',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds.map(String) : [];
      if (orderedIds.length === 0) {
        return res.status(400).json({ error: 'orderedIds array is required.' });
      }
      const payload = await reorderHomepageShowcaseItems(orderedIds, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SHOWCASE_REORDERED',
        resource: 'ShopSettings',
        resourceId: 'homepage-product-showcase',
        details: `Reordered ${orderedIds.length} Homepage Product Showcase item(s)`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to reorder Homepage Showcase items.' });
    }
  }
);

router.put(
  '/homepage-showcase/items/:id',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const payload = await updateHomepageShowcaseItem(req.params.id, req.body || {}, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SHOWCASE_ITEM_UPDATED',
        resource: 'ShopSettings',
        resourceId: req.params.id,
        details: `Updated Homepage Product Showcase item (${req.params.id})`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update Homepage Showcase item.' });
    }
  }
);

router.patch(
  '/homepage-showcase/items/:id/status',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const isActive =
        req.body?.isActive !== undefined ? Boolean(req.body.isActive) : undefined;
      const payload = await toggleHomepageShowcaseItemStatus(
        req.params.id,
        isActive,
        req.user || {}
      );
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SHOWCASE_ITEM_STATUS',
        resource: 'ShopSettings',
        resourceId: req.params.id,
        details: `Toggled Homepage Product Showcase item (${req.params.id}) status`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update item status.' });
    }
  }
);

router.delete(
  '/homepage-showcase/items/:id',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const payload = await deleteHomepageShowcaseItem(req.params.id, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_HOMEPAGE_SHOWCASE_ITEM_REMOVED',
        resource: 'ShopSettings',
        resourceId: req.params.id,
        details: `Removed item (${req.params.id}) from Homepage Product Showcase`,
      });
      return res.json(payload);
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to remove Homepage Showcase item.' });
    }
  }
);

// --- PHASE 3: SEO MANAGEMENT & AUDIT ---

router.get(
  '/seo',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (_req: AuthRequest, res: Response) => {
    try {
      const [settings, audit] = await Promise.all([
        getShopSettings(),
        buildShopSeoAuditReport(),
      ]);
      return res.json({
        seo: settings.seo,
        audit,
        updatedAt: settings.updatedAt,
        updatedByName: settings.updatedByName,
      });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to load Shop SEO settings & audit.' });
    }
  }
);

router.put(
  '/seo',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const updated = await updateShopSettingsSection('seo', req.body || {}, req.user || {});
      invalidateShopSitemapCache();
      await logAuditFromRequest(req, {
        action: 'SHOP_SEO_SETTINGS_UPDATED',
        resource: 'ShopSettings',
        resourceId: 'default',
        details: 'Updated Global Shop SEO & social metadata defaults',
      });
      const audit = await buildShopSeoAuditReport();
      return res.json({
        seo: updated.seo,
        audit,
        updatedAt: updated.updatedAt,
        updatedByName: updated.updatedByName,
      });
    } catch (err: any) {
      console.error("[API ERROR]", err);
    return res.status(500).json({ error: 'Failed to update Shop SEO settings.' });
    }
  }
);

// --- PHASE 3: AEO & STRUCTURED DATA ---

router.get(
  '/aeo',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (_req: AuthRequest, res: Response) => {
    try {
      const [settings, audit, products] = await Promise.all([
        getShopSettings(),
        buildShopSeoAuditReport(),
        listShopProducts({ publicOnly: true }),
      ]);
      const sampleProduct = products[0] || null;
      return res.json({
        organizationJsonLd: getOrganizationJsonLd(),
        websiteJsonLd: getWebSiteJsonLd(),
        storefrontJsonLd: getShopStorefrontJsonLd({
          title: settings.seo.shopSeoTitle,
          description: settings.seo.metaDescription,
          canonicalUrl: settings.seo.canonicalUrl,
        }),
        sampleProduct: sampleProduct
          ? {
              id: sampleProduct.id,
              name: sampleProduct.name,
              slug: sampleProduct.slug,
              jsonLd: getShopProductJsonLd(sampleProduct),
            }
          : null,
        audit,
      });
    } catch {
      return res.status(500).json({ error: 'Failed to load AEO & structured data overview.' });
    }
  }
);

router.post(
  '/aeo/validate-jsonld',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const productId = req.body?.productId ? String(req.body.productId) : '';
      let targetProduct = req.body?.product || null;
      if (productId) {
        targetProduct = await getShopProductById(productId);
        if (!targetProduct) {
          return res.status(404).json({ error: 'Product not found for schema validation.' });
        }
      }
      if (!targetProduct || !targetProduct.name) {
        return res.status(400).json({ error: 'Provide a valid productId or product payload.' });
      }
      const schemas = getShopProductJsonLd(targetProduct);
      const advisory = validateShopProductSeoAeo(targetProduct);
      const schemaTypes = schemas.map((s) => String(s['@type'] || 'Thing'));
      const checks = [
        {
          label: 'BreadcrumbList JSON-LD present',
          passed: schemaTypes.includes('BreadcrumbList'),
        },
        {
          label: 'Product JSON-LD present with @id and url',
          passed: schemaTypes.includes('Product') && Boolean(schemas[1]?.url),
        },
        {
          label: 'Price Offer emitted only when public price is active',
          passed: targetProduct.showPublicPrice && Number(targetProduct.price) > 0
            ? Boolean(schemas[1]?.offers)
            : !schemas[1]?.offers,
        },
        {
          label: 'FAQPage emitted strictly from authored FAQs',
          passed: (targetProduct.aeoFaqs || []).filter((f: any) => f?.question && f?.answer).length > 0
            ? schemaTypes.includes('FAQPage')
            : !schemaTypes.includes('FAQPage'),
        },
        {
          label: 'Zero fabricated ratings or checkout claims',
          passed: !schemas[1]?.aggregateRating,
        },
      ];

      return res.json({
        valid: checks.every((c) => c.passed),
        schemaTypes,
        checks,
        advisory,
        schemas: [getOrganizationJsonLd(), getWebSiteJsonLd(), ...schemas],
      });
    } catch (err: any) {
      console.error("[API ERROR]", err);
    return res.status(500).json({ error: 'Failed to validate structured JSON-LD.' });
    }
  }
);

// --- PHASE 3: ROBOTS.TXT & DYNAMIC SITEMAP ---

router.get(
  '/robots',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (_req: AuthRequest, res: Response) => {
    try {
      const result = await buildDynamicRobotsTxt();
      return res.json(result);
    } catch {
      return res.status(500).json({ error: 'Failed to load robots.txt configuration.' });
    }
  }
);

router.put(
  '/robots',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      await updateShopSettingsSection('robots', req.body || {}, req.user || {});
      const result = await buildDynamicRobotsTxt();
      await logAuditFromRequest(req, {
        action: 'SHOP_ROBOTS_TXT_UPDATED',
        resource: 'ShopSettings',
        resourceId: 'default',
        details: 'Updated robots.txt crawler directives',
      });
      return res.json(result);
    } catch (err: any) {
      console.error("[API ERROR]", err);
    return res.status(500).json({ error: 'Failed to update robots.txt configuration.' });
    }
  }
);

router.get(
  '/sitemap-preview',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (_req: AuthRequest, res: Response) => {
    try {
      const snapshot = await generateDynamicSitemapSnapshot();
      return res.json(snapshot);
    } catch {
      return res.status(500).json({ error: 'Failed to generate live sitemap preview.' });
    }
  }
);

router.post(
  '/sitemap/refresh',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      invalidateShopSitemapCache();
      notifyShopSeoChanged();
      const snapshot = await generateDynamicSitemapSnapshot(true);
      await logAuditFromRequest(req, {
        action: 'SHOP_SITEMAP_REFRESHED',
        resource: 'ShopSettings',
        resourceId: 'default',
        details: `Regenerated dynamic sitemap cache (${snapshot.totalUrls} URLs)`,
      });
      return res.json(snapshot);
    } catch {
      return res.status(500).json({ error: 'Failed to refresh sitemap cache.' });
    }
  }
);

// --- PHASE 3: URL & REDIRECT MANAGEMENT ---

router.get(
  '/redirects',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (_req: AuthRequest, res: Response) => {
    try {
      const redirects = await listShopRedirects();
      return res.json({ redirects, total: redirects.length });
    } catch {
      return res.status(500).json({ error: 'Failed to load Shop URL redirects.' });
    }
  }
);

router.post(
  '/redirects',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const created = await createShopRedirect(req.body || {}, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_REDIRECT_CREATED',
        resource: 'ShopRedirect',
        resourceId: created.id,
        details: `Created ${created.statusCode} redirect ${created.sourcePath} -> ${created.targetPath}`,
      });
      return res.status(201).json({ redirect: created });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to create redirect rule.' });
    }
  }
);

router.put(
  '/redirects/:id',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const updated = await updateShopRedirect(req.params.id, req.body || {}, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_REDIRECT_UPDATED',
        resource: 'ShopRedirect',
        resourceId: updated.id,
        details: `Updated redirect ${updated.sourcePath} -> ${updated.targetPath}`,
      });
      return res.json({ redirect: updated });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update redirect rule.' });
    }
  }
);

router.delete(
  '/redirects/:id',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      await deleteShopRedirect(req.params.id, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_REDIRECT_DELETED',
        resource: 'ShopRedirect',
        resourceId: req.params.id,
        details: `Deleted redirect rule ${req.params.id}`,
      });
      return res.json({ success: true });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to delete redirect rule.' });
    }
  }
);

// --- PHASE 3: WHATSAPP ENQUIRY SETTINGS ---

router.get(
  '/whatsapp-settings',
  authenticate,
  authorize(SHOP_ACCESS_ROLES),
  async (_req: AuthRequest, res: Response) => {
    try {
      const settings = await getShopSettings();
      return res.json({
        whatsapp: settings.whatsapp,
        updatedAt: settings.updatedAt,
        updatedByName: settings.updatedByName,
      });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to load WhatsApp enquiry settings.' });
    }
  }
);

router.put(
  '/whatsapp-settings',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const updated = await updateShopSettingsSection('whatsapp', req.body || {}, req.user || {});
      await logAuditFromRequest(req, {
        action: 'SHOP_WHATSAPP_SETTINGS_UPDATED',
        resource: 'ShopSettings',
        resourceId: 'default',
        details: 'Updated WhatsApp enquiry phone & message template',
      });
      return res.json({
        whatsapp: updated.whatsapp,
        updatedAt: updated.updatedAt,
        updatedByName: updated.updatedByName,
      });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update WhatsApp settings.' });
    }
  }
);

// --- PHASE 3: GLOBAL SHOP SETTINGS ---

router.get(
  '/settings',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (_req: AuthRequest, res: Response) => {
    try {
      const settings = await getShopSettings();
      return res.json({
        implemented: true,
        ...settings,
      });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to load Global Shop Settings.' });
    }
  }
);

router.put(
  '/settings',
  authenticate,
  authorize(SHOP_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const isMultiSection = Boolean(
        req.body?.seo || req.body?.homepageSections || req.body?.whatsapp || req.body?.store || req.body?.robots
      );
      const updated = await updateShopSettingsSection(
        isMultiSection ? 'all' : 'store',
        req.body || {},
        req.user || {}
      );
      invalidateShopSitemapCache();
      await logAuditFromRequest(req, {
        action: 'SHOP_GLOBAL_SETTINGS_UPDATED',
        resource: 'ShopSettings',
        resourceId: 'default',
        details: 'Updated Global Shop Settings',
      });
      return res.json({
        implemented: true,
        ...updated,
      });
    } catch (err: any) {
      console.error("[API ERROR]", err);
    return res.status(500).json({ error: 'Failed to save Global Shop Settings.' });
    }
  }
);

export default router;
