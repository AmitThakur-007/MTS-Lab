import { Router, Request, Response } from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { v4 as uuidv4 } from 'uuid';
import { authenticate, AuthRequest } from '../middleware/auth';
import { authorize } from '../middleware/rbac';
import {
  isSafeHttpOrUploadUrl,
  sanitizeSafeCtaUrl,
  validateSafeUploadedBuffer,
} from '../utils/securityHelpers';
import {
  uploadToCloudinary,
  uploadBase64ToCloudinary,
  isCloudinaryConfigured,
  normalizeCloudinaryUrl,
} from '../services/cloudinaryService';
import { isLocalSnapshotEnabled } from '../utils/localSnapshot';
import {
  getSlides,
  getSlideById,
  createSlide,
  updateSlide,
  toggleSlideStatus,
  reorderSlides,
  deleteSlide,
  duplicateSlide,
} from '../services/slidesStorage';

const router = Router();
const SLIDE_ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 }, // 25MB
  fileFilter: (_req, file, cb) => {
    const mime = String(file.mimetype || '').toLowerCase();
    if (mime === 'image/jpg' || mime === 'image/pjpeg' || SLIDE_ALLOWED_IMAGE_MIMES.has(mime)) {
      cb(null, true);
    } else {
      cb(new Error('Unsupported slide image format. Only JPEG, PNG, WebP, and GIF images are allowed.'));
    }
  },
});

// Helper to fetch slides with no-cache headers
const getSlidesHandler = async (req: Request, res: Response) => {
  try {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');

    // Admin endpoints or explicit query param ?all=true / ?status=ALL returns all slides
    const isAll = req.query.all === 'true' ||
                  req.query.status === 'ALL' ||
                  req.originalUrl.includes('/admin/') ||
                  req.baseUrl.includes('/admin/');

    const slides = await getSlides(!isAll);
    return res.json(slides || []);
  } catch (err: any) {
    console.error('[GET SLIDES EXCEPTION]', err);
    const status = typeof err?.status === 'number' ? err.status : 500;
    if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to retrieve slides.' });
  }
};

// 1. GET /api/slides, /api/slides/public, /api/slides/home-slides & GET /api/admin/slides
router.get('/', getSlidesHandler);
router.get('/public', getSlidesHandler);
router.get('/home-slides', getSlidesHandler);

// 2. GET /api/admin/slides/:id & GET /api/slides/:id (Single Slide Retrieval by UUID)
router.get('/:id', async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    if (!id || id === 'undefined' || id === 'null') {
      return res.status(400).json({ error: 'Valid slide ID is required.' });
    }

    const slide = await getSlideById(id);
    if (!slide) {
      return res.status(404).json({ error: `Slide with ID '${id}' not found.` });
    }

    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate, max-age=0');
    return res.json(slide);
  } catch (err: any) {
    console.error(`[GET SLIDE BY ID EXCEPTION: ${req.params.id}]`, err);
    const status = typeof err?.status === 'number' ? err.status : 500;
    if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to retrieve slide.' });
  }
});

