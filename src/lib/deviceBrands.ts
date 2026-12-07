/**
 * Single Source of Truth for Standardized Device Brands & Legacy Brand Normalization
 * Shared across frontend UI components, display formatters, search/filters, and backend APIs.
 */

export interface DeviceBrandOption {
  readonly value: string;
  readonly label: string;
}

export const DEVICE_BRANDS = [
  { value: 'iPhone', label: 'iPhone' },
  { value: 'Samsung', label: 'Samsung' },
  { value: 'Huawei', label: 'Huawei' },
  { value: 'Nokia', label: 'Nokia' },
  { value: 'TECNO', label: 'TECNO' },
  { value: 'Xiaomi', label: 'Xiaomi' },
  { value: 'Redmi', label: 'Redmi' },
  { value: 'POCO', label: 'POCO' },
  { value: 'OnePlus', label: 'OnePlus' },
  { value: 'OPPO', label: 'OPPO' },
  { value: 'Vivo', label: 'Vivo' },
  { value: 'Realme', label: 'Realme' },
  { value: 'Google', label: 'Google' },
  { value: 'Motorola', label: 'Motorola' },
  { value: 'Nothing', label: 'Nothing' },
  { value: 'Infinix', label: 'Infinix' },
  { value: 'Honor', label: 'Honor' },
  { value: 'Sony Xperia', label: 'Sony Xperia' },
  { value: 'ASUS', label: 'ASUS' },
  { value: 'Lenovo', label: 'Lenovo' },
] as const satisfies readonly DeviceBrandOption[];

export type StandardizedDeviceBrand = (typeof DEVICE_BRANDS)[number]['value'];

export const DEFAULT_DEVICE_BRAND: StandardizedDeviceBrand = 'iPhone';

const STANDARD_BRAND_LOWER_MAP = new Map<string, StandardizedDeviceBrand>(
  DEVICE_BRANDS.map((b) => [b.value.toLowerCase(), b.value])
);

/**
 * Legacy and variant spellings mapped to the exact standardized 20 brands.
 */
export const BRAND_ALIAS_MAP: Record<string, StandardizedDeviceBrand> = {
  // iPhone (replaces Apple / Apple iPhone)
  apple: 'iPhone',
  iphone: 'iPhone',
  'apple iphone': 'iPhone',
  'apple (iphone / ipad)': 'iPhone',
  'apple (iphone/ipad)': 'iPhone',
  appleiphone: 'iPhone',
  ios: 'iPhone',
  ipad: 'iPhone',
  macbook: 'iPhone',

  // Samsung (replaces Samsung Galaxy)
  samsung: 'Samsung',
  'samsung galaxy': 'Samsung',
  samsunggalaxy: 'Samsung',
  galaxy: 'Samsung',

  // Huawei
  huawei: 'Huawei',
  huwaei: 'Huawei',

  // Nokia
  nokia: 'Nokia',
  hmd: 'Nokia',
  'hmd nokia': 'Nokia',
  hmdnokia: 'Nokia',

  // TECNO
  tecno: 'TECNO',
  'tecno mobile': 'TECNO',
  tecnomobile: 'TECNO',

  // Xiaomi
  xiaomi: 'Xiaomi',
  mi: 'Xiaomi',
  'xiaomi / redmi': 'Xiaomi',
  'xiaomi / redmi / poco': 'Xiaomi',

  // Redmi
  redmi: 'Redmi',
  'xiaomi redmi': 'Redmi',
  xiaomiredmi: 'Redmi',

  // POCO
  poco: 'POCO',
  'xiaomi poco': 'POCO',
  xiaomipoco: 'POCO',

  // OnePlus
  oneplus: 'OnePlus',
  'one plus': 'OnePlus',
  '1+': 'OnePlus',

  // OPPO
  oppo: 'OPPO',

  // Vivo
  vivo: 'Vivo',
  iqoo: 'Vivo',

  // Realme
  realme: 'Realme',
  'real me': 'Realme',

  // Google (replaces Google Pixel)
  google: 'Google',
  'google pixel': 'Google',
  googlepixel: 'Google',
  pixel: 'Google',

  // Motorola
  motorola: 'Motorola',
  moto: 'Motorola',

  // Nothing (replaces Nothing Phone)
  nothing: 'Nothing',
  'nothing phone': 'Nothing',
  nothingphone: 'Nothing',
  cmf: 'Nothing',

  // Infinix
  infinix: 'Infinix',

  // Honor
  honor: 'Honor',

  // Sony Xperia
  sony: 'Sony Xperia',
  'sony xperia': 'Sony Xperia',
  sonyxperia: 'Sony Xperia',
  xperia: 'Sony Xperia',

  // ASUS
  asus: 'ASUS',
  rog: 'ASUS',
  'asus rog': 'ASUS',
  asusrog: 'ASUS',

  // Lenovo
  lenovo: 'Lenovo',
};

/**
 * Legacy search aliases associated with each standardized brand for database & search compatibility.
 * Used when querying historical records that may still store e.g. 'apple', 'Samsung Galaxy', 'Google Pixel'.
 */
