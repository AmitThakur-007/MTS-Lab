import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';
import { config } from '../config/supabase';
import { retryIdempotent, withTimeout } from './resilientClient';

let isConfigured = false;
const CLOUDINARY_PING_TIMEOUT_MS = 5_000;
const CLOUDINARY_UPLOAD_TIMEOUT_MS = 20_000;
const CLOUDINARY_DELETE_TIMEOUT_MS = 8_000;
const PING_CACHE_TTL_MS = 30_000;

let cachedPing: { expiresAt: number; payload: { connected: boolean; cloudName: string; status: string; rateLimit?: any; error?: string } } | null = null;

/**
 * Lazily configures Cloudinary SDK with latest environment variables
 */
export function ensureCloudinaryConfigured(): boolean {
  const creds = config.getCloudinaryCredentials();

  if (creds.cloudName && creds.apiKey && creds.apiSecret) {
    cloudinary.config({
      cloud_name: creds.cloudName,
      api_key: creds.apiKey,
      api_secret: creds.apiSecret,
      secure: true,
    });
    isConfigured = true;
    return true;
  }

  if (creds.cldUrl) {
    cloudinary.config({
      url: creds.cldUrl,
      secure: true,
    });
    isConfigured = true;
    return true;
  }

  isConfigured = false;
  return false;
}

// Initial attempt
ensureCloudinaryConfigured();

/**
 * Returns true if Cloudinary credentials are fully loaded
 */
export function isCloudinaryConfigured(): boolean {
  return ensureCloudinaryConfigured();
}

/**
 * Pings Cloudinary API to verify active credentials and connectivity (cached 30s)
 */
export async function pingCloudinary(): Promise<{
  connected: boolean;
  cloudName: string;
  status: string;
  rateLimit?: any;
  error?: string;
}> {
  if (!ensureCloudinaryConfigured()) {
    const creds = config.getCloudinaryCredentials();
    return {
      connected: false,
      cloudName: creds.cloudName || '',
      status: 'NOT_CONFIGURED',
      error: 'Cloudinary credentials (CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET or CLOUDINARY_URL) are not set.',
    };
  }

  if (cachedPing && Date.now() < cachedPing.expiresAt) {
    return cachedPing.payload;
  }

  try {
    const pingResult = await retryIdempotent(
      () => cloudinary.api.ping(),
      { retries: 1, baseDelayMs: 200, timeoutMs: CLOUDINARY_PING_TIMEOUT_MS, label: 'cloudinary-ping' }
    );
    const creds = config.getCloudinaryCredentials();
    const payload = {
      connected: true,
      cloudName: creds.cloudName || cloudinary.config().cloud_name || '',
      status: pingResult.status || 'ok',
      rateLimit: {
        allowed: pingResult.rate_limit_allowed,
        remaining: pingResult.rate_limit_remaining,
        resetAt: pingResult.rate_limit_reset_at,
      },
    };
    cachedPing = { expiresAt: Date.now() + PING_CACHE_TTL_MS, payload };
    return payload;
  } catch (err: any) {
    const creds = config.getCloudinaryCredentials();
    return {
      connected: false,
      cloudName: creds.cloudName || cloudinary.config().cloud_name || '',
      status: 'ERROR',
      error: err.message || 'Failed to ping Cloudinary API.',
    };
  }
}

/**
 * Performs an active end-to-end upload and delete test in Cloudinary
 */
export async function testCloudinaryUpload(): Promise<{
  success: boolean;
  url?: string;
  publicId?: string;
  latencyMs?: number;
  error?: string;
}> {
  if (!ensureCloudinaryConfigured()) {
    return {
      success: false,
      error: 'Cloudinary is not configured. Missing credentials.',
    };
  }

  const start = Date.now();
  const testPixel = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
  const testPublicId = `mts_lab/test/test_ping_${Date.now()}`;

  try {
    const uploadResult = await withTimeout(
      () =>
        cloudinary.uploader.upload(testPixel, {
          folder: 'mts_lab/test',
          public_id: testPublicId,
          overwrite: true,
          tags: ['mts_lab', 'test', 'health_check'],
        }),
      CLOUDINARY_UPLOAD_TIMEOUT_MS,
      'cloudinary-test-upload'
    );

    const latencyMs = Date.now() - start;

    try {
      await withTimeout(
        () => cloudinary.uploader.destroy(uploadResult.public_id),
        CLOUDINARY_DELETE_TIMEOUT_MS,
        'cloudinary-test-cleanup'
      );
    } catch (_) { }

    return {
      success: true,
      url: uploadResult.secure_url,
      publicId: uploadResult.public_id,
      latencyMs,
    };
  } catch (err: any) {
    return {
      success: false,
      error: err.message || 'Upload test failed.',
      latencyMs: Date.now() - start,
    };
  }
}