// 3. POST /api/admin/slides/upload-image (Supports both 'image' and 'file' FormData fields + Base64)
router.post(
  '/upload-image',
  authenticate,
  authorize(['SUPER_ADMIN', 'ADMIN']),
  upload.fields([
    { name: 'image', maxCount: 1 },
    { name: 'file', maxCount: 1 },
  ]) as any,
  async (req: Request, res: Response) => {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] } | undefined;
      const uploadedFile = files?.image?.[0] || files?.file?.[0] || (req as any).file;

      // 1. Multipart Form File Upload (strict magic-byte validation, no SVG, UUID filename)
      if (uploadedFile) {
        const validation = validateSafeUploadedBuffer(
          uploadedFile.buffer,
          uploadedFile.mimetype,
          SLIDE_ALLOWED_IMAGE_MIMES
        );
        if (validation.valid === false || 'error' in validation) {
          return res.status(400).json({ error: 'error' in validation ? validation.error : 'Invalid uploaded image.' });
        }

        if (isCloudinaryConfigured()) {
          const result = await uploadToCloudinary(uploadedFile.buffer, {
            folder: 'mts_lab/slides',
            resourceType: 'image',
          });
          return res.json({
            success: true,
            storageProvider: 'CLOUDINARY',
            url: normalizeCloudinaryUrl(result.secure_url || result.url),
            publicId: result.public_id,
          });
        }

        // Local asset storage fallback when Cloudinary is absent (dev/non-serverless only)
        if (!isLocalSnapshotEnabled()) {
          return res.status(503).json({
            error:
              'Cloud media storage (Cloudinary) is not configured in this production environment. Please configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.',
          });
        }
        const uploadDir = path.join(process.cwd(), 'public', 'assets', 'images');
        if (!fs.existsSync(uploadDir)) {
          fs.mkdirSync(uploadDir, { recursive: true });
        }
        const fileName = `slide_${Date.now()}_${uuidv4()}${validation.ext}`;
        const filePath = path.join(uploadDir, fileName);
        fs.writeFileSync(filePath, uploadedFile.buffer);

        // Also duplicate to uploads/ for consistency
        try {
          const generalUploadsDir = path.join(process.cwd(), 'uploads');
          if (fs.existsSync(generalUploadsDir)) {
            fs.writeFileSync(path.join(generalUploadsDir, fileName), uploadedFile.buffer);
          }
        } catch (_) {}

        return res.json({
          success: true,
          storageProvider: 'LOCAL_STORAGE',
          url: `/assets/images/${fileName}`,
          publicId: fileName,
        });
      }

      // 2. Base64 Image Upload (strict magic-byte validation, no SVG)
      const base64Data = req.body?.base64Image || req.body?.image || req.body?.file;
      if (base64Data && typeof base64Data === 'string') {
        const matches = String(base64Data).trim().match(/^data:([a-zA-Z0-9.+\/-]+);base64,([A-Za-z0-9+/=\r\n]+)$/);
        const claimedMime = matches ? matches[1].toLowerCase() : undefined;
        const rawPayload = matches ? matches[2] : String(base64Data).trim();
        const buffer = Buffer.from(rawPayload.replace(/\s+/g, ''), 'base64');

        if (!buffer || buffer.length === 0 || buffer.length > 25 * 1024 * 1024) {
          return res.status(400).json({ error: 'Invalid or oversized base64 image payload.' });
        }

        const validation = validateSafeUploadedBuffer(buffer, claimedMime, SLIDE_ALLOWED_IMAGE_MIMES);
        if (validation.valid === false || 'error' in validation) {
          return res.status(400).json({ error: 'error' in validation ? validation.error : 'Invalid uploaded image.' });
        }

        if (isCloudinaryConfigured()) {
          const dataUri = `data:${validation.mime};base64,${buffer.toString('base64')}`;
          const result = await uploadBase64ToCloudinary(dataUri, {
            folder: 'mts_lab/slides',
            resourceType: 'image',
          });
          return res.json({
            success: true,
            storageProvider: 'CLOUDINARY',
            url: normalizeCloudinaryUrl(result.secure_url || result.url),
            publicId: result.public_id,
          });
        }

        // Parse and save base64 locally fallback (dev/non-serverless only)
        if (!isLocalSnapshotEnabled()) {
          return res.status(503).json({
            error:
              'Cloud media storage (Cloudinary) is not configured in this production environment. Please configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.',
          });
        }
        const uploadDir = path.join(process.cwd(), 'public', 'assets', 'images');
        if (!fs.existsSync(uploadDir)) {
          fs.mkdirSync(uploadDir, { recursive: true });
        }

        const fileName = `slide_${Date.now()}_${uuidv4()}${validation.ext}`;
        const filePath = path.join(uploadDir, fileName);
        fs.writeFileSync(filePath, buffer);

        // Also duplicate to uploads/ for consistency
        try {
          const generalUploadsDir = path.join(process.cwd(), 'uploads');
          if (fs.existsSync(generalUploadsDir)) {
            fs.writeFileSync(path.join(generalUploadsDir, fileName), buffer);
          }
        } catch (_) {}

        return res.json({
          success: true,
          storageProvider: 'LOCAL_STORAGE',
          url: `/assets/images/${fileName}`,
          publicId: fileName,
        });
      }

      return res.status(400).json({ error: 'No image file or base64 data provided in request.' });
    } catch (err: any) {
      console.error('[SLIDE IMAGE UPLOAD ERROR]', err);
      console.error("[API ERROR]", err);
    return res.status(500).json({ error: 'Failed to upload slide image.' });
    }
  }
);

