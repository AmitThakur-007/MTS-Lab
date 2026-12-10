import type { DeviceTypeId, RepairPriceItem } from '@/store/serviceCache';

export const MTS_WHATSAPP_NUMBER = '9779869276668';

export type DetectedIntentCategory =
  | 'Display'
  | 'Front Glass'
  | 'Lining'
  | 'Flex Change'
  | 'Green / White Screen'
  | 'Battery'
  | 'Charging'
  | 'Microphone'
  | 'Speaker'
  | 'Camera'
  | 'Motherboard / IC'
  | 'Back Glass'
  | 'Water Damage'
  | 'Software'
  | 'Face ID / Fingerprint'
  | 'Network';

export interface RecognizedDeviceInfo {
  displayName: string;
  brand: string;
  modelTokenKey: string;
  deviceType: Exclude<DeviceTypeId, 'all'> | null;
  isCatalogSupported: boolean;
  matchedTerms: string[];
  matchKind: 'exact_model' | 'series_family';
}

export interface RecognizedRepairIntent {
  category: DetectedIntentCategory;
  label: string;
  matchedTerms: string[];
  searchKeywords: string[];
  matchCategories: string[];
}

export interface RecognizedProblemIntent {
  key: string;
  label: string;
  matchedTerms: string[];
  searchKeywords: string[];
  matchCategories: string[];
}

export interface SearchQueryAnalysis {
  rawQuery: string;
  normalizedQuery: string;
  expandedQuery: string;
  recognizedDevice: RecognizedDeviceInfo | null;
  recognizedRepairType: RecognizedRepairIntent | null;
  recognizedProblem: RecognizedProblemIntent | null;
  inferredDeviceType: Exclude<DeviceTypeId, 'all'> | null;
  hasUnsupportedDeviceModel: boolean;
  remainingMeaningfulTokens: string[];
}

export interface EmptySearchDiagnostics {
  title: string;
  description: string;
  reason: 'unsupported_model' | 'brand_conflict' | 'device_type_conflict' | 'no_matching_service' | 'filter_empty';
  whatsappUrl: string;
}

const STOP_WORDS = new Set([
  'for',
  'my',
  'the',
  'a',
  'an',
  'of',
  'in',
  'on',
  'at',
  'to',
  'with',
  'and',
  'or',
  'is',
  'are',
  'was',
  'not',
  'no',
  'won',
  'wont',
  'does',
  'doesnt',
  'fix',
  'repair',
  'service',
  'services',
  'price',
  'cost',
  'replace',
  'issue',
  'problem',
  'broken',
  'damaged',
  'working',
  'work',
  'device',
  'phone',
  'mobile',
  'smartphone',
  'model',
]);

const MODIFIER_TOKENS = new Set(['pro', 'max', 'plus', 'mini', 'ultra', 'fe', 'lite', 'se', 'air', 'studio']);

const KNOWN_PHONE_BRANDS = new Set([
  'apple',
  'iphone',
  'samsung',
  'galaxy',
  'xiaomi',
  'redmi',
  'poco',
  'oneplus',
  'google',
  'pixel',
  'vivo',
  'oppo',
  'realme',
  'nothing',
  'motorola',
  'moto',
  'nokia',
  'huawei',
  'honor',
  'tecno',
  'infinix',
  'asus',
  'rog',
  'iqoo',
]);

const KNOWN_LAPTOP_BRANDS = new Set(['macbook', 'thinkpad', 'ideapad', 'zenbook', 'vivobook', 'xps', 'pavilion', 'spectre', 'inspiron', 'dell', 'hp', 'lenovo', 'acer']);
const KNOWN_TABLET_TOKENS = new Set(['ipad', 'tablet', 'tab']);
const KNOWN_TV_TOKENS = new Set(['tv', 'television', 'bravia', 'qled', 'uhd', 'sony', 'lg']);

/**
 * Normalizes punctuation and spacing for search comparisons.
 */
