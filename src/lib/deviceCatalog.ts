/**
 * Centralized Manufacturer & Brand-Dependent Device Model Catalog for MTS LAB
 * Single Source of Truth for New Repair intake, brand-to-model compatibility,
 * Apple -> iPhone display mapping, and dynamic RepairPrice catalog merging.
 */

import {
  DEVICE_BRANDS,
  type DeviceBrandOption,
  type StandardizedDeviceBrand,
  DEFAULT_DEVICE_BRAND,
  BRAND_ALIAS_MAP,
  BRAND_DB_SEARCH_ALIASES,
  normalizeDeviceBrand,
  normalizeDeviceBrandOrDefault,
  isStandardDeviceBrand,
  matchesBrandFilter,
  getBrandSearchIlikeTerms,
  matchesDeviceSearchQuery,
} from './deviceBrands';

export {
  DEVICE_BRANDS,
  type DeviceBrandOption,
  type StandardizedDeviceBrand,
  DEFAULT_DEVICE_BRAND,
  BRAND_ALIAS_MAP,
  BRAND_DB_SEARCH_ALIASES,
  normalizeDeviceBrand,
  normalizeDeviceBrandOrDefault,
  isStandardDeviceBrand,
  matchesBrandFilter,
  getBrandSearchIlikeTerms,
  matchesDeviceSearchQuery,
};

export interface ManufacturerDefinition {
  /** Standardized brand value & key used in Repair.deviceBrand */
  id: StandardizedDeviceBrand | string;
  /** Standardized display label in intake UI */
  displayName: string;
  /** Compatible raw brand values / aliases found in historical DB rows or price sheets */
  aliases: readonly string[];
  /** Search keywords for fast lookup */
  keywords: readonly string[];
  /** Verified supported models grouped cleanly by series */
  models: readonly string[];
  /** Helpful placeholder when typing a custom or unlisted model */
  modelPlaceholder: string;
}

