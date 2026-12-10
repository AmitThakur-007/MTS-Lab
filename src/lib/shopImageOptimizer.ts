import { api } from '@/services/api';
import type { ShopMediaRecord } from '@/types/shop';

export const MAX_SHOP_IMAGE_BYTES = 5 * 1024 * 1024; // 5MB
export const ALLOWED_SHOP_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export interface OptimizedImageResult {
  file: File;
  width?: number;
  height?: number;
  optimized: boolean;
  originalBytes: number;
}

export function validateShopImageFile(file: File): string | null {
  if (!file) return 'Please choose an image file.';
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const validExt = ['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext);

  if (!ALLOWED_SHOP_IMAGE_TYPES.has(mime) && !validExt) {
    return 'Only JPG, PNG, WEBP, and GIF images are supported.';
  }
  if (file.size > MAX_SHOP_IMAGE_BYTES) {
    return 'Image exceeds the 5MB maximum upload size.';
  }
  if (file.size === 0) {
    return 'Selected image file is empty.';
  }
  return null;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

/**
 * Optimizes raster shop images on the client when supported by HTML5 Canvas
 * (downscales oversized images beyond 1600px and re-encodes to WebP/JPEG when smaller).
 * Animated GIFs and unsupported environments gracefully preserve the original File.
 */
export async function optimizeShopImageFile(
  file: File,
  maxDimension = 1600,
  quality = 0.86
): Promise<OptimizedImageResult> {
  const validationError = validateShopImageFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  const originalBytes = file.size;
  const mime = (file.type || '').toLowerCase();

  // Keep GIF intact so animations aren't stripped
  if (mime === 'image/gif' || typeof document === 'undefined') {
    return { file, optimized: false, originalBytes };
  }

  try {
    const img = await loadImageElement(file);
    const naturalWidth = img.naturalWidth || img.width;
    const naturalHeight = img.naturalHeight || img.height;

    if (!naturalWidth || !naturalHeight) {
      return { file, optimized: false, originalBytes };
    }

    const scale = Math.min(1, maxDimension / Math.max(naturalWidth, naturalHeight));
    const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
    const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

    // If image is already reasonably sized and compact, upload directly with measured dimensions
    if (scale === 1 && originalBytes <= 450 * 1024) {
      return {
        file,
        width: naturalWidth,
        height: naturalHeight,
        optimized: false,
        originalBytes,
      };
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return {
        file,
        width: naturalWidth,
        height: naturalHeight,
        optimized: false,
        originalBytes,
      };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const targetMime = mime === 'image/png' ? 'image/webp' : mime === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((result) => resolve(result), targetMime, quality);
    });

    if (!blob || (scale === 1 && blob.size >= originalBytes)) {
      return {
        file,
        width: naturalWidth,
        height: naturalHeight,
        optimized: false,
        originalBytes,
      };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'shop-image';
    const ext = targetMime === 'image/webp' ? 'webp' : 'jpg';
    const optimizedFile = new File([blob], `${baseName}.${ext}`, {
      type: targetMime,
      lastModified: Date.now(),
    });

    return {
      file: optimizedFile,
      width: targetWidth,
      height: targetHeight,
      optimized: true,
      originalBytes,
    };
  } catch {
    return { file, optimized: false, originalBytes };
  }
}

export interface UploadShopImageOptions {
  entityType?: 'PRODUCT' | 'CATEGORY' | 'BANNER' | 'LIBRARY';
  entityId?: string | null;
  altText?: string;
  caption?: string;
  onStageChange?: (stage: 'optimizing' | 'uploading') => void;
}

export async function uploadOptimizedShopImage(
  rawFile: File,
  options: UploadShopImageOptions = {}
): Promise<ShopMediaRecord> {
  options.onStageChange?.('optimizing');
  const { file, width, height } = await optimizeShopImageFile(rawFile);

  options.onStageChange?.('uploading');
  const formData = new FormData();
  formData.append('image', file);
  if (options.entityType) formData.append('entityType', options.entityType);
  if (options.entityId) formData.append('entityId', options.entityId);
  if (options.altText) formData.append('altText', options.altText);
  if (options.caption) formData.append('caption', options.caption);
  if (width) formData.append('width', String(width));
  if (height) formData.append('height', String(height));

  const res = await api.post<{ media?: ShopMediaRecord } & Partial<ShopMediaRecord>>('/shop/media/upload', formData);
  const media = res?.media || (res?.id && res?.url ? (res as ShopMediaRecord) : null);
  if (!media || !media.url) {
    throw new Error('Storage provider did not confirm a valid image URL.');
  }
  return media;
}