export const BRAND_DB_SEARCH_ALIASES: Record<StandardizedDeviceBrand, readonly string[]> = {
  iPhone: ['iPhone', 'apple', 'Apple iPhone'],
  Samsung: ['Samsung', 'Samsung Galaxy', 'galaxy'],
  Huawei: ['Huawei', 'huwaei'],
  Nokia: ['Nokia', 'hmd'],
  TECNO: ['TECNO', 'tecno mobile'],
  Xiaomi: ['Xiaomi', 'mi'],
  Redmi: ['Redmi', 'xiaomi redmi'],
  POCO: ['POCO', 'xiaomi poco'],
  OnePlus: ['OnePlus', 'one plus', '1+'],
  OPPO: ['OPPO'],
  Vivo: ['Vivo', 'iqoo'],
  Realme: ['Realme', 'real me'],
  Google: ['Google', 'Google Pixel', 'pixel'],
  Motorola: ['Motorola', 'moto'],
  Nothing: ['Nothing', 'Nothing Phone', 'cmf'],
  Infinix: ['Infinix'],
  Honor: ['Honor'],
  'Sony Xperia': ['Sony Xperia', 'sony', 'xperia'],
  ASUS: ['ASUS', 'rog'],
  Lenovo: ['Lenovo'],
};

/**
 * Normalizes any raw/legacy/mixed-case brand string to its standardized brand value when known.
 * Unknown legacy values (e.g., custom brands like "itel" or "BlackBerry") are trimmed and preserved safely.
 */
export function normalizeDeviceBrand(rawBrand?: string | null): string {
  const cleaned = String(rawBrand ?? '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';

  const lower = cleaned.toLowerCase();
  const standardExact = STANDARD_BRAND_LOWER_MAP.get(lower);
  if (standardExact) return standardExact;

  const aliasExact = BRAND_ALIAS_MAP[lower];
  if (aliasExact) return aliasExact;

  const collapsed = lower.replace(/\s+/g, '');
  const aliasCollapsed = BRAND_ALIAS_MAP[collapsed];
  if (aliasCollapsed) return aliasCollapsed;

  return cleaned;
}

/**
 * Normalizes a brand or falls back to the provided default (default: 'iPhone').
 */
export function normalizeDeviceBrandOrDefault(
  rawBrand?: string | null,
  fallback: StandardizedDeviceBrand = DEFAULT_DEVICE_BRAND
): string {
  const normalized = normalizeDeviceBrand(rawBrand);
  return normalized || fallback;
}

/**
 * Returns true if the normalized brand is one of the 20 standardized DEVICE_BRANDS.
 */
export function isStandardDeviceBrand(rawBrand?: string | null): rawBrand is StandardizedDeviceBrand {
  const normalized = normalizeDeviceBrand(rawBrand);
  return STANDARD_BRAND_LOWER_MAP.has(normalized.toLowerCase());
}

/**
 * Compares a record's brand against a selected filter value (e.g. 'ALL' or 'iPhone').
 * Ensures filtering by 'iPhone' matches historical 'apple', 'Apple', 'Apple iPhone', etc.
 */
export function matchesBrandFilter(
  recordBrand?: string | null,
  selectedBrand?: string | null
): boolean {
  const filterClean = String(selectedBrand ?? '').trim();
  if (!filterClean || filterClean.toUpperCase() === 'ALL') return true;
  if (filterClean.toLowerCase() === 'other') {
    const normalized = normalizeDeviceBrand(recordBrand);
    return !normalized || !isStandardDeviceBrand(normalized);
  }
  const normalizedRecord = normalizeDeviceBrand(recordBrand).toLowerCase();
  const normalizedFilter = normalizeDeviceBrand(filterClean).toLowerCase();
  return Boolean(normalizedRecord && normalizedFilter && normalizedRecord === normalizedFilter);
}

/**
 * Returns case-insensitive search terms (including legacy aliases) when a search query matches
 * a standardized brand or its aliases. Useful for Supabase `.or(...)` ilike queries.
 */
export function getBrandSearchIlikeTerms(query: string): string[] {
  const q = String(query ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (!q) return [];

  const terms = new Set<string>([q]);
  const direct = BRAND_ALIAS_MAP[q] || STANDARD_BRAND_LOWER_MAP.get(q);

  if (direct) {
    for (const alias of BRAND_DB_SEARCH_ALIASES[direct]) {
      terms.add(alias);
    }
  } else if (q.length >= 2) {
    // Also expand partial brand queries (e.g. "iph" -> matches iPhone -> also search "apple")
    for (const brandOpt of DEVICE_BRANDS) {
      const aliases = BRAND_DB_SEARCH_ALIASES[brandOpt.value];
      if (aliases.some((a) => a.toLowerCase().includes(q))) {
        for (const alias of aliases) {
          terms.add(alias);
        }
      }
    }
  }

  return Array.from(terms);
}

/**
 * Checks whether a record's brand or model matches a free-text search query,
 * handling legacy brand aliases (e.g. searching "iPhone" matches deviceBrand="apple").
 */
export function matchesDeviceSearchQuery(
  recordBrand?: string | null,
  recordModel?: string | null,
  query?: string | null
): boolean {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return true;

  const rawBrandLower = String(recordBrand ?? '').trim().toLowerCase();
  const normalizedBrandLower = normalizeDeviceBrand(recordBrand).toLowerCase();
  const rawModelLower = String(recordModel ?? '').trim().toLowerCase();
  const combinedNormalized = `${normalizedBrandLower} ${rawModelLower}`.trim();
  const combinedRaw = `${rawBrandLower} ${rawModelLower}`.trim();

  if (
    rawBrandLower.includes(q) ||
    normalizedBrandLower.includes(q) ||
    rawModelLower.includes(q) ||
    combinedNormalized.includes(q) ||
    combinedRaw.includes(q)
  ) {
    return true;
  }

  const expandedTerms = getBrandSearchIlikeTerms(q);
  for (const term of expandedTerms) {
    const t = term.toLowerCase();
    if (rawBrandLower.includes(t) || normalizedBrandLower.includes(t)) {
      return true;
    }
  }

  return false;
}
