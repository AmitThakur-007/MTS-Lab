import { Router, Request, Response } from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import { logAuditFromRequest } from '../services/auditService';
import { isCloudinaryConfigured, uploadToCloudinary } from '../services/cloudinaryService';
import { serverCache, sendJsonWithEtag } from '../services/serverCache';
import { isLocalSnapshotEnabled } from '../utils/localSnapshot';
import {
  createBannerCategory,
  createPromotionalBanner,
  deleteBannerCategory,
  deletePromotionalBanner,
  duplicatePromotionalBanner,
  getPromotionalBannerById,
  getPromotionalBannerStats,
  getSlideshowTimingSettings,
  listBannerCategories,
  listPromotionalBanners,
  reorderPromotionalBanners,
  updateBannerCategory,
  updatePromotionalBanner,
  updateSlideshowTimingSettings,
} from '../services/promotionalBannersStorage';
import { MAX_BANNER_IMAGE_BYTES } from '../../../src/types/promotionalBanner';
import { NEPAL_TIMEZONE } from '../../../src/lib/nepalDate';

const router = Router();
export const publicPromotionalBannersRouter = Router();

const CMS_ADMIN_ROLES = ['SUPER_ADMIN', 'ADMIN'];

const ALLOWED_BANNER_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);

const bannerUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BANNER_IMAGE_BYTES },
  fileFilter: (_req, file, cb) => {
    const mime = (file.mimetype || '').toLowerCase();
    if (ALLOWED_BANNER_IMAGE_MIMES.has(mime)) {
      cb(null, true);
    } else {
      cb(
        new Error(
          `Unsupported image format (${file.mimetype}). Allowed formats: JPG, PNG, WEBP, AVIF, and GIF.`
        )
      );
    }
  },
});

export function hasValidBannerImageMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 12) return false;
  const mime = (mimeType || '').toLowerCase();

  if (mime === 'image/jpeg' || mime === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mime === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mime === 'image/gif') {
    const sig = buffer.subarray(0, 6).toString('ascii');
    return sig === 'GIF87a' || sig === 'GIF89a';
  }
  if (mime === 'image/avif') {
    // ISO Base Media File Format: ftyp box with avif/avis brand
    const boxType = buffer.subarray(4, 8).toString('ascii');
    const brand = buffer.subarray(8, 12).toString('ascii');
    return boxType === 'ftyp' && (brand === 'avif' || brand === 'avis' || brand === 'mif1');
  }
  return false;
}

/**
 * Lightweight zero-dependency raster dimension extractor for PNG, GIF, JPEG, and WebP.
 */
function extractImageDimensions(
  buffer: Buffer,
  mimeType: string
): { width: number | null; height: number | null } {
  try {
    const mime = (mimeType || '').toLowerCase();
    if (mime === 'image/png' && buffer.length >= 24) {
      return {
        width: buffer.readUInt32BE(16),
        height: buffer.readUInt32BE(20),
      };
    }
    if (mime === 'image/gif' && buffer.length >= 10) {
      return {
        width: buffer.readUInt16LE(6),
        height: buffer.readUInt16LE(8),
      };
    }
    if ((mime === 'image/jpeg' || mime === 'image/jpg') && buffer.length >= 4) {
      let offset = 2;
      while (offset + 9 < buffer.length) {
        if (buffer[offset] !== 0xff) {
          offset++;
          continue;
        }
        const marker = buffer[offset + 1];
        if (
          marker === 0xc0 ||
          marker === 0xc1 ||
          marker === 0xc2 ||
          marker === 0xc3
        ) {
          return {
            height: buffer.readUInt16BE(offset + 5),
            width: buffer.readUInt16BE(offset + 7),
          };
        }
        const segLen = buffer.readUInt16BE(offset + 2);
        if (segLen < 2) break;
        offset += 2 + segLen;
      }
    }
    if (mime === 'image/webp' && buffer.length >= 30) {
      const chunk = buffer.subarray(12, 16).toString('ascii');
      if (chunk === 'VP8X') {
        const w = 1 + buffer.readUIntLE(24, 3);
        const h = 1 + buffer.readUIntLE(27, 3);
        return { width: w, height: h };
      }
      if (chunk === 'VP8 ' && buffer.length >= 30) {
        return {
          width: buffer.readUInt16LE(26) & 0x3fff,
          height: buffer.readUInt16LE(28) & 0x3fff,
        };
      }
      if (chunk === 'VP8L' && buffer.length >= 25) {
        const b = buffer.readUInt32LE(21);
        return {
          width: (b & 0x3fff) + 1,
          height: ((b >> 14) & 0x3fff) + 1,
        };
      }
    }
  } catch (_) {}
  return { width: null, height: null };
}

