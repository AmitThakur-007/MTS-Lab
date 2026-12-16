/**
 * Non-destructive runtime image delivery helpers.
 * - Preserves original Media Library, CMS, and local image URLs in storage/state.
 * - Injects automatic format/quality negotiation (`f_auto,q_auto`) and optional width caps
 *   strictly for Cloudinary `image/upload` delivery URLs.
 * - Maps static local assets that have verified `.webp` siblings for progressive `<picture>` delivery.
 */

const LOCAL_WEBP_SOURCES = new Map<string, string>([
  ['/images/mts-lab-logo.png', '/images/mts-lab-logo.webp'],
  ['/assets/images/mts-lab-logo.png', '/assets/images/mts-lab-logo.webp'],
  ['/images/team/amit-sharma.jpg', '/images/team/amit-sharma.webp'],
  ['/images/team/manish-sharma.jpg', '/images/team/manish-sharma.webp'],
  ['/images/team/sabita-thakur.jpg', '/images/team/sabita-thakur.webp'],
  ['/assets/images/back-glass-change.jpg', '/assets/images/back-glass-change.webp'],
  ['/assets/images/back_glass_fix_1786719207185.jpg', '/assets/images/back_glass_fix_1786719207185.webp'],
  ['/assets/images/display-replacement.jpg', '/assets/images/display-replacement.webp'],
  ['/assets/images/display_replace_1786719191504.jpg', '/assets/images/display_replace_1786719191504.webp'],
  ['/assets/images/front-glass-change.jpg', '/assets/images/front-glass-change.webp'],
  ['/assets/images/front_glass_repair_1786719176945.jpg', '/assets/images/front_glass_repair_1786719176945.webp'],
  ['/assets/images/motherboard-repair.jpg', '/assets/images/motherboard-repair.webp'],
  ['/assets/images/phone_repair_lab_1786719222650.jpg', '/assets/images/phone_repair_lab_1786719222650.webp'],
  ['/assets/images/shop-accessories-banner.jpg', '/assets/images/shop-accessories-banner.webp'],
  ['/assets/images/shop-hero-showcase.jpg', '/assets/images/shop-hero-showcase.webp'],
]);

export interface OptimizeImageOptions {
  width?: number;
  quality?: 'auto' | 'auto:good' | 'auto:best' | 'auto:eco';
  dpr?: 'auto';
}

export function getLocalWebpSource(url?: string | null): string | undefined {
  if (!url) return undefined;
  const trimmed = url.trim();
  if (!trimmed.startsWith('/')) return undefined;
  const cleanPath = trimmed.split('?')[0];
  return LOCAL_WEBP_SOURCES.get(cleanPath);
}

export function normalizeDeliveryImageUrl(url?: string | null): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (/^http:\/\/res\.cloudinary\.com\//i.test(trimmed)) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }
  return trimmed;
}

export function optimizeImageUrl(
  url?: string | null,
  options?: OptimizeImageOptions
): string {
  const normalized = normalizeDeliveryImageUrl(url);
  if (!normalized) return '';

  // Never alter data URIs, blob URIs, or local assets
  if (
    normalized.startsWith('data:') ||
    normalized.startsWith('blob:') ||
    normalized.startsWith('/')
  ) {
    return normalized;
  }

  // Only add delivery transforms to Cloudinary image upload URLs
  const lower = normalized.toLowerCase();
  const uploadMarker = '/image/upload/';
  if (!lower.includes('res.cloudinary.com') || !lower.includes(uploadMarker)) {
    return normalized;
  }

  const markerIdx = lower.indexOf(uploadMarker);
  const prefix = normalized.slice(0, markerIdx + uploadMarker.length);
  const rest = normalized.slice(markerIdx + uploadMarker.length);

  // Skip if URL already carries explicit Cloudinary transformations before version/folder
  const firstSegment = rest.split('/')[0] || '';
  const looksLikeVersion = /^v\d+$/i.test(firstSegment);
  const hasExistingTransforms =
    !looksLikeVersion &&
    (firstSegment.includes(',') || /^(f_|q_|w_|h_|c_|dpr_|g_|ar_|e_)/.test(firstSegment));

  if (hasExistingTransforms) {
    return normalized;
  }

  const parts: string[] = ['f_auto', `q_${options?.quality || 'auto:good'}`];
  if (options?.width && Number.isFinite(options.width) && options.width > 0) {
    parts.push(`w_${Math.round(options.width)}`, 'c_limit');
  }
  if (options?.dpr) {
    parts.push(`dpr_${options.dpr}`);
  }

  return `${prefix}${parts.join(',')}/${rest}`;
}
