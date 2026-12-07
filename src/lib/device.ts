/**
 * Device metadata detection & secure persistent identifier management
 */
import {
  DEFAULT_DEVICE_BRAND,
  DEVICE_BRANDS,
  type DeviceBrandOption,
  type StandardizedDeviceBrand,
  normalizeDeviceBrand,
  normalizeDeviceBrandOrDefault,
  isStandardDeviceBrand,
  matchesBrandFilter,
  getBrandSearchIlikeTerms,
  matchesDeviceSearchQuery,
} from './deviceBrands';

export {
  DEFAULT_DEVICE_BRAND,
  DEVICE_BRANDS,
  type DeviceBrandOption,
  type StandardizedDeviceBrand,
  normalizeDeviceBrand,
  normalizeDeviceBrandOrDefault,
  isStandardDeviceBrand,
  matchesBrandFilter,
  getBrandSearchIlikeTerms,
  matchesDeviceSearchQuery,
};

export interface DeviceInfo {
  deviceIdentifier: string;
  deviceName: string;
  deviceType: 'SMARTPHONE' | 'TABLET' | 'LAPTOP' | 'DESKTOP';
  browser: string;
  os: string;
  userAgent: string;
}

export function getDeviceIdentifier(): string {
  if (typeof window === 'undefined') return 'server-device';
  
  const KEY = 'mts_device_id_v2';
  let id = localStorage.getItem(KEY);
  if (!id || id.length < 16) {
    if (typeof crypto !== 'undefined' && crypto.randomUUID) {
      id = crypto.randomUUID();
    } else {
      id = 'dev_' + Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
    }
    localStorage.setItem(KEY, id);
  }
  return id;
}

export function getDeviceDetails(): DeviceInfo {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const id = getDeviceIdentifier();

  // Detect OS
  let os = 'Unknown OS';
  if (/iPad|iPhone|iPod/.test(ua)) {
    os = 'iOS';
  } else if (/Android/.test(ua)) {
    os = 'Android';
  } else if (/Macintosh|Mac OS X/.test(ua)) {
    os = 'macOS';
  } else if (/Windows NT 10.0/.test(ua)) {
    os = 'Windows 11 / 10';
  } else if (/Windows NT/.test(ua)) {
    os = 'Windows';
  } else if (/CrOS/.test(ua)) {
    os = 'ChromeOS';
  } else if (/Linux/.test(ua)) {
    os = 'Linux';
  }

  // Detect Browser
  let browser = 'Unknown Browser';
  if (/Edg\//.test(ua)) {
    browser = 'Microsoft Edge';
  } else if (/Chrome\//.test(ua) && !/Chromium|Edg/.test(ua)) {
    browser = 'Google Chrome';
  } else if (/Safari\//.test(ua) && !/Chrome|Chromium/.test(ua)) {
    browser = 'Apple Safari';
  } else if (/Firefox\//.test(ua)) {
    browser = 'Mozilla Firefox';
  } else if (/SamsungBrowser/.test(ua)) {
    browser = 'Samsung Internet';
  } else if (/OPR|Opera/.test(ua)) {
    browser = 'Opera';
  }

  // Detect Device Type
  let deviceType: 'SMARTPHONE' | 'TABLET' | 'LAPTOP' | 'DESKTOP' = 'DESKTOP';
  const isTouch = typeof navigator !== 'undefined' && (navigator.maxTouchPoints > 0 || 'ontouchstart' in window);
  const width = typeof window !== 'undefined' ? window.innerWidth : 1200;

  if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (isTouch && width >= 600 && width <= 1024 && os !== 'iOS' && os !== 'Android')) {
    deviceType = 'TABLET';
  } else if (/Mobi|Android|iPhone|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua) || (isTouch && width < 600)) {
    deviceType = 'SMARTPHONE';
  } else if (os === 'macOS' || (isTouch && width > 1024) || /Laptop|Notebook/i.test(ua)) {
    deviceType = 'LAPTOP';
  } else {
    deviceType = 'DESKTOP';
  }

  // User-friendly Device Name
  let deviceName = `${browser} on ${os}`;
  if (deviceType === 'SMARTPHONE') {
    if (os === 'iOS') {
      deviceName = 'Apple iPhone';
    } else if (os === 'Android') {
      if (/Samsung/i.test(ua)) deviceName = 'Samsung Galaxy Smartphone';
      else if (/Pixel/i.test(ua)) deviceName = 'Google Pixel Smartphone';
      else if (/Xiaomi|Redmi/i.test(ua)) deviceName = 'Xiaomi Smartphone';
      else deviceName = 'Android Smartphone';
    } else {
      deviceName = 'Smartphone Device';
    }
  } else if (deviceType === 'TABLET') {
    if (os === 'iOS') deviceName = 'Apple iPad';
    else if (os === 'Android') deviceName = 'Android Tablet';
    else deviceName = 'Tablet Device';
  } else if (deviceType === 'LAPTOP') {
    if (os === 'macOS') deviceName = 'Apple MacBook';
    else deviceName = `${os} Laptop`;
  } else {
    deviceName = `${os} Workstation`;
  }

  return {
    deviceIdentifier: id,
    deviceName,
    deviceType,
    browser,
    os,
    userAgent: ua,
  };
}

