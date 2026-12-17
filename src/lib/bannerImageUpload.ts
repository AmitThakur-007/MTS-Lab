import { useAuthStore } from '@/store/authStore';
import { getDeviceIdentifier } from '@/lib/device';
import { isJwtExpired, refreshAuthSession } from '@/services/api';
import { MAX_BANNER_IMAGE_BYTES } from '@/types/promotionalBanner';

export const ALLOWED_BANNER_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/gif',
]);

export interface BannerUploadResult {
  success: boolean;
  url: string;
  publicId?: string | null;
  format?: string | null;
  bytes?: number | null;
  width?: number | null;
  height?: number | null;
  mimeType?: string | null;
  storageProvider?: 'CLOUDINARY' | 'LOCAL_STORAGE' | null;
  viewport: 'desktop' | 'mobile';
}

export function validateBannerImageFile(file: File): string | null {
  if (!file) return 'Please select an image file.';
  const mime = (file.type || '').toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  const validExt = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'gif'].includes(ext);

  if (!ALLOWED_BANNER_IMAGE_TYPES.has(mime) && !validExt) {
    return 'Unsupported file format. Please upload a JPG, PNG, WEBP, AVIF, or GIF image.';
  }
  if (file.size === 0) {
    return 'Selected image file is empty (0 bytes).';
  }
  if (file.size > MAX_BANNER_IMAGE_BYTES) {
    return `Image size (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds the 8 MB limit.`;
  }
  return null;
}

function loadImageDimensions(file: File): Promise<{ img: HTMLImageElement; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const width = img.naturalWidth || img.width;
      const height = img.naturalHeight || img.height;
      URL.revokeObjectURL(objectUrl);
      resolve({ img, width, height });
    };
    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };
    img.src = objectUrl;
  });
}

export async function prepareBannerImageFile(
  file: File,
  viewport: 'desktop' | 'mobile'
): Promise<{
  file: File;
  width: number | null;
  height: number | null;
  optimized: boolean;
}> {
  const err = validateBannerImageFile(file);
  if (err) {
    throw new Error(err);
  }

  const mime = (file.type || '').toLowerCase();
  if (mime === 'image/gif' || typeof document === 'undefined') {
    return { file, width: null, height: null, optimized: false };
  }

  try {
    const { img, width, height } = await loadImageDimensions(file);
    if (!width || !height) {
      return { file, width: null, height: null, optimized: false };
    }

    const maxEdge = viewport === 'desktop' ? 2048 : 1280;
    const scale = Math.min(1, maxEdge / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    // Preserve crisp already-sized files under 900KB without re-compression
    if (scale === 1 && file.size <= 900 * 1024) {
      return { file, width, height, optimized: false };
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { file, width, height, optimized: false };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const targetMime =
      mime === 'image/png' || mime === 'image/webp' || mime === 'image/avif'
        ? 'image/webp'
        : 'image/jpeg';

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((res) => resolve(res), targetMime, 0.88);
    });

    if (!blob || (scale === 1 && blob.size >= file.size)) {
      return { file, width, height, optimized: false };
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || `banner-${viewport}`;
    const ext = targetMime === 'image/webp' ? 'webp' : 'jpg';
    const nextFile = new File([blob], `${baseName}.${ext}`, {
      type: targetMime,
      lastModified: Date.now(),
    });

    return {
      file: nextFile,
      width: targetW,
      height: targetH,
      optimized: true,
    };
  } catch {
    return { file, width: null, height: null, optimized: false };
  }
}

function sendBannerUploadXhr(
  formData: FormData,
  token: string | null | undefined,
  onProgress?: (percent: number) => void
): Promise<{ status: number; parsed: any }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', '/api/admin/slides-cms/upload-image', true);
    xhr.withCredentials = true;

    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    xhr.setRequestHeader('x-device-identifier', getDeviceIdentifier());
    xhr.setRequestHeader('X-Requested-With', 'XMLHttpRequest');

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        const pct = Math.min(99, Math.round((evt.loaded / evt.total) * 100));
        onProgress(pct);
      }
    };

    xhr.onload = () => {
      let parsed: any = {};
      try {
        parsed = xhr.responseText ? JSON.parse(xhr.responseText) : {};
      } catch {
        parsed = {};
      }
      resolve({ status: xhr.status, parsed });
    };

    xhr.onerror = () => {
      reject(new Error('Network error while uploading banner image. Please check your connection.'));
    };

    xhr.onabort = () => {
      reject(new Error('Image upload was cancelled.'));
    };

    xhr.send(formData);
  });
}

export async function uploadBannerImageWithProgress(
  rawFile: File,
  viewport: 'desktop' | 'mobile',
  onProgress?: (percent: number) => void
): Promise<BannerUploadResult> {
  const prepared = await prepareBannerImageFile(rawFile, viewport);

  let token = useAuthStore.getState().token;
  if (token && isJwtExpired(token)) {
    const refreshed = await refreshAuthSession();
    token = refreshed.token || token;
  }

  const buildFormData = () => {
    const formData = new FormData();
    formData.append('image', prepared.file);
    formData.append('viewport', viewport);
    if (prepared.width) formData.append('width', String(prepared.width));
    if (prepared.height) formData.append('height', String(prepared.height));
    return formData;
  };

  let res = await sendBannerUploadXhr(buildFormData(), token, onProgress);

  if (res.status === 401) {
    const refreshed = await refreshAuthSession();
    if (refreshed.token) {
      res = await sendBannerUploadXhr(buildFormData(), refreshed.token, onProgress);
    }
  }

  if (onProgress) onProgress(100);

  if (res.status >= 200 && res.status < 300 && res.parsed?.url) {
    return {
      ...res.parsed,
      width: res.parsed.width ?? prepared.width,
      height: res.parsed.height ?? prepared.height,
    };
  }

  throw new Error(
    res.parsed?.error || res.parsed?.message || `Upload failed (HTTP ${res.status}).`
  );
}