// 4. POST /api/admin/slides (Create slide)
router.post('/', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const {
      title,
      description,
      imageUrl,
      mobileImageUrl,
      category,
      badgeText,
      buttonText,
      buttonLink,
      secondaryButtonText,
      secondaryButtonLink,
      features,
      textAlign,
      overlayStrength,
      displayOrder = 1,
      status = 'ACTIVE'
    } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Slide title is required.' });
    }
    if (!imageUrl || !String(imageUrl).trim() || !isSafeHttpOrUploadUrl(imageUrl)) {
      return res.status(400).json({ error: 'Valid and safe slide image URL is required.' });
    }
    if (mobileImageUrl !== undefined && mobileImageUrl !== null && String(mobileImageUrl).trim() !== '' && !isSafeHttpOrUploadUrl(mobileImageUrl)) {
      return res.status(400).json({ error: 'Invalid or unsafe mobile slide image URL.' });
    }
    if (buttonLink !== undefined && buttonLink !== null && String(buttonLink).trim() !== '' && !sanitizeSafeCtaUrl(buttonLink)) {
      return res.status(400).json({ error: 'Invalid or unsafe slide button link.' });
    }
    if (secondaryButtonLink !== undefined && secondaryButtonLink !== null && String(secondaryButtonLink).trim() !== '' && !sanitizeSafeCtaUrl(secondaryButtonLink)) {
      return res.status(400).json({ error: 'Invalid or unsafe secondary slide button link.' });
    }

    const created = await createSlide(
      {
        ...req.body,
        title,
        description,
        imageUrl: String(imageUrl).trim(),
        mobileImageUrl: mobileImageUrl ? String(mobileImageUrl).trim() : null,
        category,
        badgeText,
        buttonText,
        buttonLink: buttonLink ? sanitizeSafeCtaUrl(buttonLink) || '/services?focus=search' : buttonLink,
        secondaryButtonText,
        secondaryButtonLink: secondaryButtonLink ? sanitizeSafeCtaUrl(secondaryButtonLink) || '/track' : secondaryButtonLink,
        features,
        textAlign,
        overlayStrength,
        displayOrder,
        status,
      },
      req.user?.id
    );

    return res.status(201).json(created);
  } catch (err: any) {
    console.error('[CREATE SLIDE EXCEPTION]', err);
    const status = typeof err?.status === 'number' ? err.status : 500;
    if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to save slide.' });
  }
});

// 5. PUT /api/admin/slides/reorder (Batch Reorder)
router.put('/reorder', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { slides, slideIds } = req.body;

    let itemsToReorder: { id: string; displayOrder: number }[] = [];

    if (Array.isArray(slides)) {
      itemsToReorder = slides.map(s => ({ id: String(s.id), displayOrder: Number(s.displayOrder) || 1 }));
    } else if (Array.isArray(slideIds)) {
      itemsToReorder = slideIds.map((id, index) => ({ id: String(id), displayOrder: index + 1 }));
    }

    if (itemsToReorder.length > 0) {
      await reorderSlides(itemsToReorder);
    }

    return res.json({ success: true, message: 'Slides reordered successfully.' });
  } catch (err: any) {
    console.error('[REORDER SLIDES ERROR]', err);
    const status = typeof err?.status === 'number' ? err.status : 500;
    if (status >= 500) console.error("[API ERROR]", err);
    return res.status(status).json({ error: status < 500 && err?.message ? err.message : 'Failed to reorder slides.' });
  }
});