export const MANUFACTURER_CATALOG: readonly ManufacturerDefinition[] = [
  {
    id: 'iPhone',
    displayName: 'iPhone',
    aliases: ['apple', 'iphone', 'apple iphone', 'apple (iphone / ipad)', 'ios', 'ipad', 'macbook'],
    keywords: ['apple', 'iphone', 'ios', 'pro max', 'ip17', 'ip16', 'ip15'],
    modelPlaceholder: 'e.g. iPhone 17 Pro Max, iPhone 15 Pro, iPhone 13',
    models: [
      'iPhone 17 Pro Max',
      'iPhone 17 Pro',
      'iPhone 17 Air',
      'iPhone 17',
      'iPhone 16 Pro Max',
      'iPhone 16 Pro',
      'iPhone 16 Plus',
      'iPhone 16e',
      'iPhone 16',
      'iPhone 15 Pro Max',
      'iPhone 15 Pro',
      'iPhone 15 Plus',
      'iPhone 15',
      'iPhone 14 Pro Max',
      'iPhone 14 Pro',
      'iPhone 14 Plus',
      'iPhone 14',
      'iPhone 13 Pro Max',
      'iPhone 13 Pro',
      'iPhone 13 Mini',
      'iPhone 13',
      'iPhone 12 Pro Max',
      'iPhone 12 Pro',
      'iPhone 12 Mini',
      'iPhone 12',
      'iPhone 11 Pro Max',
      'iPhone 11 Pro',
      'iPhone 11',
      'iPhone SE (3rd Gen)',
      'iPhone SE (2nd Gen)',
      'iPhone XS Max',
      'iPhone XS',
      'iPhone XR',
      'iPhone X',
      'iPhone 8 Plus',
      'iPhone 8',
      'iPhone 7 Plus',
      'iPhone 7',
      'iPhone 6s Plus',
      'iPhone 6s',
    ],
  },
  {
    id: 'Samsung',
    displayName: 'Samsung',
    aliases: ['samsung', 'samsung galaxy', 'galaxy'],
    keywords: ['samsung', 'galaxy', 's24', 's23', 'a55', 'z fold', 'z flip', 'note'],
    modelPlaceholder: 'e.g. Galaxy S24 Ultra, Galaxy A55 5G, Galaxy Z Fold 6',
    models: [
      // Galaxy S series
      'Galaxy S25 Ultra',
      'Galaxy S25+',
      'Galaxy S25',
      'Galaxy S24 Ultra',
      'Galaxy S24+',
      'Galaxy S24 FE',
      'Galaxy S24',
      'Galaxy S23 Ultra',
      'Galaxy S23+',
      'Galaxy S23 FE',
      'Galaxy S23',
      'Galaxy S22 Ultra',
      'Galaxy S22+',
      'Galaxy S22',
      'Galaxy S21 Ultra',
      'Galaxy S21 FE',
      'Galaxy S21+',
      'Galaxy S21',
      'Galaxy S20 Ultra',
      'Galaxy S20 FE',
      'Galaxy S20+',
      'Galaxy S20',
      'Galaxy S10+',
      'Galaxy S10',
      'Galaxy S9+',
      'Galaxy S9',
      'Galaxy S8',
      // Galaxy A series
      'Galaxy A55 5G',
      'Galaxy A54 5G',
      'Galaxy A53 5G',
      'Galaxy A52s 5G',
      'Galaxy A35 5G',
      'Galaxy A34 5G',
      'Galaxy A33 5G',
      'Galaxy A25 5G',
      'Galaxy A16 5G',
      'Galaxy A15 5G',
      'Galaxy A14 5G',
      'Galaxy A05s',
      'Galaxy A73 5G',
      'Galaxy A71',
      'Galaxy A70',
      // Galaxy M series
      'Galaxy M55 5G',
      'Galaxy M54 5G',
      'Galaxy M35 5G',
      'Galaxy M34 5G',
      'Galaxy M15 5G',
      'Galaxy M14 5G',
      // Galaxy Note series
      'Galaxy Note 20 Ultra',
      'Galaxy Note 20',
      'Galaxy Note 10+',
      'Galaxy Note 10',
      'Galaxy Note 9',
      // Galaxy Z Fold & Flip series
      'Galaxy Z Fold 6',
      'Galaxy Z Fold 5',
      'Galaxy Z Fold 4',
      'Galaxy Z Fold 3',
      'Galaxy Z Flip 6',
      'Galaxy Z Flip 5',
      'Galaxy Z Flip 4',
      'Galaxy Z Flip 3',
    ],
  },
  {
    id: 'Huawei',
    displayName: 'Huawei',
    aliases: ['huawei', 'huwaei'],
    keywords: ['huawei', 'pura', 'p30', 'p40', 'p50', 'p60', 'mate', 'nova'],
    modelPlaceholder: 'e.g. Pura 70 Pro, P30 Pro, Mate 50 Pro, Nova 12',
    models: [
      // P / Pura series
      'Pura 70 Ultra',
      'Pura 70 Pro',
      'Pura 70',
      'P60 Pro',
      'P50 Pro',
      'P40 Pro',
      'P40',
      'P30 Pro',
      'P30 Lite',
      'P30',
      'P20 Pro',
      // Mate series
      'Mate 60 Pro',
      'Mate 50 Pro',
      'Mate 40 Pro',
      'Mate 30 Pro',
      'Mate 20 Pro',
      'Mate 20',
      // Nova series
      'Nova 12s',
      'Nova 12i',
      'Nova 11 Pro',
      'Nova 11',
      'Nova 10 Pro',
      'Nova 10',
      'Nova 9',
      'Nova 7i',
      // Y series
      'Y9 Prime 2019',
      'Y9a',
      'Y7a',
    ],
  },
  {
    id: 'Nokia',
    displayName: 'Nokia',
    aliases: ['nokia', 'hmd', 'hmd nokia'],
    keywords: ['nokia', 'g42', 'g22', 'c32', 'x30'],
    modelPlaceholder: 'e.g. Nokia G42 5G, Nokia C32, Nokia X30 5G',
    models: [
      // G series
      'Nokia G60 5G',
      'Nokia G42 5G',
      'Nokia G22',
      'Nokia G21',
      'Nokia G20',
      'Nokia G11 Plus',
      // C series
      'Nokia C32',
      'Nokia C31',
      'Nokia C22',
      'Nokia C21 Plus',
      'Nokia C12',
      // X series
      'Nokia X30 5G',
      'Nokia X20',
      'Nokia X10',
      // Other classic supported models
      'Nokia XR21',
      'Nokia 8.3 5G',
      'Nokia 7.2',
      'Nokia 6.1 Plus',
      'Nokia 5.4',
    ],
  },
  {
    id: 'TECNO',
    displayName: 'TECNO',
    aliases: ['tecno', 'tecno mobile'],
    keywords: ['tecno', 'phantom', 'camon', 'spark', 'pova'],
    modelPlaceholder: 'e.g. Camon 30 Pro, Spark 20 Pro, POVA 6 Pro',
    models: [
      // Phantom series
      'Phantom V Fold 2',
      'Phantom V Flip 2',
      'Phantom V Fold',
      'Phantom X2 Pro',
      'Phantom X2',
      // Camon series
      'Camon 30 Premier 5G',
      'Camon 30 Pro 5G',
      'Camon 30 5G',
      'Camon 30',
      'Camon 20 Premier 5G',
      'Camon 20 Pro 5G',
      'Camon 20 Pro',
      'Camon 20',
      'Camon 19 Pro',
      // Spark series
      'Spark 30 Pro',
      'Spark 30C',
      'Spark 20 Pro+',
      'Spark 20 Pro',
      'Spark 20',
      'Spark 20C',
      'Spark 10 Pro',
      'Spark Go 2024',
      // POVA series
      'POVA 6 Pro 5G',
      'POVA 6 Neo',
      'POVA 5 Pro 5G',
      'POVA 5',
      'POVA 4 Pro',
    ],
  },
  {
    id: 'Xiaomi',
    displayName: 'Xiaomi',
    aliases: ['xiaomi', 'mi', 'xiaomi / redmi', 'xiaomi / redmi / poco'],
    keywords: ['xiaomi', 'mi', '14 ultra', '13t', '12 pro'],
    modelPlaceholder: 'e.g. Xiaomi 14 Ultra, Xiaomi 13T Pro, Mi 11X',
    models: [
      'Xiaomi 15 Ultra',
      'Xiaomi 15',
      'Xiaomi 14 Ultra',
      'Xiaomi 14T Pro',
      'Xiaomi 14T',
      'Xiaomi 14',
      'Xiaomi 13 Ultra',
      'Xiaomi 13T Pro',
      'Xiaomi 13T',
      'Xiaomi 13 Pro',
      'Xiaomi 13',
      'Xiaomi 12 Pro',
      'Xiaomi 12',
      'Xiaomi 11T Pro',
      'Xiaomi 11T',
      'Mi 11X Pro',
      'Mi 11X',
      'Mi 11 Lite',
      'Mi 10T Pro',
      'Mi 8',
    ],
  },
  {
    id: 'Redmi',
    displayName: 'Redmi',
    aliases: ['redmi', 'xiaomi redmi'],
    keywords: ['redmi', 'note 14', 'note 13', 'note 12', 'note 11', 'k70'],
    modelPlaceholder: 'e.g. Redmi Note 14 Pro+, Redmi Note 13 Pro, Redmi 13C',
    models: [
      // Redmi Note series
      'Redmi Note 14 Pro+ 5G',
      'Redmi Note 14 Pro 5G',
      'Redmi Note 14 5G',
      'Redmi Note 14',
      'Redmi Note 13 Pro+ 5G',
      'Redmi Note 13 Pro 5G',
      'Redmi Note 13 Pro',
      'Redmi Note 13 5G',
      'Redmi Note 13',
      'Redmi Note 12 Pro+ 5G',
      'Redmi Note 12 Pro 5G',
      'Redmi Note 12 5G',
      'Redmi Note 12',
      'Redmi Note 11 Pro+ 5G',
      'Redmi Note 11 Pro',
      'Redmi Note 11S',
      'Redmi Note 11',
      'Redmi Note 10 Pro',
      'Redmi Note 10S',
      'Redmi Note 10',
      'Redmi Note 9 Pro',
      'Redmi Note 8 Pro',
      // Redmi number & A/C series
      'Redmi 14C',
      'Redmi 13 5G',
      'Redmi 13C 5G',
      'Redmi 13C',
      'Redmi 12 5G',
      'Redmi 12',
      'Redmi 12C',
      'Redmi 10 Prime',
      'Redmi 10',
      'Redmi 9 Power',
      'Redmi A5',
      'Redmi A3',
      'Redmi A2',
    ],
  },
  {
    id: 'POCO',
    displayName: 'POCO',
    aliases: ['poco', 'xiaomi poco'],
    keywords: ['poco', 'f6', 'x6', 'm6', 'c65'],
    modelPlaceholder: 'e.g. POCO F6 Pro, POCO X6 Pro, POCO M6 Pro',
    models: [
      // POCO F series
      'POCO F6 Pro',
      'POCO F6',
      'POCO F5 Pro',
      'POCO F5',
      'POCO F4 GT',
      'POCO F4',
      'POCO F3',
      // POCO X series
      'POCO X7 Pro',
      'POCO X6 Pro',
      'POCO X6',
      'POCO X5 Pro 5G',
      'POCO X5 5G',
      'POCO X4 Pro 5G',
      'POCO X3 Pro',
      'POCO X3',
      // POCO M & C series
      'POCO M6 Pro 5G',
      'POCO M6 Pro',
      'POCO M6 5G',
      'POCO M5',
      'POCO M4 Pro',
      'POCO C65',
      'POCO C61',
    ],
  },
  {
    id: 'OnePlus',
    displayName: 'OnePlus',
    aliases: ['oneplus', 'one plus', '1+'],
    keywords: ['oneplus', '13', '12r', '11r', 'nord'],
    modelPlaceholder: 'e.g. OnePlus 13, OnePlus 12R, OnePlus Nord CE 4',
    models: [
      'OnePlus 13',
      'OnePlus 13R',
      'OnePlus 12',
      'OnePlus 12R',
      'OnePlus 11',
      'OnePlus 11R',
      'OnePlus 10 Pro',
      'OnePlus 10T',
      'OnePlus 10R',
      'OnePlus 9 Pro',
      'OnePlus 9',
      'OnePlus 9R',
      'OnePlus 8T',
      'OnePlus 8 Pro',
      'OnePlus 7T Pro',
      'OnePlus 7 Pro',
      'OnePlus 6T',
      'OnePlus Open',
      'OnePlus Nord 4',
      'OnePlus Nord 3',
      'OnePlus Nord 2T',
      'OnePlus Nord 2',
      'OnePlus Nord CE 4',
      'OnePlus Nord CE 4 Lite',
      'OnePlus Nord CE 3 Lite',
    ],
  },
  {
    id: 'OPPO',
    displayName: 'OPPO',
    aliases: ['oppo'],
    keywords: ['oppo', 'reno', 'find x', 'f27', 'a3'],
    modelPlaceholder: 'e.g. OPPO Reno 12 Pro, OPPO F27 Pro+, OPPO A3 Pro',
    models: [
      'OPPO Find X8 Pro',
      'OPPO Find X7 Ultra',
      'OPPO Find N3 Flip',
      'OPPO Reno 12 Pro 5G',
      'OPPO Reno 12 5G',
      'OPPO Reno 11 Pro 5G',
      'OPPO Reno 11 5G',
      'OPPO Reno 10 Pro+ 5G',
      'OPPO Reno 10 5G',
      'OPPO F27 Pro+ 5G',
      'OPPO F25 Pro 5G',
      'OPPO F23 5G',
      'OPPO F21 Pro',
      'OPPO A3 Pro 5G',
      'OPPO A79 5G',
      'OPPO A78',
      'OPPO A59 5G',
      'OPPO A58',
      'OPPO A57',
      'OPPO A38',
      'OPPO A18',
      'OPPO A16',
    ],
  },
  {
    id: 'Vivo',
    displayName: 'Vivo',
    aliases: ['vivo', 'iqoo'],
    keywords: ['vivo', 'x200', 'v40', 'v30', 'y200', 't3'],
    modelPlaceholder: 'e.g. Vivo V40 Pro, Vivo X100 Pro, Vivo Y28',
    models: [
      'Vivo X200 Pro',
      'Vivo X100 Pro',
      'Vivo X90 Pro',
      'Vivo V50',
      'Vivo V40 Pro',
      'Vivo V40',
      'Vivo V30 Pro',
      'Vivo V30',
      'Vivo V29 Pro',
      'Vivo V29',
      'Vivo V27 Pro',
      'Vivo T3 Ultra',
      'Vivo T3 5G',
      'Vivo Y200 5G',
      'Vivo Y100 5G',
      'Vivo Y58 5G',
      'Vivo Y28 5G',
      'Vivo Y20',
      'Vivo Y17s',
      'iQOO 13',
      'iQOO 12',
      'iQOO Neo 9 Pro',
      'iQOO Z9 5G',
    ],
  },
  {
    id: 'Realme',
    displayName: 'Realme',
    aliases: ['realme', 'real me'],
    keywords: ['realme', 'gt 6', '13 pro', 'narzo', 'c71', 'c63'],
    modelPlaceholder: 'e.g. Realme GT 6, Realme 13 Pro+, Realme C71',
    models: [
      'Realme GT 7 Pro',
      'Realme GT 6',
      'Realme GT 6T',
      'Realme 13 Pro+ 5G',
      'Realme 13 Pro 5G',
      'Realme 12 Pro+ 5G',
      'Realme 12+ 5G',
      'Realme 11 Pro+ 5G',
      'Realme 11 Pro 5G',
      'Realme Narzo 70 Pro 5G',
      'Realme Narzo 70x 5G',
      'Realme P1 Pro 5G',
      'Realme P1 5G',
      'Realme C71',
      'Realme C67 5G',
      'Realme C65',
      'Realme C63',
      'Realme C55',
      'Realme C35',
      'Realme 8i',
      'Realme 8',
      'Realme 7',
    ],
  },
  {
    id: 'Google',
    displayName: 'Google',
    aliases: ['google', 'google pixel', 'pixel'],
    keywords: ['google', 'pixel', '9 pro', '8 pro', '7a'],
    modelPlaceholder: 'e.g. Pixel 9 Pro XL, Pixel 8 Pro, Pixel 7a',
    models: [
      'Pixel 9 Pro XL',
      'Pixel 9 Pro Fold',
      'Pixel 9 Pro',
      'Pixel 9',
      'Pixel 8 Pro',
      'Pixel 8a',
      'Pixel 8',
      'Pixel 7 Pro',
      'Pixel 7a',
      'Pixel 7',
      'Pixel 6 Pro',
      'Pixel 6a',
      'Pixel 6',
      'Pixel 5a',
      'Pixel 5',
      'Pixel 4a 5G',
    ],
  },
  {
    id: 'Motorola',
    displayName: 'Motorola',
    aliases: ['motorola', 'moto'],
    keywords: ['motorola', 'moto', 'edge', 'razr', 'g85', 'g54'],
    modelPlaceholder: 'e.g. Edge 50 Pro, Moto G85 5G, Razr 50 Ultra',
    models: [
      'Motorola Edge 50 Ultra',
      'Motorola Edge 50 Pro',
      'Motorola Edge 50 Fusion',
      'Motorola Edge 40 Pro',
      'Motorola Edge 40 Neo',
      'Motorola Razr 50 Ultra',
      'Motorola Razr 40 Ultra',
      'Moto G85 5G',
      'Moto G84 5G',
      'Moto G64 5G',
      'Moto G54 5G',
      'Moto G34 5G',
      'Moto G24 Power',
      'Moto G14',
    ],
  },
  {
    id: 'Nothing',
    displayName: 'Nothing',
    aliases: ['nothing', 'nothing phone', 'cmf'],
    keywords: ['nothing', 'phone 2a', 'phone 2', 'cmf phone'],
    modelPlaceholder: 'e.g. Phone (2a) Plus, Phone (2), CMF Phone 1',
    models: [
      'Nothing Phone (3a) Pro',
      'Nothing Phone (3a)',
      'Nothing Phone (2a) Plus',
      'Nothing Phone (2a)',
      'Nothing Phone (2)',
      'Nothing Phone (1)',
      'CMF Phone 1',
    ],
  },
  {
    id: 'Infinix',
    displayName: 'Infinix',
    aliases: ['infinix'],
    keywords: ['infinix', 'gt 20', 'zero', 'note 40', 'hot 50'],
    modelPlaceholder: 'e.g. Infinix GT 20 Pro, Note 40 Pro+, Hot 50 Pro+',
    models: [
      'Infinix GT 20 Pro',
      'Infinix GT 10 Pro',
      'Infinix Zero Ultra',
      'Infinix Zero 40 5G',
      'Infinix Zero 30 5G',
      'Infinix Note 40 Pro+ 5G',
      'Infinix Note 40 Pro',
      'Infinix Note 40',
      'Infinix Note 30 5G',
      'Infinix Hot 50 Pro+',
      'Infinix Hot 40 Pro',
      'Infinix Smart 8',
    ],
  },
  {
    id: 'Honor',
    displayName: 'Honor',
    aliases: ['honor'],
    keywords: ['honor', 'magic', '200 pro', 'x9b'],
    modelPlaceholder: 'e.g. Honor 200 Pro, Honor Magic 6 Pro, Honor X9b',
    models: [
      'Honor Magic 6 Pro',
      'Honor Magic V3',
      'Honor 200 Pro',
      'Honor 200',
      'Honor 90 5G',
      'Honor X9c',
      'Honor X9b',
      'Honor X8b',
      'Honor X7b',
      'Honor 8A',
    ],
  },
  {
    id: 'Sony Xperia',
    displayName: 'Sony Xperia',
    aliases: ['sony', 'sony xperia', 'xperia'],
    keywords: ['sony', 'xperia', '1 vi', '5 v', '10 vi'],
    modelPlaceholder: 'e.g. Xperia 1 VI, Xperia 5 V, Xperia 10 VI',
    models: [
      'Xperia 1 VI',
      'Xperia 1 V',
      'Xperia 1 IV',
      'Xperia 5 V',
      'Xperia 5 IV',
      'Xperia 10 VI',
      'Xperia 10 V',
      'Xperia Pro-I',
    ],
  },
  {
    id: 'ASUS',
    displayName: 'ASUS',
    aliases: ['asus', 'rog', 'asus rog'],
    keywords: ['asus', 'rog phone', 'zenfone'],
    modelPlaceholder: 'e.g. ROG Phone 8 Pro, Zenfone 11 Ultra',
    models: [
      'ROG Phone 9 Pro',
      'ROG Phone 8 Pro',
      'ROG Phone 8',
      'ROG Phone 7 Ultimate',
      'ROG Phone 6',
      'Zenfone 11 Ultra',
      'Zenfone 10',
      'Zenfone 9',
    ],
  },
  {
    id: 'Lenovo',
    displayName: 'Lenovo',
    aliases: ['lenovo'],
    keywords: ['lenovo', 'legion', 'tab', 'thinkpad'],
    modelPlaceholder: 'e.g. Legion Y700, Tab P12, K14 Plus',
    models: [
      'Lenovo Legion Y70',
      'Lenovo Legion Phone Duel 2',
      'Lenovo Tab P12',
      'Lenovo Tab M11',
      'Lenovo Tab M10 Plus',
      'Lenovo K14 Plus',
      'Lenovo K13 Note',
    ],
  },
];