export interface UploadOptions {
  folder?: string;
  resourceType?: 'image' | 'raw' | 'auto';
  publicId?: string;
  overwrite?: boolean;
  tags?: string[];
}

function uploadBufferOnce(fileBuffer: Buffer, opts: UploadOptions, fallbackType: 'image' | 'raw' | 'auto'): Promise<UploadApiResponse> {
  const folder = opts.folder || 'mts_lab';
  const rType = opts.resourceType || fallbackType || 'auto';
  return withTimeout(
    () =>
      new Promise<UploadApiResponse>((resolve, reject) => {
        const uploadStream = cloudinary.uploader.upload_stream(
          {
            folder,
            resource_type: rType,
            public_id: opts.publicId,
            overwrite: opts.overwrite ?? false,
            tags: opts.tags,
          },
          (error, result) => {
            if (error || !result) {
              return reject(error || new Error('Cloudinary upload failed.'));
            }
            resolve(result);
          }
        );
        uploadStream.end(fileBuffer);
      }),
    CLOUDINARY_UPLOAD_TIMEOUT_MS,
    'cloudinary-upload-stream'
  );
}

/**
 * Uploads a binary buffer to Cloudinary with bounded timeout and idempotent retry only when publicId+overwrite is explicit.
 */
export async function uploadToCloudinary(
  fileBuffer: Buffer,
  folderOrOptions: string | UploadOptions = 'mts_lab',
  resourceType: 'image' | 'raw' | 'auto' = 'auto'
): Promise<UploadApiResponse> {
  if (!ensureCloudinaryConfigured()) {
    throw new Error('Cloudinary is not configured. Missing API credentials.');
  }

  const opts: UploadOptions =
    typeof folderOrOptions === 'string'
      ? { folder: folderOrOptions, resourceType }
      : folderOrOptions;

  if (opts.publicId && opts.overwrite) {
    return retryIdempotent(
      () => uploadBufferOnce(fileBuffer, opts, resourceType),
      { retries: 1, baseDelayMs: 250, timeoutMs: CLOUDINARY_UPLOAD_TIMEOUT_MS, label: 'cloudinary-idempotent-upload' }
    );
  }
  return uploadBufferOnce(fileBuffer, opts, resourceType);
}

/**
 * Uploads a Base64 encoded asset (image or data URL) to Cloudinary
 */
export async function uploadBase64ToCloudinary(
  base64Data: string,
  folderOrOptions: string | UploadOptions = 'mts_lab'
): Promise<UploadApiResponse> {
  if (!ensureCloudinaryConfigured()) {
    throw new Error('Cloudinary is not configured. Missing API credentials.');
  }

  const opts: UploadOptions =
    typeof folderOrOptions === 'string'
      ? { folder: folderOrOptions }
      : folderOrOptions;

  const folder = opts.folder || 'mts_lab';

  const exec = () =>
    cloudinary.uploader.upload(base64Data, {
      folder,
      resource_type: opts.resourceType || 'auto',
      public_id: opts.publicId,
      overwrite: opts.overwrite ?? false,
      tags: opts.tags,
    });

  if (opts.publicId && opts.overwrite) {
    return retryIdempotent(exec, {
      retries: 1,
      baseDelayMs: 250,
      timeoutMs: CLOUDINARY_UPLOAD_TIMEOUT_MS,
      label: 'cloudinary-idempotent-base64-upload',
    });
  }
  return withTimeout(exec, CLOUDINARY_UPLOAD_TIMEOUT_MS, 'cloudinary-base64-upload');
}

/**
 * Uploads a PDF buffer or base64 to Cloudinary with dedicated PDF handling
 */
export async function uploadPdfToCloudinary(
  pdfInput: Buffer | string,
  docType: 'SERVICE_SLIP' | 'BATTERY_WARRANTY' | 'GENERAL' = 'GENERAL',
  referenceId?: string
): Promise<UploadApiResponse> {
  if (!ensureCloudinaryConfigured()) {
    throw new Error('Cloudinary is not configured. Missing API credentials.');
  }

  let folder = 'mts_lab/documents';
  let prefix = 'DOC';
  if (docType === 'SERVICE_SLIP') {
    folder = 'mts_lab/service-slips';
    prefix = 'SLIP';
  } else if (docType === 'BATTERY_WARRANTY') {
    folder = 'mts_lab/battery-warranties';
    prefix = 'WARRANTY';
  }

  const cleanRef = (referenceId || 'doc').replace(/[^a-zA-Z0-9_-]/g, '_');
  const publicId = `${prefix}_${cleanRef}_${Date.now()}`;

  if (Buffer.isBuffer(pdfInput)) {
    return uploadToCloudinary(pdfInput, {
      folder,
      resourceType: 'auto',
      publicId,
      overwrite: true,
      tags: ['mts_lab', docType.toLowerCase(), cleanRef],
    });
  } else {
    return uploadBase64ToCloudinary(pdfInput, {
      folder,
      resourceType: 'auto',
      publicId,
      overwrite: true,
      tags: ['mts_lab', docType.toLowerCase(), cleanRef],
    });
  }
}