export function normalizeSearchText(str?: string | null): string {
  if (!str) return '';
  return String(str)
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^\w\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Expands glued model tokens like "iphone13pro", "s23ultra", "macbookair", "ipadpro"
 * so spacing differences never break matching.
 */
export function expandCompactModelTokens(normalized: string): string {
  if (!normalized) return '';
  return normalized
    .replace(/\biphone(?=\d)/g, 'iphone ')
    .replace(/\bipad(?=[a-z0-9])/g, 'ipad ')
    .replace(/\bmacbook(?=[a-z0-9])/g, 'macbook ')
    .replace(/\bgalaxy(?=[a-z0-9])/g, 'galaxy ')
    .replace(/\boneplus(?=\d)/g, 'oneplus ')
    .replace(/\bpixel(?=\d)/g, 'pixel ')
    .replace(/\bredmi(?=[a-z0-9])/g, 'redmi ')
    .replace(/\bpoco(?=[a-z0-9])/g, 'poco ')
    .replace(/\bnothingphone(?=[a-z0-9])/g, 'nothing phone ')
    .replace(/(\d)(promax|ultra|plus|mini|pro|fe|5g)\b/g, '$1 $2')
    .replace(/\bpro(?=max\b)/g, 'pro ')
    .replace(/\b([smafz])(\d{1,3})(ultra|plus|fe|5g)?\b/g, (_m, prefix, num, mod) =>
      mod ? `${prefix}${num} ${mod}` : `${prefix}${num}`
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsWholePhrase(haystack: string, phrase: string): boolean {
  if (!haystack || !phrase) return false;
  const regex = new RegExp(`(?:^|\\s)${escapeRegex(phrase)}(?:$|\\s)`, 'i');
  return regex.test(haystack);
}

/**
 * Infers canonical hardware form factor for any catalog item.
 */
export function inferItemDeviceType(item: RepairPriceItem): Exclude<DeviceTypeId, 'all'> {
  const itemType = (item.deviceType || '').toLowerCase().trim();
  const fullText = `${item.brand || ''} ${item.model || ''} ${item.serviceName || ''} ${item.category || ''} ${item.notes || ''}`.toLowerCase();

  if (itemType === 'tablet' || itemType === 'ipad') return 'tablet';
  if (itemType === 'laptop') return 'laptop';
  if (itemType === 'smart tv' || itemType === 'tv') return 'tv';
  if (itemType === 'smartphone' || itemType === 'phone') return 'smartphone';

  if (fullText.includes('ipad') || fullText.includes('tablet') || fullText.includes('galaxy tab')) {
    return 'tablet';
  }
  if (
    fullText.includes('macbook') ||
    fullText.includes('laptop') ||
    fullText.includes('notebook') ||
    fullText.includes('thinkpad') ||
    fullText.includes('ideapad') ||
    fullText.includes('zenbook') ||
    fullText.includes('vivobook')
  ) {
    return 'laptop';
  }
  if (
    fullText.includes('smart tv') ||
    fullText.includes('television') ||
    fullText.includes('oled tv') ||
    fullText.includes('qled tv') ||
    fullText.includes('bravia') ||
    /\btv\b/.test(fullText)
  ) {
    return 'tv';
  }
  return 'smartphone';
}

/**
 * Produces a clean, non-duplicated display label for a catalog item's device model.
 * Examples:
 * - { brand: 'Iphone', model: '13 Pro' } -> 'iPhone 13 Pro'
 * - { brand: 'Apple', model: 'iPhone 11' } -> 'iPhone 11'
 * - { brand: 'Samsung', model: 'Galaxy S23' } -> 'Samsung Galaxy S23'
 * - { brand: 'Apple', model: 'MacBook Pro 14 M2' } -> 'MacBook Pro 14 M2'
 */
export function getCleanCatalogDeviceName(item: Pick<RepairPriceItem, 'brand' | 'model' | 'variant'>): string {
  const rawBrand = String(item.brand || '').trim();
  const rawModel = String(item.model || '').trim();
  const rawVariant = String(item.variant || '').trim();

  const brandLower = rawBrand.toLowerCase();
  const modelLower = rawModel.toLowerCase();

  let base = '';
  if (!rawModel) {
    base = brandLower === 'iphone' ? 'iPhone' : rawBrand;
  } else if (brandLower === 'iphone' || brandLower === 'apple iphone') {
    base = modelLower.startsWith('iphone') ? rawModel : `iPhone ${rawModel}`;
  } else if (brandLower === 'apple') {
    if (
      modelLower.startsWith('iphone') ||
      modelLower.startsWith('ipad') ||
      modelLower.startsWith('macbook') ||
      modelLower.startsWith('mac ') ||
      modelLower.startsWith('apple')
    ) {
      base = rawModel;
    } else if (/^\d{1,2}(\s|$)/.test(modelLower) || modelLower.startsWith('se') || modelLower.startsWith('x')) {
      base = `iPhone ${rawModel}`;
    } else {
      base = `Apple ${rawModel}`;
    }
  } else if (brandLower && modelLower.startsWith(brandLower)) {
    base = rawModel;
  } else if (brandLower) {
    base = `${rawBrand} ${rawModel}`;
  } else {
    base = rawModel;
  }

  // Normalize casing of leading "iphone" -> "iPhone"
  base = base.replace(/\biphone\b/gi, 'iPhone').replace(/\bipad\b/gi, 'iPad').replace(/\bmacbook\b/gi, 'MacBook');

  if (
    rawVariant &&
    !['standard', 'general', 'default', 'all'].includes(rawVariant.toLowerCase()) &&
    !base.toLowerCase().includes(rawVariant.toLowerCase())
  ) {
    base = `${base} ${rawVariant}`;
  }

  return base.replace(/\s+/g, ' ').trim();
}

function isGenericOrSeriesModel(item: RepairPriceItem): boolean {
  const modelNorm = normalizeSearchText(item.model);
  return (
    !modelNorm ||
    modelNorm === 'general' ||
    modelNorm === 'all' ||
    modelNorm.includes('all models') ||
    modelNorm.includes('all series') ||
    modelNorm.endsWith(' series')
  );
}

interface CatalogModelEntry {
  displayName: string;
  brand: string;
  deviceType: Exclude<DeviceTypeId, 'all'>;
  aliases: string[];
  modelNorm: string;
  exactKey: string;
  items: RepairPriceItem[];
}

function buildCatalogModelEntries(catalogItems: RepairPriceItem[]): CatalogModelEntry[] {
  const map = new Map<string, CatalogModelEntry>();

  for (const item of catalogItems) {
    if (isGenericOrSeriesModel(item)) continue;
    const displayName = getCleanCatalogDeviceName(item);
    const expandedModel = expandCompactModelTokens(normalizeSearchText(displayName));
    if (!expandedModel) continue;

    const rawBrandNorm = normalizeSearchText(item.brand);
    const rawModelNorm = expandCompactModelTokens(normalizeSearchText(item.model));
    const exactKey = expandedModel;

    const existing = map.get(exactKey);
    if (existing) {
      existing.items.push(item);
      continue;
    }

    const aliasSet = new Set<string>([expandedModel]);
    if (rawModelNorm && rawModelNorm !== rawBrandNorm) {
      // Only add standalone model alias when specific enough (e.g. "galaxy s23", "pixel 7", "macbook air", "ipad pro 11")
      if (rawModelNorm.length >= 3 && !/^\d+$/.test(rawModelNorm)) {
        aliasSet.add(rawModelNorm);
      }
      if (rawBrandNorm === 'samsung') {
        if (rawModelNorm.startsWith('galaxy ')) {
          const shortSamsung = rawModelNorm.replace(/^galaxy\s+/, '');
          aliasSet.add(`samsung ${shortSamsung}`);
          if (shortSamsung.length >= 3 && /^[sa]\d+|z\s?(fold|flip)/i.test(shortSamsung)) {
            aliasSet.add(shortSamsung);
          }
        } else {
          aliasSet.add(`samsung ${rawModelNorm}`);
          aliasSet.add(`samsung galaxy ${rawModelNorm}`);
          aliasSet.add(`galaxy ${rawModelNorm}`);
        }
      }
      if (rawBrandNorm === 'google' && rawModelNorm.startsWith('pixel')) {
        aliasSet.add(`google ${rawModelNorm}`);
        aliasSet.add(rawModelNorm);
      }
      if ((rawBrandNorm === 'apple' || rawBrandNorm === 'iphone') && expandedModel.startsWith('iphone ')) {
        aliasSet.add(`apple ${expandedModel}`);
      }
    }

    map.set(exactKey, {
      displayName,
      brand: rawBrandNorm === 'iphone' ? 'Apple' : item.brand,
      deviceType: inferItemDeviceType(item),
      aliases: Array.from(aliasSet).sort((a, b) => b.length - a.length),
      modelNorm: expandedModel,
      exactKey,
      items: [item],
    });
  }

  return Array.from(map.values()).sort((a, b) => b.modelNorm.length - a.modelNorm.length);
}

const SYMPTOM_PROBLEM_RULES: Array<{
  key: string;
  label: string;
  patterns: RegExp[];
  searchKeywords: string[];
  matchCategories: string[];
}> = [
  {
    key: 'green_line',
    label: 'Green / White Line',
    patterns: [/\bgreen\s*\/?\s*white\s*line(s)?\b/, /\b(green|white|pink|vertical|laser)\s+line(s)?\b/, /\blining\b/, /\blaser\s+line\b/],
    searchKeywords: ['lining', 'line', 'laser', 'green line', 'white line', 'pink line', 'vertical line'],
    matchCategories: ['lining', 'green / white screen'],
  },
  {
    key: 'wsod_gsod',
    label: 'Green / White Screen',
    patterns: [/\b(green|white)\s*\/?\s*(white|green)?\s*screen\b/, /\bwsod\b/, /\bgsod\b/],
    searchKeywords: ['green', 'white', 'green screen', 'white screen', 'wsod', 'gsod', 'flex'],
    matchCategories: ['green / white screen', 'lining', 'flex change'],
  },
  {
    key: 'touch_not_working',
    label: 'Touch Not Working',
    patterns: [/\btouch\s+(not\s+working|issue|problem|dead|frozen|glitch|ghost)\b/, /\bghost\s+touch\b/, /\btouchscreen\s+not\s+working\b/],
    searchKeywords: ['touch', 'display', 'screen', 'front glass', 'oca', 'flex'],
    matchCategories: ['display', 'front glass', 'flex change'],
  },
  {
    key: 'display_not_working',
    label: 'Display Not Working',
    patterns: [/\b(screen|display)\s+(not\s+working|black|blank|dead|issue|broken|damaged)\b/, /\b(black|blank|no)\s+(screen|display)\b/, /\bcracked\s+(screen|display)\b/],
    searchKeywords: ['display', 'screen', 'oled', 'amoled', 'lcd', 'panel', 'flex', 'black screen'],
    matchCategories: ['display', 'green / white screen', 'flex change', 'front glass'],
  },
  {
    key: 'back_glass',
    label: 'Back Glass & Panel',
    patterns: [/\b(back|rear)\s+(glass|panel|cover|housing)\b/, /\b(cracked|broken)\s+back\b/],
    searchKeywords: ['back glass', 'back panel', 'rear glass', 'rear panel', 'housing'],
    matchCategories: ['back glass', 'back panel'],
  },
  {
    key: 'front_glass',
    label: 'Front Glass (OCA)',
    patterns: [/\bfront\s+glass\b/, /\bouter\s+glass\b/, /\boca(\s+glass)?\b/, /\b(cracked|broken)\s+(front\s+)?glass\b/],
    searchKeywords: ['front glass', 'outer glass', 'oca', 'glass change', 'glass lamination'],
    matchCategories: ['front glass'],
  },
  {
    key: 'battery_draining',
    label: 'Battery Draining',
    patterns: [/\bbattery\s+(draining|drain|health|backup|swollen|bulging|dead|issue)\b/, /\bfast\s+drain(ing)?\b/, /\bdrain(ing)?\s+fast\b/],
    searchKeywords: ['battery', 'drain', 'draining', 'health', 'backup', 'cell'],
    matchCategories: ['battery'],
  },
  {
    key: 'not_charging',
    label: 'Not Charging',
    patterns: [/\b(not|no|slow)\s+charging\b/, /\bcharging\s+(issue|problem|port|pin|ic|flex|slow)\b/, /\bloose\s+(charging\s+)?port\b/, /\bwont\s+charge\b/],
    searchKeywords: ['charging', 'charge', 'port', 'type-c', 'lightning', 'pin', 'socket', 'charging ic'],
    matchCategories: ['charging', 'motherboard / ic', 'flex change'],
  },
  {
    key: 'mic_issue',
    label: 'Microphone Issue',
    patterns: [/\b(mic|microphone)\s+(not\s+working|issue|problem|low|dead|muffled)\b/, /\bno\s+voice\b/],
    searchKeywords: ['microphone', 'mic', 'voice'],
    matchCategories: ['microphone'],
  },
  {
    key: 'no_sound',
    label: 'Speaker & Audio',
    patterns: [/\b(no|low)\s+(sound|audio|volume)\b/, /\b(speaker|earpiece|ringer|audio)\s+(not\s+working|issue|problem|crackling|low)\b/],
    searchKeywords: ['speaker', 'sound', 'audio', 'earpiece', 'ringer', 'buzzer'],
    matchCategories: ['speaker'],
  },
  {
    key: 'camera_not_working',
    label: 'Camera Not Working',
    patterns: [/\bcamera\s+(not\s+working|black|blur|blurry|cracked|broken|lens|issue|focus)\b/, /\bblurry\s+camera\b/, /\b(rear|front)\s+camera\b/],
    searchKeywords: ['camera', 'lens', 'sensor', 'focus', 'cam'],
    matchCategories: ['camera'],
  },
  {
    key: 'water_damage',
    label: 'Water Damage',
    patterns: [/\b(water|liquid)\s+(damage|spill|drop|dropped)\b/, /\bdropped\s+in\s+water\b/, /\bwet\s+(phone|device)\b/],
    searchKeywords: ['water', 'liquid', 'corrosion', 'ultrasonic', 'revival'],
    matchCategories: ['water damage', 'motherboard / ic'],
  },
  {
    key: 'not_turning_on',
    label: 'Phone Not Turning On',
    patterns: [/\bnot\s+(turning|powering|booting|switching)\s+on\b/, /\bwont\s+(turn|power|boot|switch)\s+on\b/, /\bdead\s+(phone|device|motherboard|board)\b/, /\bno\s+power\b/],
    searchKeywords: ['motherboard', 'power ic', 'ic', 'short', 'dead', 'no power', 'board', 'battery', 'pmic'],
    matchCategories: ['motherboard / ic', 'battery', 'water damage'],
  },
  {
    key: 'software_issue',
    label: 'Software & Bootloop',
    patterns: [/\bboot\s*loop\b/, /\bstuck\s+on\s+(apple\s+)?logo\b/, /\bhang\s+on\s+logo\b/, /\bsoftware\s+(issue|flash|update|unlock|dead)\b/],
    searchKeywords: ['software', 'bootloop', 'flash', 'os', 'logo', 'unlock', 'restore'],
    matchCategories: ['software'],
  },
  {
    key: 'biometrics_issue',
    label: 'Face ID & Biometrics',
    patterns: [/\bface\s*id\b/, /\bfinger\s*print\b/, /\btouch\s*id\b/, /\bbiometric(s)?\b/],
    searchKeywords: ['face id', 'fingerprint', 'touch id', 'biometric'],
    matchCategories: ['face id / fingerprint'],
  },
  {
    key: 'network_issue',
    label: 'Network & Signal',
    patterns: [/\b(no|low|weak)\s+(network|signal|wifi|sim)\b/, /\b(wifi|network|signal|sim)\s+(not\s+working|issue|problem)\b/],
    searchKeywords: ['network', 'signal', 'wifi', 'baseband', 'antenna', 'sim'],
    matchCategories: ['network', 'motherboard / ic'],
  },
];

const REPAIR_TYPE_RULES: Array<{
  category: DetectedIntentCategory;
  label: string;
  patterns: RegExp[];
  searchKeywords: string[];
  matchCategories: string[];
}> = [
  {
    category: 'Front Glass',
    label: 'Front Glass (OCA)',
    patterns: [/\bfront\s+glass\b/, /\bouter\s+glass\b/, /\boca\b/, /\bglass\s+(change|replacement|lamination)\b/],
    searchKeywords: ['front glass', 'outer glass', 'oca', 'glass change', 'glass replacement'],
    matchCategories: ['front glass'],
  },
  {
    category: 'Back Glass',
    label: 'Back Glass & Panel',
    patterns: [/\bback\s+glass\b/, /\brear\s+glass\b/, /\bback\s+panel\b/, /\bhousing\b/],
    searchKeywords: ['back glass', 'back panel', 'rear glass', 'housing'],
    matchCategories: ['back glass', 'back panel'],
  },
  {
    category: 'Lining',
    label: 'Laser Line Removal',
    patterns: [/\blining\b/, /\blaser\s*line\b/, /\bline\s*removal\b/],
    searchKeywords: ['lining', 'laser', 'line removal', 'green line', 'white line'],
    matchCategories: ['lining'],
  },
  {
    category: 'Flex Change',
    label: 'Flex Cable Bonding',
    patterns: [/\bflex(\s+(cable|change|bonding|replacement))?\b/, /\bribbon\b/, /\bfpc\b/],
    searchKeywords: ['flex', 'flex change', 'flex cable', 'flex bonding'],
    matchCategories: ['flex change'],
  },
  {
    category: 'Green / White Screen',
    label: 'Green / White Screen Recovery',
    patterns: [/\bgreen\s*\/?\s*white\b/, /\bwsod\b/, /\bgsod\b/],
    searchKeywords: ['green', 'white', 'wsod', 'gsod', 'green / white screen'],
    matchCategories: ['green / white screen'],
  },
  {
    category: 'Display',
    label: 'Display Replacement',
    patterns: [/\bdisplay(\s+replacement)?\b/, /\bscreen(\s+replacement)?\b/, /\boled\b/, /\bamoled\b/, /\blcd\b/],
    searchKeywords: ['display', 'screen', 'oled', 'amoled', 'lcd', 'panel'],
    matchCategories: ['display'],
  },
  {
    category: 'Battery',
    label: 'Battery Replacement',
    patterns: [/\bbattery(\s+replacement)?\b/, /\bbatt\b/],
    searchKeywords: ['battery', 'batt', 'cell'],
    matchCategories: ['battery'],
  },
  {
    category: 'Charging',
    label: 'Charging Port & Pin',
    patterns: [/\bcharging(\s+(port|pin|flex|repair))?\b/, /\btype\s*c\b/, /\blightning\s+port\b/, /\busb\s+port\b/],
    searchKeywords: ['charging', 'charge', 'port', 'pin', 'socket', 'type-c'],
    matchCategories: ['charging'],
  },
  {
    category: 'Camera',
    label: 'Camera & Lens',
    patterns: [/\bcamera(\s+lens)?\b/, /\bcam\b/],
    searchKeywords: ['camera', 'lens', 'sensor', 'cam'],
    matchCategories: ['camera'],
  },
  {
    category: 'Microphone',
    label: 'Microphone Repair',
    patterns: [/\bmicrophone\b/, /\bmic\b/],
    searchKeywords: ['microphone', 'mic', 'voice'],
    matchCategories: ['microphone'],
  },
  {
    category: 'Speaker',
    label: 'Speaker & Audio',
    patterns: [/\bspeaker\b/, /\baudio\b/, /\bearpiece\b/, /\bringer\b/, /\bsound\b/],
    searchKeywords: ['speaker', 'audio', 'earpiece', 'ringer', 'sound'],
    matchCategories: ['speaker'],
  },
  {
    category: 'Motherboard / IC',
    label: 'Motherboard & IC Repair',
    patterns: [/\bmotherboard\b/, /\bic(\s+repair)?\b/, /\bmicro\s*soldering\b/, /\blogic\s+board\b/, /\bchip\s*level\b/],
    searchKeywords: ['motherboard', 'ic', 'chip', 'logic', 'board', 'short', 'micro soldering'],
    matchCategories: ['motherboard / ic', 'motherboard', 'ic'],
  },
  {
    category: 'Water Damage',
    label: 'Water Damage Revival',
    patterns: [/\bwater(\s+damage)?\b/, /\bliquid(\s+damage)?\b/],
    searchKeywords: ['water', 'liquid', 'corrosion'],
    matchCategories: ['water damage'],
  },
  {
    category: 'Software',
    label: 'Software & Flash',
    patterns: [/\bsoftware\b/, /\bflash(ing)?\b/, /\bunlock\b/],
    searchKeywords: ['software', 'flash', 'os', 'unlock', 'bootloop'],
    matchCategories: ['software'],
  },
  {
    category: 'Face ID / Fingerprint',
    label: 'Face ID & Biometrics',
    patterns: [/\bface\s*id\b/, /\bfingerprint\b/, /\bbiometric(s)?\b/],
    searchKeywords: ['face id', 'fingerprint', 'biometric'],
    matchCategories: ['face id / fingerprint'],
  },
  {
    category: 'Network',
    label: 'Network & Signal',
    patterns: [/\bnetwork\b/, /\bsignal\b/, /\bwifi\b/],
    searchKeywords: ['network', 'signal', 'wifi'],
    matchCategories: ['network'],
  },
];

function inferDeviceTypeFromQueryText(expandedQuery: string): Exclude<DeviceTypeId, 'all'> | null {
  if (!expandedQuery) return null;
  if (
    /\bsmart\s+tv\b|\btv\b|\btelevision\b|\bbravia\b|\bqled\b/.test(expandedQuery)
  ) {
    return 'tv';
  }
  if (/\bipad\b|\btablet\b|\bgalaxy\s+tab\b/.test(expandedQuery)) {
    return 'tablet';
  }
  if (
    /\bmacbook\b|\blaptop\b|\bnotebook\b|\bthinkpad\b|\bideapad\b|\bzenbook\b|\bvivobook\b|\bxps\b|\bdell\b|\bhp\b|\blenovo\b|\bacer\b/.test(
      expandedQuery
    )
  ) {
    return 'laptop';
  }
  if (
    /\biphone\b|\bgalaxy\b|\bsmartphone\b|\bphone\b|\bsamsung\b|\bpixel\b|\boneplus\b|\bredmi\b|\bpoco\b|\bxiaomi\b|\bnothing\b|\boppo\b|\bvivo\b|\brealme\b|\bs\d{2}\b|\ba\d{2}\b|\bz\s*(fold|flip)\b/.test(
      expandedQuery
    )
  ) {
    return 'smartphone';
  }
  return null;
}

/**
 * Checks whether a query contains an explicit specific device model reference that
 * isn't present in the catalog (e.g., "iPhone 17", "Samsung S99", "Pixel 20", "Nokia 3310").
 */
function hasSpecificModelTokenNotInCatalog(expandedQuery: string): boolean {
  const tokens = expandedQuery.split(' ').filter(Boolean);
  if (tokens.length === 0) return false;

  const hasBrandToken = tokens.some(
    (t) =>
      KNOWN_PHONE_BRANDS.has(t) ||
      KNOWN_LAPTOP_BRANDS.has(t) ||
      KNOWN_TABLET_TOKENS.has(t) ||
      KNOWN_TV_TOKENS.has(t)
  );
  const hasModelNumberOrSeriesToken = tokens.some(
    (t) =>
      /^\d{1,4}$/.test(t) ||
      /^[sa]\d{2}$/i.test(t) ||
      /^[mz]\d{1,2}$/i.test(t) ||
      /^(fold|flip|note)\d*$/i.test(t)
  );

  return hasBrandToken && hasModelNumberOrSeriesToken;
}

function stripMatchedPhrase(source: string, phrase: string): string {
  if (!phrase) return source;
  const regex = new RegExp(`(?:^|\\s)${escapeRegex(phrase)}(?=$|\\s)`, 'gi');
  return source.replace(regex, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Analyzes a user search query against the loaded catalog items without inventing compatibility.
 */
export function analyzeServiceSearchQuery(
  rawQuery: string,
  catalogItems: RepairPriceItem[]
): SearchQueryAnalysis {
  const trimmed = String(rawQuery || '').trim();
  const normalizedQuery = normalizeSearchText(trimmed);
  const expandedQuery = expandCompactModelTokens(normalizedQuery);

  if (!expandedQuery) {
    return {
      rawQuery: trimmed,
      normalizedQuery: '',
      expandedQuery: '',
      recognizedDevice: null,
      recognizedRepairType: null,
      recognizedProblem: null,
      inferredDeviceType: null,
      hasUnsupportedDeviceModel: false,
      remainingMeaningfulTokens: [],
    };
  }

  let workingText = expandedQuery;

  // 1. Detect Problem / Symptom first (most specific user phrasing)
  let recognizedProblem: RecognizedProblemIntent | null = null;
  for (const rule of SYMPTOM_PROBLEM_RULES) {
    for (const pattern of rule.patterns) {
      const m = workingText.match(pattern);
      if (m) {
        recognizedProblem = {
          key: rule.key,
          label: rule.label,
          matchedTerms: m[0].split(/\s+/).filter(Boolean),
          searchKeywords: rule.searchKeywords,
          matchCategories: rule.matchCategories,
        };
        workingText = stripMatchedPhrase(workingText, m[0]);
        break;
      }
    }
    if (recognizedProblem) break;
  }

  // 2. Detect Repair Type from remaining text so symptom intents are not over-constrained
  let recognizedRepairType: RecognizedRepairIntent | null = null;
  for (const rule of REPAIR_TYPE_RULES) {
    for (const pattern of rule.patterns) {
      const m = workingText.match(pattern);
      if (m) {
        recognizedRepairType = {
          category: rule.category,
          label: rule.label,
          matchedTerms: m[0].split(/\s+/).filter(Boolean),
          searchKeywords: rule.searchKeywords,
          matchCategories: rule.matchCategories,
        };
        workingText = stripMatchedPhrase(workingText, m[0]);
        break;
      }
    }
    if (recognizedRepairType) break;
  }

  // 3. Match Recognized Catalog Device Model
  const catalogModels = buildCatalogModelEntries(catalogItems);
  let recognizedDevice: RecognizedDeviceInfo | null = null;

  // 3a. Exact model / alias match (longest alias first)
  let bestEntry: CatalogModelEntry | null = null;
  let bestAlias = '';
  for (const entry of catalogModels) {
    for (const alias of entry.aliases) {
      if (containsWholePhrase(expandedQuery, alias)) {
        if (alias.length > bestAlias.length) {
          bestAlias = alias;
          bestEntry = entry;
        }
      }
    }
  }

  // 3b. Series family prefix match (e.g. "MacBook Air" matching "MacBook Air M1" / "MacBook Air M2",
  //     or "iPad Pro" matching "iPad Pro 11" / "iPad Pro 12.9") ONLY when user didn't pass an unrecognized model number
  if (!bestEntry) {
    const queryDeviceTokens = workingText
      .split(' ')
      .filter((t) => t && !STOP_WORDS.has(t));
    const cleanDevicePhrase = queryDeviceTokens.join(' ').trim();

    if (cleanDevicePhrase && cleanDevicePhrase.length >= 4) {
      const hasNumericToken = /\d/.test(cleanDevicePhrase);
      const hasModifierToken = queryDeviceTokens.some((t) => MODIFIER_TOKENS.has(t));

      const prefixMatches = catalogModels.filter((entry) => {
        // Guard: if user searched "iPhone 13" and no exact "iPhone 13" exists, never auto-match "iPhone 13 Pro"
        if (hasNumericToken) {
          return false;
        }
        // Only match series families like "MacBook Air", "MacBook Pro", "iPad Pro", "iPad Air"
        if (!hasModifierToken && !cleanDevicePhrase.startsWith('macbook') && !cleanDevicePhrase.startsWith('ipad')) {
          return false;
        }
        return entry.aliases.some((alias) => alias.startsWith(`${cleanDevicePhrase} `));
      });

      if (prefixMatches.length > 0) {
        const prettySeries = cleanDevicePhrase
          .split(' ')
          .map((w) => {
            if (w === 'macbook') return 'MacBook';
            if (w === 'ipad') return 'iPad';
            if (w === 'iphone') return 'iPhone';
            return w.charAt(0).toUpperCase() + w.slice(1);
          })
          .join(' ');
        recognizedDevice = {
          displayName: prettySeries,
          brand: prefixMatches[0].brand,
          modelTokenKey: cleanDevicePhrase,
          deviceType: prefixMatches[0].deviceType,
          isCatalogSupported: true,
          matchedTerms: queryDeviceTokens,
          matchKind: 'series_family',
        };
        workingText = stripMatchedPhrase(workingText, cleanDevicePhrase);
      }
    }
  } else {
    recognizedDevice = {
      displayName: bestEntry.displayName,
      brand: bestEntry.brand,
      modelTokenKey: bestEntry.exactKey,
      deviceType: bestEntry.deviceType,
      isCatalogSupported: true,
      matchedTerms: bestAlias.split(/\s+/).filter(Boolean),
      matchKind: 'exact_model',
    };
    workingText = stripMatchedPhrase(workingText, bestAlias);
  }

  // 4. Determine unsupported explicit model query (e.g. "iPhone 17 Display" or "Nokia 3310")
  const hasUnsupportedDeviceModel =
    !recognizedDevice && hasSpecificModelTokenNotInCatalog(workingText || expandedQuery);

  // 5. Device type inference (from recognized catalog model first, else query hardware keywords)
  const inferredDeviceType = recognizedDevice?.deviceType || inferDeviceTypeFromQueryText(expandedQuery);

  // Remaining meaningful tokens not consumed by device, repair type, or symptom
  const remainingMeaningfulTokens = workingText
    .split(' ')
    .filter((t) => t && !STOP_WORDS.has(t));

  return {
    rawQuery: trimmed,
    normalizedQuery,
    expandedQuery,
    recognizedDevice,
    recognizedRepairType,
    recognizedProblem,
    inferredDeviceType,
    hasUnsupportedDeviceModel,
    remainingMeaningfulTokens,
  };
}

/**
 * Checks whether an individual catalog item matches the selected deviceType, brand, and category filters.
 */
export function matchesCatalogFacetFilters(
  item: RepairPriceItem,
  options: {
    selectedDeviceType: DeviceTypeId;
    selectedBrand: string;
    selectedCategory: string;
  }
): boolean {
  const { selectedDeviceType, selectedBrand, selectedCategory } = options;

  // Device Type filter
  if (selectedDeviceType !== 'all') {
    const inferred = inferItemDeviceType(item);
    if (inferred !== selectedDeviceType) {
      return false;
    }
  }

  // Brand filter (with smart Apple <-> iPhone alias matching)
  if (selectedBrand !== 'All Brands') {
    const b = (item.brand || '').toLowerCase().trim();
    const sel = selectedBrand.toLowerCase().trim();
    const isAppleAlias =
      (sel === 'apple' && (b === 'iphone' || b.includes('apple'))) ||
      (sel === 'iphone' && (b === 'apple' || b.includes('iphone')));
    if (b !== sel && !isAppleAlias) {
      return false;
    }
  }

  // Category filter
  if (selectedCategory !== 'all') {
    const normCat = normalizeSearchText(selectedCategory);
    const itemCat = normalizeSearchText(item.category);
    const itemService = normalizeSearchText(item.serviceName || '');
    const itemProblem = normalizeSearchText(item.problem || '');
    const itemDesc = normalizeSearchText(item.description || '');

    if (normCat === 'front glass') {
      const isFront =
        itemCat === 'front glass' ||
        itemCat.includes('front glass') ||
        (itemCat.includes('glass') && !itemCat.includes('back') && !itemCat.includes('rear')) ||
        itemService.includes('front glass') ||
        itemService.includes('outer glass') ||
        itemService.includes('oca glass') ||
        itemProblem.includes('front glass') ||
        itemDesc.includes('front glass');
      const isBack = itemCat.includes('back') || itemService.includes('back glass') || itemProblem.includes('back glass');
      if (!isFront || isBack) return false;
    } else if (normCat === 'back glass' || normCat === 'back panel') {
      const isBack =
        itemCat.includes('back') ||
        itemCat.includes('rear') ||
        itemCat.includes('panel') ||
        itemService.includes('back glass') ||
        itemService.includes('back panel') ||
        itemService.includes('rear glass') ||
        itemProblem.includes('back glass');
      if (!isBack) return false;
    } else if (normCat === 'display') {
      if (!itemCat.includes('display') && !itemCat.includes('screen')) return false;
    } else if (normCat === 'lining') {
      const isLining =
        itemCat === 'lining' ||
        itemCat.includes('lining') ||
        itemService.includes('lining') ||
        itemService.includes('laser line') ||
        itemProblem.includes('line') ||
        itemProblem.includes('lining') ||
        itemProblem.includes('laser');
      if (!isLining) return false;
    } else if (normCat === 'flex change' || normCat === 'flex') {
      if (!itemCat.includes('flex') && !itemService.includes('flex') && !itemProblem.includes('flex')) return false;
    } else if (normCat.includes('green') || normCat.includes('white')) {
      const isGw =
        itemCat.includes('green') ||
        itemCat.includes('white') ||
        itemService.includes('green') ||
        itemService.includes('white') ||
        itemProblem.includes('green') ||
        itemProblem.includes('white');
      if (!isGw) return false;
    } else if (normCat === 'battery') {
      if (!itemCat.includes('battery') && !itemService.includes('battery') && !itemProblem.includes('battery')) return false;
    } else if (normCat === 'charging') {
      if (
        !itemCat.includes('charging') &&
        !itemService.includes('charging') &&
        !itemProblem.includes('charging') &&
        !itemService.includes('port')
      ) {
        return false;
      }
    } else if (normCat === 'camera') {
      if (!itemCat.includes('camera') && !itemService.includes('camera') && !itemProblem.includes('camera')) return false;
    } else if (normCat === 'speaker') {
      const isSpeaker =
        itemCat.includes('speaker') ||
        itemCat.includes('sound') ||
        itemCat.includes('audio') ||
        itemService.includes('speaker') ||
        itemService.includes('audio') ||
        itemService.includes('earpiece');
      if (!isSpeaker) return false;
    } else if (normCat.includes('motherboard') || normCat === 'ic') {
      const isBoard =
        itemCat.includes('motherboard') ||
        itemCat.includes('ic') ||
        itemCat.includes('board') ||
        itemService.includes('ic') ||
        itemService.includes('motherboard') ||
        itemProblem.includes('ic');
      if (!isBoard) return false;
    } else if (normCat === 'water damage') {
      if (
        !itemCat.includes('water') &&
        !itemCat.includes('liquid') &&
        !itemProblem.includes('water') &&
        !itemProblem.includes('liquid')
      ) {
        return false;
      }
    } else if (normCat === 'software') {
      if (!itemCat.includes('software') && !itemService.includes('software') && !itemProblem.includes('software')) return false;
    } else {
      if (!itemCat.includes(normCat) && !itemService.includes(normCat) && !itemProblem.includes(normCat)) return false;
    }
  }

  return true;
}

const TOKEN_SYNONYMS: Record<string, string[]> = {
  screen: ['display', 'panel', 'oled', 'amoled', 'lcd', 'touch', 'glass', 'lining'],
  display: ['screen', 'panel', 'oled', 'amoled', 'lcd', 'lining', 'green screen', 'white screen'],
  glass: ['front glass', 'outer glass', 'oca', 'back glass', 'display', 'touch'],
  oca: ['front glass', 'outer glass', 'glass lamination', 'glass change'],
  lining: ['line', 'lines', 'green line', 'white line', 'pink line', 'laser'],
  line: ['lining', 'lines', 'green line', 'white line', 'pink line', 'laser'],
  flex: ['flex change', 'flex bonding', 'flex cable', 'ribbon', 'fpc'],
  battery: ['batt', 'drain', 'draining', 'cell', 'health', 'backup'],
  charging: ['charge', 'port', 'type c', 'lightning', 'pin', 'socket', 'charging ic'],
  charge: ['charging', 'port', 'pin', 'socket'],
  camera: ['cam', 'lens', 'sensor', 'focus'],
  speaker: ['sound', 'audio', 'earpiece', 'ringer', 'buzzer'],
  sound: ['speaker', 'audio', 'earpiece', 'ringer'],
  mic: ['microphone', 'voice'],
  microphone: ['mic', 'voice'],
  motherboard: ['board', 'ic', 'chip', 'logic', 'power ic', 'dead', 'short'],
  ic: ['motherboard', 'board', 'chip', 'power ic', 'charging ic', 'audio ic', 'short'],
  water: ['liquid', 'corrosion', 'wet', 'revival'],
  software: ['bootloop', 'flash', 'os', 'logo', 'unlock', 'restore'],
  apple: ['iphone', 'ipad', 'macbook'],
  iphone: ['apple'],
};

function matchesIntentKeywords(
  item: RepairPriceItem,
  intent: { searchKeywords: string[]; matchCategories: string[] }
): number {
  const categoryNorm = normalizeSearchText(item.category);
  const serviceNorm = normalizeSearchText(item.serviceName);
  const problemNorm = normalizeSearchText(item.problem);
  const descNorm = normalizeSearchText(item.description);
  const notesNorm = normalizeSearchText(item.notes);
  const serviceAll = `${categoryNorm} ${serviceNorm} ${problemNorm} ${descNorm} ${notesNorm}`;

  let score = 0;
  for (const cat of intent.matchCategories) {
    if (categoryNorm === cat || categoryNorm.includes(cat)) {
      score += 45;
      break;
    }
  }
  for (const kw of intent.searchKeywords) {
    if (serviceNorm.includes(kw)) score += 35;
    else if (problemNorm.includes(kw)) score += 30;
    else if (serviceAll.includes(kw)) score += 15;
  }
  return score;
}

export function sortCatalogServices(list: RepairPriceItem[], sortKey: string): RepairPriceItem[] {
  const copy = [...list];
  if (sortKey === 'priceLow') {
    return copy.sort((a, b) => {
      const pA = a.price > 0 ? a.price : 999999;
      const pB = b.price > 0 ? b.price : 999999;
      return pA - pB;
    });
  }
  if (sortKey === 'priceHigh') {
    return copy.sort((a, b) => (b.price || 0) - (a.price || 0));
  }
  if (sortKey === 'deviceAsc') {
    return copy.sort((a, b) => getCleanCatalogDeviceName(a).localeCompare(getCleanCatalogDeviceName(b)));
  }
  return copy;
}

/**
 * Filters, ranks, and deduplicates repair services using structured device model & symptom intent.
 */
export function searchAndFilterServices(params: {
  catalogItems: RepairPriceItem[];
  activeQuery: string;
  selectedDeviceType: DeviceTypeId;
  selectedBrand: string;
  selectedCategory: string;
  sortBy: string;
  analysis?: SearchQueryAnalysis;
}): { items: RepairPriceItem[]; analysis: SearchQueryAnalysis } {
  const { catalogItems, activeQuery, selectedDeviceType, selectedBrand, selectedCategory, sortBy } = params;
  const analysis = params.analysis || analyzeServiceSearchQuery(activeQuery, catalogItems);

  // Deduplicate catalog input by id upfront
  const dedupedCatalog: RepairPriceItem[] = [];
  const seenIds = new Set<string>();
  for (const item of catalogItems) {
    if (!item?.id || seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    dedupedCatalog.push(item);
  }

  // Apply Device Type, Brand, Category facets
  const faceted = dedupedCatalog.filter((item) =>
    matchesCatalogFacetFilters(item, {
      selectedDeviceType,
      selectedBrand,
      selectedCategory,
    })
  );

  if (!analysis.expandedQuery) {
    return {
      items: sortCatalogServices(faceted, sortBy),
      analysis,
    };
  }

  // If the user explicitly queried an unsupported/non-existent model (e.g. "iPhone 17"), never invent or leak generic results
  if (analysis.hasUnsupportedDeviceModel) {
    return {
      items: [],
      analysis,
    };
  }

  const scored: Array<{ item: RepairPriceItem; score: number }> = [];

  for (const item of faceted) {
    const cleanDevice = getCleanCatalogDeviceName(item);
    const cleanDeviceNorm = expandCompactModelTokens(normalizeSearchText(cleanDevice));
    const brandNorm = normalizeSearchText(item.brand);
    const modelNorm = expandCompactModelTokens(normalizeSearchText(item.model));
    const categoryNorm = normalizeSearchText(item.category);
    const problemNorm = normalizeSearchText(item.problem);
    const serviceNorm = expandCompactModelTokens(normalizeSearchText(item.serviceName));
    const descNorm = normalizeSearchText(item.description);
    const notesNorm = normalizeSearchText(item.notes);
    const allText = `${cleanDeviceNorm} ${brandNorm} ${modelNorm} ${categoryNorm} ${problemNorm} ${serviceNorm} ${descNorm} ${notesNorm}`;

    let score = 0;

    // 1. Strict Device Model Constraint when a specific catalog model is recognized
    if (analysis.recognizedDevice) {
      if (analysis.recognizedDevice.matchKind === 'exact_model') {
        if (cleanDeviceNorm !== analysis.recognizedDevice.modelTokenKey) {
          continue;
        }
        score += 120;
      } else {
        // Series family e.g. "MacBook Air" matching "MacBook Air M1" / "MacBook Air M2"
        const fam = analysis.recognizedDevice.modelTokenKey;
        if (!containsWholePhrase(cleanDeviceNorm, fam) && !cleanDeviceNorm.startsWith(`${fam} `)) {
          continue;
        }
        score += 100;
      }
    }

    // 2. Symptom / Problem Intent check
    if (analysis.recognizedProblem) {
      const probScore = matchesIntentKeywords(item, analysis.recognizedProblem);
      if (probScore === 0) continue;
      score += probScore + 25;
    }

    // 3. Repair Type Intent check
    if (analysis.recognizedRepairType) {
      const repairScore = matchesIntentKeywords(item, analysis.recognizedRepairType);
      if (repairScore === 0) continue;
      score += repairScore + 20;
    }

    // 4. Check any remaining meaningful tokens (e.g. brand-only query like "Samsung" or "iPhone", or extra keywords like "120Hz", "Original", etc.)
    let remainingMatched = true;
    for (const token of analysis.remainingMeaningfulTokens) {
      if (containsWholePhrase(allText, token) || allText.includes(token)) {
        if (cleanDeviceNorm.includes(token)) score += 45;
        else if (serviceNorm.includes(token)) score += 35;
        else if (categoryNorm.includes(token)) score += 25;
        else score += 15;
        continue;
      }

      const syns = TOKEN_SYNONYMS[token] || [];
      let synHit = false;
      for (const syn of syns) {
        if (allText.includes(syn)) {
          synHit = true;
          score += 15;
          break;
        }
      }
      if (!synHit) {
        remainingMatched = false;
        break;
      }
    }

    if (!remainingMatched) continue;

    // Exact query boost
    if (cleanDeviceNorm === analysis.expandedQuery) score += 80;
    if (serviceNorm.includes(analysis.expandedQuery)) score += 40;

    if (score > 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const matchedList = scored.map((s) => s.item);

  return {
    items: sortBy !== 'recommended' ? sortCatalogServices(matchedList, sortBy) : matchedList,
    analysis,
  };
}

function formatRemainingBrandPrefix(tokens: string[]): string {
  const brandWords: string[] = [];
  for (const t of tokens) {
    if (t === 'iphone') brandWords.push('iPhone');
    else if (t === 'ipad') brandWords.push('iPad');
    else if (t === 'macbook') brandWords.push('MacBook');
    else if (t === 'oneplus') brandWords.push('OnePlus');
    else if (KNOWN_PHONE_BRANDS.has(t) || KNOWN_LAPTOP_BRANDS.has(t) || KNOWN_TV_TOKENS.has(t)) {
      brandWords.push(t.charAt(0).toUpperCase() + t.slice(1));
    }
  }
  return brandWords.join(' ').trim();
}

/**
 * Generates a clean, dynamic Available Services section heading reflecting detected device/repair/problem.
 */
export function getAvailableServicesHeading(analysis: SearchQueryAnalysis): string {
  if (!analysis.expandedQuery) {
    return 'Available Services';
  }
  if (analysis.recognizedDevice) {
    return `Available Services for ${analysis.recognizedDevice.displayName}`;
  }
  const brandPrefix = formatRemainingBrandPrefix(analysis.remainingMeaningfulTokens);
  if (analysis.recognizedProblem) {
    return brandPrefix
      ? `Available Services for ${brandPrefix} ${analysis.recognizedProblem.label}`
      : `Available Services for ${analysis.recognizedProblem.label}`;
  }
  if (analysis.recognizedRepairType) {
    return brandPrefix
      ? `Available Services for ${brandPrefix} ${analysis.recognizedRepairType.label}`
      : `Available Services for ${analysis.recognizedRepairType.label}`;
  }
  if (brandPrefix) {
    return `Available Services for ${brandPrefix}`;
  }
  return `Available Services for "${analysis.rawQuery}"`;
}

/**
 * Dynamically includes the recognized device model in the card display title
 * ONLY when a specific device model is recognized and isn't already part of the stored title.
 * Never mutates stored service records.
 */
export function formatServiceCardDisplayTitle(
  item: Pick<RepairPriceItem, 'brand' | 'model' | 'variant' | 'serviceName'>,
  analysis: SearchQueryAnalysis
): string {
  const storedTitle = String(item.serviceName || '').trim();
  if (!storedTitle) return storedTitle;
  if (!analysis.recognizedDevice) return storedTitle;

  const modelName = analysis.recognizedDevice.displayName;
  const titleNorm = expandCompactModelTokens(normalizeSearchText(storedTitle));
  const modelNorm = expandCompactModelTokens(normalizeSearchText(modelName));

  if (!modelNorm) return storedTitle;

  // Avoid duplicate device names (e.g., if storedTitle already has "iPhone 13" or "Samsung S23")
  if (titleNorm.includes(modelNorm)) {
    return storedTitle;
  }

  // Also avoid duplicating short alias without brand (e.g., "Samsung Galaxy S23" vs "Samsung S23 ..." or "S23 ...")
  const modelTokens = modelNorm.split(' ').filter(Boolean);
  const shortModelOnly = modelTokens.length > 1 ? modelTokens.slice(1).join(' ') : '';
  const galaxyShort = modelNorm.startsWith('samsung galaxy ')
    ? `samsung ${modelNorm.replace(/^samsung galaxy\s+/, '')}`
    : '';

  if (
    (shortModelOnly && shortModelOnly.length >= 2 && containsWholePhrase(titleNorm, shortModelOnly)) ||
    (galaxyShort && titleNorm.includes(galaxyShort))
  ) {
    return storedTitle;
  }

  return `${modelName} ${storedTitle}`;
}

/**
 * Builds an encoded WhatsApp inquiry link for MTS Lab (+977 9869276668).
 */
export function buildServiceWhatsappUrl(queryOrSubject: string): string {
  const subject = String(queryOrSubject || '').trim() || 'my device';
  const message = `Namaste MTS LAB, I would like to enquire about repair availability and pricing for ${subject}.`;
  return `https://wa.me/${MTS_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}

/**
 * Produces contextual empty state messaging and WhatsApp inquiry URL without fabricating results.
 */
export function getEmptySearchStateInfo(params: {
  analysis: SearchQueryAnalysis;
  selectedBrand: string;
  selectedDeviceType: DeviceTypeId;
  selectedCategory: string;
  catalogItems: RepairPriceItem[];
}): EmptySearchDiagnostics {
  const { analysis, selectedBrand, selectedDeviceType, selectedCategory, catalogItems } = params;
  const enquirySubject = analysis.rawQuery || (selectedBrand !== 'All Brands' ? selectedBrand : 'my device');
  const whatsappUrl = buildServiceWhatsappUrl(enquirySubject);

  // Check if results would exist WITHOUT the active Brand or Category filter (incompatible filter conflict)
  if (analysis.expandedQuery && !analysis.hasUnsupportedDeviceModel) {
    const withoutFacetMatches = searchAndFilterServices({
      catalogItems,
      activeQuery: analysis.rawQuery,
      selectedDeviceType: 'all',
      selectedBrand: 'All Brands',
      selectedCategory: 'all',
      sortBy: 'recommended',
      analysis,
    }).items;

    if (withoutFacetMatches.length > 0 && selectedBrand !== 'All Brands') {
      return {
        reason: 'brand_conflict',
        title: `No matching ${selectedBrand} services found for "${analysis.rawQuery}"`,
        description: `Your active "${selectedBrand}" brand filter does not match "${analysis.rawQuery}". Reset the brand filter to view ${withoutFacetMatches.length} matching service${withoutFacetMatches.length === 1 ? '' : 's'}, or enquire on WhatsApp.`,
        whatsappUrl,
      };
    }

    if (withoutFacetMatches.length > 0 && (selectedDeviceType !== 'all' || selectedCategory !== 'all')) {
      return {
        reason: 'device_type_conflict',
        title: `No matching services found for "${analysis.rawQuery}" under current filters`,
        description: `Matching catalog services exist outside the active device or category filter. Reset your filters to inspect them or enquire directly on WhatsApp.`,
        whatsappUrl,
      };
    }
  }

  if (analysis.hasUnsupportedDeviceModel || (analysis.rawQuery && analysis.recognizedDevice === null)) {
    return {
      reason: 'unsupported_model',
      title: `No repair services found for "${analysis.rawQuery}"`,
      description: `We could not find "${analysis.rawQuery}" listed in our online catalog right now. Enquire directly on WhatsApp for live availability, parts check, and an instant repair quote.`,
      whatsappUrl,
    };
  }

  if (analysis.rawQuery) {
    return {
      reason: 'no_matching_service',
      title: `No repair services found for "${analysis.rawQuery}"`,
      description: `No exact catalog entry matched "${analysis.rawQuery}". Try a simpler repair keyword or message MTS Lab directly on WhatsApp for parts and diagnostic assistance.`,
      whatsappUrl,
    };
  }

  if (selectedDeviceType === 'laptop') {
    return {
      reason: 'filter_empty',
      title: 'No services found matching current filters',
      description:
        'No laptop services match your current selection online. MTS Lab Kathmandu provides chip-level MacBook & laptop repair upon inspection.',
      whatsappUrl,
    };
  }

  if (selectedDeviceType === 'tv') {
    return {
      reason: 'filter_empty',
      title: 'No services found matching current filters',
      description:
        'No smart TV services match your current selection online. MTS Lab provides laser line bonding and TV panel recovery at our Kathmandu Hub.',
      whatsappUrl,
    };
  }

  return {
    reason: 'filter_empty',
    title: 'No matching services found',
    description:
      'We could not find an exact match in our online catalog. Contact MTS Lab directly on WhatsApp for an immediate quotation on unlisted models.',
    whatsappUrl,
  };
}