/**
 * Standard brand casing lookup
 */
export const BRAND_CASING: Record<string, string> = {
  apple: 'iPhone',
  'apple iphone': 'iPhone',
  iphone: 'iPhone',
  samsung: 'Samsung',
  'samsung galaxy': 'Samsung',
  xiaomi: 'Xiaomi',
  redmi: 'Redmi',
  poco: 'POCO',
  oneplus: 'OnePlus',
  google: 'Google',
  'google pixel': 'Google',
  vivo: 'Vivo',
  oppo: 'OPPO',
  realme: 'Realme',
  honor: 'Honor',
  huawei: 'Huawei',
  huwaei: 'Huawei',
  nokia: 'Nokia',
  tecno: 'TECNO',
  infinix: 'Infinix',
  itel: 'itel',
  sony: 'Sony Xperia',
  'sony xperia': 'Sony Xperia',
  xperia: 'Sony Xperia',
  motorola: 'Motorola',
  nothing: 'Nothing',
  'nothing phone': 'Nothing',
  asus: 'ASUS',
  lenovo: 'Lenovo',
  dell: 'Dell',
  hp: 'HP',
  acer: 'Acer',
};

export interface FormattedDevice {
  brand: string;
  model: string;
  fullName: string;
}

/**
 * Format brand and model safely, normalizing legacy aliases (e.g. "apple 12" -> "iPhone 12",
 * "samsung S23 ultra" -> "Samsung S23 Ultra", "google pixel 7" -> "Google Pixel 7",
 * "Sony Xperia" + "Xperia 1 V" -> "Sony Xperia 1 V").
 */