/**
 * Extracts public_id from a Cloudinary URL
 * Example: https://res.cloudinary.com/d0mavfi1/image/upload/v1788530915/mts_lab/test/alive_check.png -> mts_lab/test/alive_check
 */
export function normalizeCloudinaryUrl(url: string): string {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (/^http:\/\/res\.cloudinary\.com\//i.test(trimmed)) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }
  return trimmed;
}

export function extractPublicIdFromUrl(url: string): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed.toLowerCase().includes('cloudinary.com')) {
    // If it's already a public_id
    if (trimmed.startsWith('mts_lab/') || trimmed.startsWith('mts_slides/')) return trimmed;
    return null;
  }

  try {
    const urlObj = new URL(trimmed);
    const parts = urlObj.pathname.split('/');
    // Find "upload" in the path
    const uploadIdx = parts.findIndex((p) => p === 'upload');
    if (uploadIdx === -1) return null;

    // Everything after "upload" (excluding version like v12345678 and any inline transform segments)
    const afterUpload = parts.slice(uploadIdx + 1);
    const cleaned = afterUpload.filter((p) => {
      if (!p) return false;
      if (/^v\d+$/.test(p)) return false;
      if (p.includes(',') || /^(f_|q_|w_|h_|c_|dpr_|g_|ar_|e_)/.test(p)) return false;
      return true;
    });
    const fullPath = cleaned.join('/');
    // Remove file extension if present (.jpg, .png, .pdf, etc.)
    return fullPath.replace(/\.[^/.]+$/, '');
  } catch {
    return null;
  }
}

/**
 * Deletes an asset from Cloudinary by publicId or full URL
 */
export async function deleteFromCloudinary(
  publicIdOrUrl: string,
  resourceType: 'image' | 'raw' | 'video' = 'image'
): Promise<{ result: string; publicId: string }> {
  if (!ensureCloudinaryConfigured()) {
    throw new Error('Cloudinary is not configured.');
  }

  let publicId = extractPublicIdFromUrl(publicIdOrUrl) || publicIdOrUrl;
  if (!publicId) {
    throw new Error('Invalid public ID or URL.');
  }

  // Security guard: Ensure asset is inside mts_lab folder hierarchy
  if (!publicId.startsWith('mts_lab') && !publicId.startsWith('mts_slides')) {
    throw new Error('Permission denied: Asset is outside MTS Lab root.');
  }

  try {
    const res = await retryIdempotent(
      () =>
        cloudinary.uploader.destroy(publicId, {
          resource_type: resourceType,
        }),
      { retries: 1, baseDelayMs: 200, timeoutMs: CLOUDINARY_DELETE_TIMEOUT_MS, label: 'cloudinary-destroy' }
    );
    // If result was "not found" under 'image', try 'raw'
    if (res.result === 'not found' && resourceType === 'image') {
      const rawRes = await retryIdempotent(
        () =>
          cloudinary.uploader.destroy(publicId, {
            resource_type: 'raw',
          }),
        { retries: 1, baseDelayMs: 200, timeoutMs: CLOUDINARY_DELETE_TIMEOUT_MS, label: 'cloudinary-destroy-raw' }
      );
      return { result: rawRes.result, publicId };
    }
    return { result: res.result, publicId };
  } catch (err: any) {
    console.error(`[CLOUDINARY DELETE ERROR: ${publicId}]`, err?.message || err);
    throw err;
  }
}

/**
 * Validates that a URL is an authentic, HTTPS Cloudinary URL
 */
export function isValidCloudinaryUrl(url: string): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = normalizeCloudinaryUrl(url);
  try {
    const urlObj = new URL(trimmed);
    if (urlObj.protocol !== 'https:' || urlObj.hostname.toLowerCase() !== 'res.cloudinary.com') {
      return false;
    }

    const creds = config.getCloudinaryCredentials();
    if (
      creds.cloudName &&
      !urlObj.pathname.toLowerCase().startsWith(`/${creds.cloudName.toLowerCase()}/`)
    ) {
      // URL does not belong to configured cloud
      return false;
    }

    return true;
  } catch {
    return false;
  }
}