const MANUFACTURER_BY_ID = new Map<string, ManufacturerDefinition>(
  MANUFACTURER_CATALOG.map((m) => [m.id.toLowerCase(), m])
);

const ALIAS_TO_ID = new Map<string, string>();
for (const m of MANUFACTURER_CATALOG) {
  ALIAS_TO_ID.set(m.id.toLowerCase(), m.id);
  ALIAS_TO_ID.set(m.displayName.toLowerCase(), m.id);
  for (const alias of m.aliases) {
    ALIAS_TO_ID.set(alias.toLowerCase(), m.id);
  }
}

/**
 * Resolves any raw manufacturer label or historical DB value (e.g., "Apple", "apple", "iPhone", "Huwaei")
 * to its standardized ManufacturerDefinition id (e.g., "iPhone", "Huawei").
 * Unknown legacy values are safely preserved trimmed.
 */
export function resolveManufacturerKey(rawBrand?: string | null): string {
  const cleaned = String(rawBrand || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return DEFAULT_DEVICE_BRAND;
  const normalized = normalizeDeviceBrand(cleaned);
  const direct = ALIAS_TO_ID.get(normalized.toLowerCase());
  if (direct) return direct;
  const lower = cleaned.toLowerCase();
  const aliasDirect = ALIAS_TO_ID.get(lower);
  if (aliasDirect) return aliasDirect;
  const collapsed = lower.replace(/\s+/g, '');
  for (const [alias, id] of ALIAS_TO_ID.entries()) {
    if (alias.replace(/\s+/g, '') === collapsed) return id;
  }
  return normalized;
}

/**
 * Finds the ManufacturerDefinition for any standardized id or legacy alias.
 */
export function getManufacturerDefinition(rawBrand?: string | null): ManufacturerDefinition | undefined {
  const key = resolveManufacturerKey(rawBrand);
  return MANUFACTURER_BY_ID.get(key.toLowerCase());
}

/**
 * Returns the standardized UI display name for a manufacturer (e.g. "apple" -> "iPhone", "google pixel" -> "Google").
 */
export function getManufacturerDisplayName(rawBrand?: string | null): string {
  if (!rawBrand || !String(rawBrand).trim()) return DEFAULT_DEVICE_BRAND;
  const def = getManufacturerDefinition(rawBrand);
  if (def) return def.displayName;
  return normalizeDeviceBrand(rawBrand);
}

/**
 * Formats brand + model for intake card headers & summary without "Apple" branding
 * or duplicated "iPhone iPhone 15" / "Sony Xperia Xperia 1 V".
 */
export function formatIntakeDeviceLabel(rawBrand?: string | null, rawModel?: string | null): string {
  const brandLabel = getManufacturerDisplayName(rawBrand);
  const model = String(rawModel || '').trim();
  if (!model) return `${brandLabel} · Unspecified Model`;
  if (brandLabel === 'iPhone' && /^(iphone|ipad|ipod|macbook|apple\s*watch)\b/i.test(model)) {
    return model;
  }
  if (brandLabel === 'Sony Xperia' && /^xperia\b/i.test(model)) {
    return `Sony ${model}`;
  }
  if (model.toLowerCase().startsWith(brandLabel.toLowerCase())) {
    return model;
  }
  if (/^other(\s+manufacturer|\s+brand)?$/i.test(brandLabel)) {
    return model;
  }
  return `${brandLabel} ${model}`;
}

export interface DynamicPriceCatalogRow {
  brand?: string | null;
  model?: string | null;
  deviceType?: string | null;
}

/**
 * Merges static verified manufacturer models with live catalog entries from /api/repair-prices,
 * ensuring brand aliases map safely (e.g. RepairPrice "Iphone" / "Apple" -> 'iPhone'),
 * deduplicating models case-insensitively, and preventing cross-brand pollution.
 */
export function buildMergedManufacturerCatalog(
  dynamicRows: DynamicPriceCatalogRow[] = []
): ManufacturerDefinition[] {
  const extrasByBrand = new Map<string, Map<string, string>>();
  const customBrands = new Map<string, { displayName: string; models: Map<string, string> }>();

  for (const row of dynamicRows) {
    const rawBrand = String(row?.brand || '').trim();
    const rawModel = String(row?.model || '').trim().replace(/\s+/g, ' ');
    if (!rawBrand) continue;

    // Detect if RepairPrice puts "Redmi Note..." under "Xiaomi", or keep under resolved brand
    let targetId = resolveManufacturerKey(rawBrand);
    if (targetId === 'Xiaomi' && /^redmi\b/i.test(rawModel)) {
      targetId = 'Redmi';
    } else if (targetId === 'Xiaomi' && /^poco\b/i.test(rawModel)) {
      targetId = 'POCO';
    }

    const known = MANUFACTURER_BY_ID.get(targetId.toLowerCase());
    if (known) {
      if (!extrasByBrand.has(known.id)) {
        extrasByBrand.set(known.id, new Map());
      }
      if (rawModel) {
        const prettyModel = normalizeCatalogModelForBrand(known.id, rawModel);
        extrasByBrand.get(known.id)!.set(prettyModel.toLowerCase(), prettyModel);
      }
    } else {
      const customKey = targetId.toLowerCase();
      if (!customBrands.has(customKey)) {
        const displayName = normalizeDeviceBrand(rawBrand);
        customBrands.set(customKey, { displayName, models: new Map() });
      }
      if (rawModel) {
        customBrands.get(customKey)!.models.set(rawModel.toLowerCase(), rawModel);
      }
    }
  }

  const merged: ManufacturerDefinition[] = MANUFACTURER_CATALOG.map((def) => {
    const seen = new Map<string, string>();
    for (const m of def.models) {
      seen.set(m.toLowerCase(), m);
    }
    const extra = extrasByBrand.get(def.id);
    if (extra) {
      for (const [k, m] of extra.entries()) {
        if (!seen.has(k)) {
          seen.set(k, m);
        }
      }
    }
    return {
      ...def,
      models: Array.from(seen.values()),
    };
  });

  const customEntries: ManufacturerDefinition[] = Array.from(customBrands.entries()).map(([id, info]) => ({
    id: info.displayName,
    displayName: info.displayName,
    aliases: [id, info.displayName.toLowerCase()],
    keywords: [id, info.displayName.toLowerCase()],
    models: Array.from(info.models.values()),
    modelPlaceholder: `Enter ${info.displayName} model`,
  }));

  merged.push(...customEntries);

  return merged;
}

function normalizeCatalogModelForBrand(brandId: string, rawModel: string): string {
  const clean = rawModel.trim().replace(/\s+/g, ' ');
  if (brandId === 'iPhone') {
    if (/^(\d{1,2}|xs|xr|x|se)\b/i.test(clean)) {
      return `iPhone ${clean}`
        .replace(/\bpro\b/gi, 'Pro')
        .replace(/\bmax\b/gi, 'Max')
        .replace(/\bmini\b/gi, 'Mini')
        .replace(/\bplus\b/gi, 'Plus')
        .replace(/\bxsmax\b/gi, 'XS Max')
        .replace(/\bxs\b/gi, 'XS')
        .replace(/\bxr\b/gi, 'XR');
    }
    return clean
      .replace(/^iphone\b/i, 'iPhone')
      .replace(/^ipad\b/i, 'iPad')
      .replace(/\bpro\b/gi, 'Pro')
      .replace(/\bmax\b/gi, 'Max');
  }
  return clean;
}

/**
 * Brand ownership heuristics to reject cross-brand combinations (e.g., Samsung + "iPhone 15 Pro Max")
 * while allowing legitimate custom models for any selected manufacturer.
 */
const BRAND_EXCLUSIVE_PREFIXES: Array<{ brandId: string; pattern: RegExp }> = [
  { brandId: 'iPhone', pattern: /^(iphone|ipad|macbook|apple\s*watch)\b/i },
  { brandId: 'Samsung', pattern: /^galaxy\b/i },
  { brandId: 'Redmi', pattern: /^redmi\b/i },
  { brandId: 'POCO', pattern: /^poco\b/i },
  { brandId: 'OnePlus', pattern: /^oneplus\b/i },
  { brandId: 'Google', pattern: /^(google\s+)?pixel\b/i },
  { brandId: 'TECNO', pattern: /^(tecno|camon|spark|pova|phantom)\b/i },
  { brandId: 'Infinix', pattern: /^infinix\b/i },
  { brandId: 'Sony Xperia', pattern: /^(sony\s+)?xperia\b/i },
  { brandId: 'ASUS', pattern: /^(rog\s+phone|zenfone)\b/i },
  { brandId: 'Nothing', pattern: /^(nothing\s+phone|cmf\s+phone)\b/i },
  { brandId: 'Nokia', pattern: /^nokia\b/i },
  { brandId: 'Honor', pattern: /^honor\b/i },
  { brandId: 'Huawei', pattern: /^(huawei|pura\s+\d+|nova\s+\d+|mate\s+\d+)\b/i },
  { brandId: 'Motorola', pattern: /^(motorola|moto\s+[a-z]\d+|razr\s+\d+)\b/i },
  { brandId: 'OPPO', pattern: /^(oppo|reno\s+\d+)\b/i },
  { brandId: 'Vivo', pattern: /^(vivo|iqoo)\b/i },
  { brandId: 'Realme', pattern: /^realme\b/i },
];

/**
 * Checks whether a model belongs to or is compatible with the selected manufacturer.
 * Returns false if the model unambiguously belongs to a different manufacturer.
 */
export function isModelCompatibleWithBrand(
  brandRaw: string | null | undefined,
  modelRaw: string | null | undefined,
  catalog: readonly ManufacturerDefinition[] = MANUFACTURER_CATALOG
): boolean {
  const model = String(modelRaw || '').trim();
  if (!model) return false;

  const brandId = resolveManufacturerKey(brandRaw);
  const targetDef = catalog.find((m) => m.id.toLowerCase() === brandId.toLowerCase());
  if (targetDef && targetDef.models.some((m) => m.toLowerCase() === model.toLowerCase())) {
    return true;
  }

  if (/^other$/i.test(brandId)) return true;

  // Reject if the model matches another manufacturer's exclusive model series
  for (const rule of BRAND_EXCLUSIVE_PREFIXES) {
    if (rule.pattern.test(model)) {
      if (rule.brandId.toLowerCase() === brandId.toLowerCase()) return true;
      return false;
    }
  }

  return true;
}

/**
 * Filters a manufacturer's model list by search query, keeping exact prefix matches first.
 */
export function filterManufacturerModels(
  brandRaw: string | null | undefined,
  query: string,
  catalog: readonly ManufacturerDefinition[] = MANUFACTURER_CATALOG
): string[] {
  const brandId = resolveManufacturerKey(brandRaw);
  const def = catalog.find((m) => m.id.toLowerCase() === brandId.toLowerCase());
  if (!def) return [];

  const q = query.trim().toLowerCase();
  if (!q) return [...def.models];

  const tokens = q.split(/\s+/).filter(Boolean);
  const startsWith: string[] = [];
  const contains: string[] = [];

  for (const m of def.models) {
    const lower = m.toLowerCase();
    if (tokens.every((t) => lower.includes(t))) {
      if (lower.startsWith(q)) {
        startsWith.push(m);
      } else {
        contains.push(m);
      }
    }
  }
  return [...startsWith, ...contains];
}