function saveBannerImageLocally(buffer: Buffer, mimeType: string) {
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
    'image/jpg': '.jpg',
    'image/png': '.png',
    'image/webp': '.webp',
    'image/gif': '.gif',
    'image/avif': '.avif',
  };
  const mime = mimeType.toLowerCase();
  const ext = extMap[mime] || '.jpg';
  const filename = `promo-banner-${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  const fullPath = path.join(uploadsDir, filename);
  fs.writeFileSync(fullPath, buffer);
  return {
    url: `/uploads/${filename}`,
    publicId: filename,
    format: ext.replace('.', ''),
    bytes: buffer.length,
    storageProvider: 'LOCAL_STORAGE' as const,
  };
}

// ============================================================================
// PUBLIC ENDPOINT FOR PROMOTIONAL BANNER SLIDESHOW COMPONENT (SEPARATE FROM HOME HERO)
// ============================================================================

async function handlePublicPromotionalBanners(req: Request, res: Response) {
  try {
    const categoryId = req.query.categoryId ? String(req.query.categoryId) : undefined;
    const cacheKey = `promo-banners:${categoryId || 'all'}`;

    const { value: payload, status: cacheStatus } = await serverCache.getOrSet(
      cacheKey,
      { namespace: 'promo-banners', ttlMs: 30_000, staleTtlMs: 120_000 },
      async () => {
        const [banners, settings, categories] = await Promise.all([
          listPromotionalBanners({
            publicOnly: true,
            categoryId,
            sortBy: 'displayOrder',
            sortDir: 'asc',
          }),
          getSlideshowTimingSettings(),
          listBannerCategories({ activeOnly: true }),
        ]);

        return {
          banners,
          settings,
          categories,
          timezone: NEPAL_TIMEZONE,
          generatedAt: new Date().toISOString(),
        };
      }
    );

    return sendJsonWithEtag(req, res, payload, {
      cacheControl: 'public, max-age=0, must-revalidate',
      cacheStatus,
    });
  } catch (err: any) {
    const status = err?.status === 503 ? 503 : 500;
    console.error('[PUBLIC PROMO BANNERS ERROR]', { status, message: err?.message || 'Unknown error' });
    return res.status(status).json({
      error:
        status === 503
          ? 'Promotional banners database is temporarily unavailable.'
          : 'Failed to retrieve promotional banners.',
    });
  }
}

publicPromotionalBannersRouter.get('/', handlePublicPromotionalBanners);
router.get('/public', handlePublicPromotionalBanners);

// ============================================================================
// PROTECTED ADMIN ENDPOINTS (SUPER_ADMIN & ADMIN)
// ============================================================================

router.get(
  '/overview',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (_req: AuthRequest, res: Response) => {
    try {
      const [banners, categories, settings, stats] = await Promise.all([
        listPromotionalBanners({ sortBy: 'displayOrder', sortDir: 'asc' }),
        listBannerCategories(),
        getSlideshowTimingSettings(),
        getPromotionalBannerStats(),
      ]);

      return res.json({
        banners,
        categories,
        settings,
        stats,
        timezone: NEPAL_TIMEZONE,
      });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      console.error('[SLIDES CMS OVERVIEW ERROR]', { status, message: err?.message || 'Unknown error' });
      return res.status(status).json({ error: 'Failed to load Slideshow CMS overview.' });
    }
  }
);

router.get(
  '/banners',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const sortByRaw = String(req.query.sortBy || 'displayOrder');
      const sortBy =
        sortByRaw === 'createdAt' || sortByRaw === 'updatedAt' ? sortByRaw : 'displayOrder';
      const sortDirRaw = String(req.query.sortDir || '').toLowerCase();
      const sortDir = sortDirRaw === 'desc' ? 'desc' : sortDirRaw === 'asc' ? 'asc' : undefined;

      const [banners, stats] = await Promise.all([
        listPromotionalBanners({
          search: req.query.search ? String(req.query.search) : undefined,
          categoryId: req.query.categoryId ? String(req.query.categoryId) : undefined,
          status: req.query.status ? String(req.query.status) : undefined,
          sortBy,
          sortDir,
        }),
        getPromotionalBannerStats(),
      ]);

      return res.json({ banners, total: banners.length, stats });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to retrieve promotional banners.' });
    }
  }
);

router.get(
  '/banners/:id',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const banner = await getPromotionalBannerById(req.params.id);
      if (!banner) {
        return res.status(404).json({ error: 'Banner not found.' });
      }
      return res.json({ banner });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to retrieve banner.' });
    }
  }
);

router.post(
  '/banners',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const created = await createPromotionalBanner(req.body || {}, req.user || {});
      await logAuditFromRequest(req, {
        action: 'PROMO_BANNER_CREATED',
        resource: 'PromotionalBanner',
        resourceId: created.id,
        details: `Created promotional banner "${created.title}" [${created.lifecycleStatus}]`,
        newValue: {
          id: created.id,
          title: created.title,
          lifecycleStatus: created.lifecycleStatus,
          categoryName: created.categoryName,
        },
      });
      return res.status(201).json({ ...created, banner: created });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to create promotional banner.' });
    }
  }
);

router.patch(
  '/banners/reorder',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const orderedIds = Array.isArray(req.body?.orderedIds) ? req.body.orderedIds.map(String) : [];
      const banners = await reorderPromotionalBanners(orderedIds, req.user || {});
      await logAuditFromRequest(req, {
        action: 'PROMO_BANNER_REORDERED',
        resource: 'PromotionalBanner',
        details: `Updated display order for ${banners.length} promotional banner(s)`,
      });
      return res.json({ banners, total: banners.length });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to reorder promotional banners.' });
    }
  }
);

router.put(
  '/banners/:id',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const updated = await updatePromotionalBanner(req.params.id, req.body || {}, req.user || {});
      await logAuditFromRequest(req, {
        action: 'PROMO_BANNER_UPDATED',
        resource: 'PromotionalBanner',
        resourceId: updated.id,
        details: `Updated promotional banner "${updated.title}" [${updated.lifecycleStatus}]`,
      });
      return res.json({ ...updated, banner: updated });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update promotional banner.' });
    }
  }
);

router.post(
  '/banners/:id/duplicate',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const cloned = await duplicatePromotionalBanner(req.params.id, req.user || {});
      await logAuditFromRequest(req, {
        action: 'PROMO_BANNER_DUPLICATED',
        resource: 'PromotionalBanner',
        resourceId: cloned.id,
        details: `Duplicated promotional banner into draft "${cloned.title}"`,
      });
      return res.status(201).json({ ...cloned, banner: cloned });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to duplicate banner.' });
    }
  }
);

router.patch(
  '/banners/:id/publish',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const existing = await getPromotionalBannerById(req.params.id);
      if (!existing) {
        return res.status(404).json({ error: 'Banner not found.' });
      }
      const nextPublished =
        req.body?.isPublished !== undefined ? Boolean(req.body.isPublished) : !existing.isPublished;
      const updated = await updatePromotionalBanner(
        req.params.id,
        { isPublished: nextPublished },
        req.user || {}
      );
      await logAuditFromRequest(req, {
        action: nextPublished ? 'PROMO_BANNER_PUBLISHED' : 'PROMO_BANNER_DRAFTED',
        resource: 'PromotionalBanner',
        resourceId: updated.id,
        details: `Banner "${updated.title}" set to ${updated.lifecycleStatus}`,
      });
      return res.json({ ...updated, banner: updated });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to change publish state.' });
    }
  }
);

router.patch(
  '/banners/:id/active',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const existing = await getPromotionalBannerById(req.params.id);
      if (!existing) {
        return res.status(404).json({ error: 'Banner not found.' });
      }
      const nextActive =
        req.body?.isActive !== undefined ? Boolean(req.body.isActive) : !existing.isActive;
      const updated = await updatePromotionalBanner(
        req.params.id,
        { isActive: nextActive },
        req.user || {}
      );
      await logAuditFromRequest(req, {
        action: nextActive ? 'PROMO_BANNER_ACTIVATED' : 'PROMO_BANNER_DEACTIVATED',
        resource: 'PromotionalBanner',
        resourceId: updated.id,
        details: `Banner "${updated.title}" active flag set to ${nextActive}`,
      });
      return res.json({ ...updated, banner: updated });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to change active state.' });
    }
  }
);

router.delete(
  '/banners/:id',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const existing = await getPromotionalBannerById(req.params.id);
      if (!existing) {
        return res.status(404).json({ error: 'Banner not found.' });
      }
      await deletePromotionalBanner(req.params.id, req.user || {});
      await logAuditFromRequest(req, {
        action: 'PROMO_BANNER_DELETED',
        resource: 'PromotionalBanner',
        resourceId: req.params.id,
        details: `Deleted promotional banner "${existing.title}"`,
      });
      return res.json({ success: true, message: 'Promotional banner deleted.' });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to delete banner.' });
    }
  }
);

// ============================================================================
// BANNER CATEGORIES MANAGEMENT
// ============================================================================

router.get(
  '/categories',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (_req: AuthRequest, res: Response) => {
    try {
      const categories = await listBannerCategories();
      return res.json({ categories, total: categories.length });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to load banner categories.' });
    }
  }
);

router.post(
  '/categories',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const category = await createBannerCategory(req.body || {}, req.user || {});
      await logAuditFromRequest(req, {
        action: 'PROMO_CATEGORY_CREATED',
        resource: 'BannerCategory',
        resourceId: category.id,
        details: `Created banner category "${category.name}"`,
      });
      return res.status(201).json({ category });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to create banner category.' });
    }
  }
);

router.put(
  '/categories/:id',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const category = await updateBannerCategory(req.params.id, req.body || {}, req.user || {});
      await logAuditFromRequest(req, {
        action: 'PROMO_CATEGORY_UPDATED',
        resource: 'BannerCategory',
        resourceId: category.id,
        details: `Updated banner category "${category.name}"`,
      });
      return res.json({ category });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to update banner category.' });
    }
  }
);

router.delete(
  '/categories/:id',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      await deleteBannerCategory(req.params.id, req.user || {});
      await logAuditFromRequest(req, {
        action: 'PROMO_CATEGORY_DELETED',
        resource: 'BannerCategory',
        resourceId: req.params.id,
        details: `Deleted banner category (${req.params.id})`,
      });
      return res.json({ success: true });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to delete banner category.' });
    }
  }
);

// ============================================================================
// SLIDESHOW TIMING & PLAYBACK CONFIGURATION
// ============================================================================

router.get(
  '/settings',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (_req: AuthRequest, res: Response) => {
    try {
      const settings = await getSlideshowTimingSettings();
      return res.json({ settings });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      return res.status(status).json({ error: 'Failed to retrieve slideshow settings.' });
    }
  }
);

router.put(
  '/settings',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  async (req: AuthRequest, res: Response) => {
    try {
      const settings = await updateSlideshowTimingSettings(req.body || {}, req.user || {});
      await logAuditFromRequest(req, {
        action: 'PROMO_SLIDESHOW_SETTINGS_UPDATED',
        resource: 'SlideshowSettings',
        resourceId: 'default',
        details: `Updated slideshow timing: autoplay=${settings.autoplayEnabled}, duration=${settings.slideDurationSeconds}s, transition=${settings.transitionStyle}`,
      });
      return res.json({ settings });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to save slideshow settings.' });
    }
  }
);

// ============================================================================
// HARDENED IMAGE UPLOAD ENDPOINT FOR PROMOTIONAL BANNERS (DESKTOP & MOBILE)
// ============================================================================

router.post(
  '/upload-image',
  authenticate,
  authorize(CMS_ADMIN_ROLES),
  (req: AuthRequest, res: Response, next) => {
    bannerUpload.fields([
      { name: 'image', maxCount: 1 },
      { name: 'file', maxCount: 1 },
    ])(req as any, res as any, (err: any) => {
      if (err) {
        const msg =
          err.code === 'LIMIT_FILE_SIZE'
            ? 'Image file exceeds the 8MB maximum upload limit.'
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
        return res.status(400).json({ error: 'No banner image file was provided.' });
      }

      if (!hasValidBannerImageMagicBytes(req.file.buffer, req.file.mimetype)) {
        return res.status(400).json({
          error:
            'File signature verification failed. Please upload a valid JPG, PNG, WEBP, AVIF, or GIF image.',
        });
      }

      const detectedDims = extractImageDimensions(req.file.buffer, req.file.mimetype);
      const clientWidth = Number(req.body?.width);
      const clientHeight = Number(req.body?.height);
      const width = detectedDims.width ?? (Number.isFinite(clientWidth) && clientWidth > 0 ? clientWidth : null);
      const height =
        detectedDims.height ?? (Number.isFinite(clientHeight) && clientHeight > 0 ? clientHeight : null);

      const viewportRaw = String(req.body?.viewport || 'desktop').toLowerCase();
      const viewport = viewportRaw === 'mobile' ? 'mobile' : 'desktop';
      const folder = `mts_lab/promotional-banners/${viewport}`;

      if (isCloudinaryConfigured()) {
        const cloudResult = await uploadToCloudinary(req.file.buffer, {
          folder,
          resourceType: 'image',
        });

        await logAuditFromRequest(req, {
          action: 'PROMO_BANNER_IMAGE_UPLOADED',
          resource: 'PromotionalBannerMedia',
          details: `Uploaded ${viewport} banner image (${req.file.originalname}) to Cloudinary`,
        });

        return res.status(201).json({
          success: true,
          url: cloudResult.secure_url,
          publicId: cloudResult.public_id,
          format: cloudResult.format,
          bytes: cloudResult.bytes,
          width: cloudResult.width || width,
          height: cloudResult.height || height,
          mimeType: req.file.mimetype,
          storageProvider: 'CLOUDINARY',
          viewport,
        });
      }

      const local = saveBannerImageLocally(req.file.buffer, req.file.mimetype);
      await logAuditFromRequest(req, {
        action: 'PROMO_BANNER_IMAGE_UPLOADED',
        resource: 'PromotionalBannerMedia',
        details: `Uploaded ${viewport} banner image (${req.file.originalname}) to local storage`,
      });

      return res.status(201).json({
        success: true,
        url: local.url,
        publicId: local.publicId,
        format: local.format,
        bytes: local.bytes,
        width,
        height,
        mimeType: req.file.mimetype,
        storageProvider: local.storageProvider,
        viewport,
      });
    } catch (err: any) {
      const status = typeof err?.status === 'number' ? err.status : 500;
      console.error('[PROMO BANNER UPLOAD ERROR]', { status, message: err?.message || 'Unknown error' });
      if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Banner image upload failed.' });
    }
  }
);

export default router;