// Helper for Slide Update (shared between PUT and PATCH)
const handleUpdateSlide = async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!id || id === 'undefined' || id === 'null') {
      return res.status(400).json({ error: 'Valid slide ID is required.' });
    }
    const body = req.body || {};
    if (body.imageUrl !== undefined && body.imageUrl !== null && String(body.imageUrl).trim() !== '' && !isSafeHttpOrUploadUrl(body.imageUrl)) {
      return res.status(400).json({ error: 'Invalid or unsafe slide image URL.' });
    }
    if (body.mobileImageUrl !== undefined && body.mobileImageUrl !== null && String(body.mobileImageUrl).trim() !== '' && !isSafeHttpOrUploadUrl(body.mobileImageUrl)) {
      return res.status(400).json({ error: 'Invalid or unsafe mobile slide image URL.' });
    }
    if (body.buttonLink !== undefined && body.buttonLink !== null && String(body.buttonLink).trim() !== '' && !sanitizeSafeCtaUrl(body.buttonLink)) {
      return res.status(400).json({ error: 'Invalid or unsafe slide button link.' });
    }
    if (body.secondaryButtonLink !== undefined && body.secondaryButtonLink !== null && String(body.secondaryButtonLink).trim() !== '' && !sanitizeSafeCtaUrl(body.secondaryButtonLink)) {
      return res.status(400).json({ error: 'Invalid or unsafe secondary slide button link.' });
    }
    const updated = await updateSlide(id, body, req.user?.id);
    return res.json(updated);
  } catch (err: any) {
    console.error(`[UPDATE SLIDE EXCEPTION: ${req.params.id}]`, err);
    const statusCode =
      typeof err?.status === 'number'
        ? err.status
        : err?.message?.includes('not found')
        ? 404
        : 500;
    if (statusCode >= 500) console.error("[API ERROR]", err);
    return res.status(statusCode).json({ error: statusCode < 500 && err?.message ? err.message : 'Failed to update slide.' });
  }
};

// 6. PUT /api/admin/slides/:id & PATCH /api/admin/slides/:id
router.put('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), handleUpdateSlide);
router.patch('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), handleUpdateSlide);

// 7. PATCH /api/admin/slides/:id/toggle-status
router.patch('/:id/toggle-status', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!id || id === 'undefined' || id === 'null') {
      return res.status(400).json({ error: 'Valid slide ID is required.' });
    }
    const updated = await toggleSlideStatus(id, req.user?.id);
    return res.json(updated);
  } catch (err: any) {
    console.error(`[TOGGLE STATUS EXCEPTION: ${req.params.id}]`, err);
    const statusCode = err?.message?.includes('not found') ? 404 : 500;
    if (statusCode >= 500) console.error("[API ERROR]", err);
    return res.status(statusCode).json({ error: statusCode < 500 && err?.message ? err.message : 'Failed to toggle slide status.' });
  }
});

// 8. PATCH /api/admin/slides/:id/status (Set explicit status)
router.patch('/:id/status', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const targetStatus = status === 'INACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const updated = await updateSlide(id, { status: targetStatus }, req.user?.id);
    return res.json(updated);
  } catch (err: any) {
    console.error(`[SET STATUS EXCEPTION: ${req.params.id}]`, err);
    const statusCode = err?.message?.includes('not found') ? 404 : 500;
    if (statusCode >= 500) console.error("[API ERROR]", err);
    return res.status(statusCode).json({ error: statusCode < 500 && err?.message ? err.message : 'Failed to set slide status.' });
  }
});

// 8.5 POST /api/admin/slides/:id/duplicate (Duplicate slide)
router.post('/:id/duplicate', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!id || id === 'undefined' || id === 'null') {
      return res.status(400).json({ error: 'Valid slide ID is required.' });
    }
    const duplicated = await duplicateSlide(id, req.user?.id);
    return res.status(201).json(duplicated);
  } catch (err: any) {
    console.error(`[DUPLICATE SLIDE EXCEPTION: ${req.params.id}]`, err);
    console.error("[API ERROR]", err);
    return res.status(500).json({ error: 'Failed to duplicate slide.' });
  }
});

// 9. DELETE /api/admin/slides/:id
router.delete('/:id', authenticate, authorize(['SUPER_ADMIN', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    if (!id || id === 'undefined' || id === 'null') {
      return res.status(400).json({ error: 'Valid slide ID is required.' });
    }
    await deleteSlide(id);
    return res.json({ success: true, message: 'Slide deleted successfully.' });
  } catch (err: any) {
    console.error(`[DELETE SLIDE EXCEPTION: ${req.params.id}]`, err);
    const statusCode = typeof err?.status === 'number' ? err.status : 500;
    if (statusCode >= 500) console.error("[API ERROR]", err);
    return res.status(statusCode).json({ error: statusCode < 500 && err?.message ? err.message : 'Failed to delete slide.' });
  }
});

export default router;