export function formatDeviceName(rawBrand?: string | null, rawModel?: string | null): FormattedDevice {
  const cleanBrand = (rawBrand || '').trim().replace(/\s+/g, ' ');
  let model = (rawModel || '').trim().replace(/\s+/g, ' ');

  if (!cleanBrand && !model) {
    return {
      brand: 'Smartphone',
      model: 'Model Unspecified',
      fullName: 'Smartphone (Model Unspecified)',
    };
  }

  let brand = cleanBrand
    ? BRAND_CASING[cleanBrand.toLowerCase()] || normalizeDeviceBrand(cleanBrand)
    : '';

  // If brand is 'Other' / 'Other Brand' / empty, check if model starts with a known brand
  if (!brand || /^other(\s+brand|\s+manufacturer)?$/i.test(brand)) {
    brand = '';
    for (const [key, pretty] of Object.entries(BRAND_CASING)) {
      const regex = new RegExp('^' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\b', 'i');
      if (regex.test(model)) {
        brand = pretty;
        if (pretty !== 'iPhone' && pretty !== 'Sony Xperia') {
          model = model.replace(regex, '').trim();
        }
        break;
      }
    }
  }

  // Strip duplicated brand prefix inside model (including "Real me c71" when brand is "Realme")
  if (brand && model) {
    if (brand.toLowerCase() === 'realme') {
      model = model.replace(/^real\s*me\b\s*/i, '').trim();
    } else if (brand === 'Sony Xperia') {
      model = model.replace(/^sony\s+xperia\b\s*/i, 'Xperia ').trim();
      if (/^sony\s+/i.test(model)) {
        model = model.replace(/^sony\s+/i, '').trim();
      }
    } else if (brand !== 'iPhone' && brand !== 'OnePlus') {
      const dupBrandRegex = new RegExp(`^${brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b\\s*`, 'i');
      model = model.replace(dupBrandRegex, '').trim();
    }
  }

  // Handle iPhone / legacy Apple devices (e.g. '12', '13 pro max', 'ip 11', 'Ip17pm', 'Ip12pm', 'xs max', 'iphone 14')
  if (
    brand === 'iPhone' ||
    /^(iphone|ipad|ipod|macbook|apple\s*watch|ip\s*\d+)/i.test(model)
  ) {
    brand = 'iPhone';
    if (!model) {
      model = 'iPhone';
    } else {
      // Expand shorthand model suffixes like "Ip17pm" -> "iPhone 17 Pro Max", "Ip14p" -> "iPhone 14 Pro"
      model = model
        .replace(/^ip\s*(\d{1,2})\s*pm\b/i, 'iPhone $1 Pro Max')
        .replace(/^ip\s*(\d{1,2})\s*p\b/i, 'iPhone $1 Pro')
        .replace(/^ip\s*(\d{1,2})\s*plus\b/i, 'iPhone $1 Plus')
        .replace(/^ip\s*(\d{1,2})\s*m\b/i, 'iPhone $1 Mini')
        .replace(/^ip\s*(\d+)/i, 'iPhone $1')
        .replace(/^ip\s+/i, 'iPhone ');
      // If it starts with just a number or series like '12', '12 pro', '13 pro max', 'xs max'
      if (/^(\d{1,2}|xs|xr|x|se)\b/i.test(model)) {
        model = 'iPhone ' + model;
      }
      // Ensure 'iphone' / 'ipad' / 'macbook' casing
      model = model
        .replace(/^iphone\b/i, 'iPhone')
        .replace(/^ipad\b/i, 'iPad')
        .replace(/^macbook\b/i, 'MacBook');
      // Fix typos like 'pron max' -> 'Pro Max'
      model = model.replace(/\bpron\b/gi, 'Pro');
      // Capitalize standard Apple suffixes
      model = model
        .replace(/\bpro\b/gi, 'Pro')
        .replace(/\bmax\b/gi, 'Max')
        .replace(/\bmini\b/gi, 'Mini')
        .replace(/\bplus\b/gi, 'Plus')
        .replace(/\bultra\b/gi, 'Ultra')
        .replace(/\bair\b/gi, 'Air')
        .replace(/\bse\b/gi, 'SE')
        .replace(/\bxs\b/gi, 'XS')
        .replace(/\bxr\b/gi, 'XR')
        .replace(/\bx\b/gi, 'X');
    }
  }

  // Handle Samsung devices (e.g. 'S23 ultra', 'S9', 'note 9', 'a54 5g')
  if (brand.toLowerCase() === 'samsung') {
    brand = 'Samsung';
    if (model) {
      model = model
        .replace(/\bultra\b/gi, 'Ultra')
        .replace(/\bplus\b/gi, 'Plus')
        .replace(/\bprime\b/gi, 'Prime')
        .replace(/\bfe\b/gi, 'FE')
        .replace(/\b5g\b/gi, '5G')
        .replace(/\b4g\b/gi, '4G')
        .replace(/\bnote\b/gi, 'Note')
        .replace(/\bgalaxy\b/gi, 'Galaxy')
        .replace(/^([a-z])(\d+[a-z]?)$/i, (_, letter, rest) => `${letter.toUpperCase()}${rest.toUpperCase()}`);
    }
  }

  // Handle OnePlus devices ('1+7 pro' -> '7 pro' preserved for strict compatibility)
  if (brand.toLowerCase() === 'oneplus') {
    brand = 'OnePlus';
    if (/^1\+\s*/.test(model)) {
      model = model.replace(/^1\+\s*/, '');
    }
  }

  // Handle Google devices ('pixel 7' -> 'Pixel 7')
  if (brand.toLowerCase() === 'google' || /^pixel\b/i.test(model)) {
    brand = 'Google';
    if (/^pixel\b/i.test(model)) {
      model = model.replace(/^pixel\b/i, 'Pixel');
    }
  }

  // Handle Xiaomi / Redmi / Poco
  if (brand.toLowerCase() === 'xiaomi' || brand.toLowerCase() === 'redmi' || brand.toLowerCase() === 'poco') {
    if (/^redmi\b/i.test(model)) {
      model = model
        .replace(/^redmi\b/i, 'Redmi')
        .replace(/\bnote\b/gi, 'Note')
        .replace(/\bpro\b/gi, 'Pro')
        .replace(/\bmax\b/gi, 'Max')
        .replace(/\bplus\b/gi, 'Plus')
        .replace(/\b5g\b/gi, '5G')
        .replace(/\b(\d+)([a-z])\b/g, (_, num, ch) => `${num}${ch.toUpperCase()}`);
    } else if (/^poco\b/i.test(model) || brand.toLowerCase() === 'poco') {
      model = model
        .replace(/^poco\b/i, 'POCO')
        .replace(/\bpro\b/gi, 'Pro')
        .replace(/\b5g\b/gi, '5G')
        .replace(/\b([a-z])(\d+)([a-z]?)\b/gi, (_, a, b, c) => `${a.toUpperCase()}${b}${c.toUpperCase()}`);
    }
  }

  // Handle Realme, Vivo, Oppo, Honor, Nokia, Motorola, Nothing, TECNO, Infinix, Huawei
  if (
    ['realme', 'vivo', 'oppo', 'honor', 'nokia', 'motorola', 'nothing', 'tecno', 'infinix', 'huawei'].includes(brand.toLowerCase()) &&
    model
  ) {
    model = model
      .replace(/\bpro\b/gi, 'Pro')
      .replace(/\bplus\b/gi, 'Plus')
      .replace(/\bpova\b/gi, 'POVA')
      .replace(/\bcamon\b/gi, 'Camon')
      .replace(/\bspark\b/gi, 'Spark')
      .replace(/\bphantom\b/gi, 'Phantom')
      .replace(/\bnord\b/gi, 'Nord')
      .replace(/\bmate\b/gi, 'Mate')
      .replace(/\bnova\b/gi, 'Nova')
      .replace(/\bpura\b/gi, 'Pura')
      .replace(/\b5g\b/gi, '5G')
      .replace(/\b([a-z]{1,2})(\d+[a-z]?)\b/gi, (_, prefix, num) => `${prefix.toUpperCase()}${num.toUpperCase()}`);
  }

  // If brand is still unspecified or 'Other'
  if (!brand || /^other(\s+brand|\s+manufacturer)?$/i.test(brand)) {
    brand = model ? 'Device' : 'Smartphone';
  }

  // Clean extra spaces
  model = model.replace(/\s+/g, ' ').trim();

  // Construct full name without duplicating brand
  let fullName = '';
  if (brand && model) {
    if (brand === 'iPhone' && /^(iphone|ipad|ipod|macbook|apple\s*watch)\b/i.test(model)) {
      fullName = model;
    } else if (brand === 'Sony Xperia' && /^xperia\b/i.test(model)) {
      fullName = `Sony ${model}`;
    } else if (model.toLowerCase().startsWith(brand.toLowerCase())) {
      fullName = model;
    } else {
      fullName = `${brand} ${model}`;
    }
  } else if (brand) {
    fullName = brand === 'iPhone' ? 'iPhone' : `${brand} Device`;
  } else if (model) {
    fullName = model;
  } else {
    fullName = 'Smartphone (Model Unspecified)';
  }

  return {
    brand,
    model: model || 'Model Unspecified',
    fullName: fullName.trim(),
  };
}

/**
 * Classifies formatted device for subtle UI iconography
 */
export function getDeviceCategory(brand?: string | null, model?: string | null): 'TABLET' | 'LAPTOP' | 'SMARTPHONE' {
  const combined = `${brand || ''} ${model || ''}`.toLowerCase();
  if (/\b(ipad|tab|tablet|pad)\b/.test(combined)) return 'TABLET';
  if (/\b(macbook|laptop|thinkpad|inspiron|pavilion|vivobook|zenbook|ideapad)\b/.test(combined)) return 'LAPTOP';
  return 'SMARTPHONE';
}

/**
 * Safely extract device data from any repair record (supporting both camelCase and snake_case)
 */
export function getRepairDeviceDisplay(repair: any): FormattedDevice & { imei: string; color: string; condition: string; accessories: string } {
  if (!repair || typeof repair !== 'object') {
    return {
      brand: 'Smartphone',
      model: 'Model Unspecified',
      fullName: 'Smartphone (Model Unspecified)',
      imei: 'N/A',
      color: 'Standard',
      condition: 'Normal',
      accessories: 'None',
    };
  }

  const rawBrand = repair.deviceBrand || repair.device_brand || repair.brand || '';
  const rawModel = repair.deviceModel || repair.device_model || repair.model || '';
  const imei = repair.imeiNumber || repair.imei_sn || repair.imei || repair.serialNumber || 'N/A';
  const color = repair.deviceColor || repair.device_color || repair.color || 'Standard';
  const condition = repair.deviceCondition || repair.device_condition || repair.condition || 'Normal';
  const accessories = repair.accessoriesReceived || repair.accessories_received || repair.accessories || 'None';

  const formatted = formatDeviceName(rawBrand, rawModel);

  return {
    ...formatted,
    imei,
    color,
    condition,
    accessories,
  };
}

