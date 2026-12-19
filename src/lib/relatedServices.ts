/**
 * MTS LAB — SHARED RELATED SERVICES RECOMMENDATION ENGINE
 * Pure, deterministic, zero-I/O module shared by:
 *   - src/pages/ServiceDetail.tsx (React SPA)
 *   - api/_server/routes/seo.ts (SSR HTML + JSON-LD ItemList)
 *   - scripts/check_related_leakage.ts & scripts/audit_service_taxonomy.ts
 */

import { normalizeDeviceBrand } from './deviceBrands';
import { buildSlugMap, type ServiceLike } from './seo';

export const RELATED_LIMIT_MAX = 12;
const DEFAULT_RELATED_LIMIT = 4;
const MAX_INPUT_LENGTH = 500;

export type PartType =
  | 'display'
  | 'battery'
  | 'back-panel'
  | 'glass'
  | 'charging-port'
  | 'camera'
  | 'speaker'
  | 'ic-repair'
  | 'software'
  | 'other';

export type RelatedScope = 'model' | 'partType' | 'brand' | 'generic';

export type RelatedServiceInput = ServiceLike & {
  rating?: number | null;
};

export interface ServiceMeta {
  brandKey: string;
  displayBrand: string;
  modelKey: string | null;
  displayModel: string | null;
  partType: PartType;
  deviceType: string;
}

export interface RelatedServicesOptions {
  limit?: number;
  currentSlug?: string | null;
  serviceIdToSlug?: Map<string, string>;
}

export interface RelatedServicesResult<T extends RelatedServiceInput = RelatedServiceInput> {
  items: T[];
  scope: RelatedScope;
  brandKey: string;
  displayBrand: string | null;
  displayModel: string | null;
  deviceType: string;
}

export interface RelatedHeadingResult {
  title: string;
  viewAllHref: string;
  viewAllLabel: string;
}

export const PART_TYPE_LABELS: Readonly<Record<PartType, string>> = {
  display: 'Display',
  battery: 'Battery',
  'back-panel': 'Back Panel',
  glass: 'Glass',
  'charging-port': 'Charging Port',
  camera: 'Camera',
  speaker: 'Speaker',
  'ic-repair': 'IC Repair',
  software: 'Software',
  other: 'Repair',
};

const PART_TYPE_PRIORITY: Readonly<Record<PartType, number>> = {
  display: 1,
  battery: 2,
  'charging-port': 3,
  'back-panel': 4,
  glass: 5,
  camera: 6,
  speaker: 7,
  'ic-repair': 8,
  software: 9,
  other: 10,
};

/**
 * Limited brand-family exception for Tier 3 fallback only.
 * Mixed-family results automatically downgrade scope to 'generic' so no
 * brand-specific heading is ever shown over mixed brands.
 */
export const BRAND_FAMILIES: Readonly<Record<string, readonly string[]>> = {
  xiaomi: ['xiaomi', 'redmi', 'poco'],
  redmi: ['xiaomi', 'redmi', 'poco'],
  poco: ['xiaomi', 'redmi', 'poco'],
};

/**
 * Ordered, data-driven part-type classification table.
 * First matching rule wins using whole-word token matching (no dynamic RegExp).
 * Order notes:
 *   - 'back-panel' precedes 'glass' so "back glass" never maps to front "glass".
 *   - 'glass' precedes 'display' so "front glass / OCA" services mentioning
 *     "display" stay classified as 'glass'.
 */
export const PART_TYPE_RULES: ReadonlyArray<{
  partType: Exclude<PartType, 'other'>;
  keywords: readonly string[];
}> = [
  {
    partType: 'back-panel',
    keywords: ['back glass', 'back panel', 'back cover', 'rear glass', 'housing', 'body'],
  },
  {
    partType: 'glass',
    keywords: ['front glass', 'outer glass', 'oca', 'glass change', 'glass lamination'],
  },
  {
    partType: 'display',
    keywords: ['display', 'screen', 'lcd', 'oled', 'amoled', 'touch'],
  },
  {
    partType: 'battery',
    keywords: ['battery'],
  },
  {
    partType: 'charging-port',
    keywords: ['charging', 'usb', 'type-c', 'port', 'dock'],
  },
  {
    partType: 'camera',
    keywords: ['camera'],
  },
  {
    partType: 'speaker',
    keywords: ['speaker', 'earpiece', 'ringer', 'buzzer'],
  },
  {
    partType: 'ic-repair',
    keywords: ['power ic', 'ic', 'motherboard', 'chip', 'micro-soldering', 'microsoldering', 'reballing'],
  },
  {
    partType: 'software',
    keywords: ['software', 'firmware', 'update'],
  },
];

const MODEL_LEADING_FILLER_WORDS = new Set([
  'galaxy',
  'iphone',
  'apple',
  'samsung',
  'phone',
]);

function safeText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value !== 'string') return '';
  const trimmed = value.length > MAX_INPUT_LENGTH ? value.slice(0, MAX_INPUT_LENGTH) : value;
  return trimmed.trim();
}

function normalizeForTokens(value: unknown): string {
  const raw = safeText(value);
  if (!raw) return '';
  return raw
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeBrandFields(rawBrand: unknown): { brandKey: string; displayBrand: string } {
  const cleaned = safeText(rawBrand).replace(/\s+/g, ' ');
  if (!cleaned) {
    return { brandKey: '', displayBrand: '' };
  }
  const normalized = normalizeDeviceBrand(cleaned);
  const displayBrand = normalized || cleaned;
  const brandKey = normalizeForTokens(displayBrand).replace(/\s+/g, '-');
  return { brandKey, displayBrand };
}

function normalizeModelFields(
  rawModel: unknown,
  rawBrand: unknown,
  displayBrand: string
): { modelKey: string | null; displayModel: string | null } {
  const cleanedModel = safeText(rawModel).replace(/\s+/g, ' ');
  if (!cleanedModel) {
    return { modelKey: null, displayModel: null };
  }

  const brandTokenSet = new Set<string>(MODEL_LEADING_FILLER_WORDS);
  for (const token of normalizeForTokens(rawBrand).split(' ')) {
    if (token) brandTokenSet.add(token);
  }
  for (const token of normalizeForTokens(displayBrand).split(' ')) {
    if (token) brandTokenSet.add(token);
  }

  const modelTokens = normalizeForTokens(cleanedModel).split(' ').filter(Boolean);
  if (modelTokens.length === 0) {
    return { modelKey: null, displayModel: null };
  }

  let startIdx = 0;
  while (startIdx < modelTokens.length && brandTokenSet.has(modelTokens[startIdx])) {
    startIdx += 1;
  }

  const strippedTokens = modelTokens.slice(startIdx);
  if (strippedTokens.length === 0) {
    return { modelKey: null, displayModel: null };
  }

  const modelKey = strippedTokens.join(' ');

  // Build clean display model without repeating the canonical brand prefix
  const rawDisplayTokens = cleanedModel.split(' ').filter(Boolean);
  const brandWords = new Set<string>();
  for (const token of normalizeForTokens(displayBrand).split(' ')) {
    if (token) brandWords.add(token);
  }
  for (const token of normalizeForTokens(rawBrand).split(' ')) {
    if (token) brandWords.add(token);
  }

  let displayStart = 0;
  while (displayStart < rawDisplayTokens.length) {
    const normalizedToken = normalizeForTokens(rawDisplayTokens[displayStart]);
    if (normalizedToken && brandWords.has(normalizedToken)) {
      displayStart += 1;
    } else {
      break;
    }
  }
  const displayModel =
    rawDisplayTokens.slice(displayStart).join(' ').trim() || cleanedModel;

  return { modelKey, displayModel };
}

function matchPartTypeInField(fieldValue: unknown): PartType | null {
  const normalized = normalizeForTokens(fieldValue);
  if (!normalized) return null;

  const padded = ` ${normalized} `;
  // Prevent "Touch ID" biometric services from classifying as display/touch
  const paddedWithoutTouchId = padded.replaceAll(' touch id ', ' ');

  for (const rule of PART_TYPE_RULES) {
    const haystack = rule.partType === 'display' ? paddedWithoutTouchId : padded;
    for (const kw of rule.keywords) {
      const kwNorm = normalizeForTokens(kw);
      if (kwNorm && haystack.includes(` ${kwNorm} `)) {
        return rule.partType;
      }
    }
  }

  return null;
}

/**
 * Infers partType purely from category -> serviceName -> problem using
 * ordered whole-word token matching.
 * Checking fields in priority order prevents e.g. a Battery repair whose
 * problem description mentions "screen" from misclassifying as 'display'.
 */
export function inferPartType(
  service: Pick<RelatedServiceInput, 'category' | 'serviceName' | 'problem'>
): PartType {
  return (
    matchPartTypeInField(service?.category) ??
    matchPartTypeInField(service?.serviceName) ??
    matchPartTypeInField(service?.problem) ??
    'other'
  );
}

export function normalizeDeviceType(rawDeviceType: unknown): string {
  const cleaned = safeText(rawDeviceType).toLowerCase().replace(/\s+/g, ' ');
  return cleaned || 'smartphone';
}

export function normalizeServiceMeta(service: Partial<RelatedServiceInput> | null | undefined): ServiceMeta {
  const { brandKey, displayBrand } = normalizeBrandFields(service?.brand);
  const { modelKey, displayModel } = normalizeModelFields(service?.model, service?.brand, displayBrand);
  const deviceType = normalizeDeviceType(service?.deviceType);
  const partType = inferPartType({
    category: service?.category,
    serviceName: service?.serviceName ?? '',
    problem: service?.problem,
  });

  return {
    brandKey,
    displayBrand,
    modelKey,
    displayModel,
    partType,
    deviceType,
  };
}

function isServiceActive(service: Partial<RelatedServiceInput> | null | undefined): boolean {
  if (!service || typeof service !== 'object') return false;
  if (typeof service.id !== 'string' || !service.id.trim()) return false;
  return safeText(service.status).toUpperCase() === 'ACTIVE';
}

function clampRelatedLimit(limit?: number): number {
  if (typeof limit !== 'number' || !Number.isFinite(limit)) {
    return DEFAULT_RELATED_LIMIT;
  }
  return Math.max(0, Math.min(RELATED_LIMIT_MAX, Math.floor(limit)));
}

function compareStable(
  a: { service: RelatedServiceInput; meta: ServiceMeta },
  b: { service: RelatedServiceInput; meta: ServiceMeta }
): number {
  const prioDiff = PART_TYPE_PRIORITY[a.meta.partType] - PART_TYPE_PRIORITY[b.meta.partType];
  if (prioDiff !== 0) return prioDiff;

  const nameA = safeText(a.service.serviceName).toLowerCase();
  const nameB = safeText(b.service.serviceName).toLowerCase();
  const nameCmp = nameA.localeCompare(nameB);
  if (nameCmp !== 0) return nameCmp;

  return safeText(a.service.id).localeCompare(safeText(b.service.id));
}

/**
 * Pure mirror of the homepage RecommendedServicesSection popularity scoring
 * (from src/lib/serviceCardStyle.tsx selectFeaturedServices), with deterministic
 * tie-breaking so it can run safely in both browser and Node/SSR runtimes.
 */
function scorePopularService(service: RelatedServiceInput): number {
  let score = 0;
  const text = `${safeText(service.serviceName)} ${safeText(service.category)} ${safeText(service.model)}`.toLowerCase();
  if (typeof service.price === 'number' && service.price > 0) score += 20;
  if (text.includes('original') || text.includes('genuine')) score += 15;
  if (text.includes('copy') || text.includes('compatible')) score -= 12;
  if (typeof service.rating === 'number' && service.rating > 0) score += service.rating * 4;
  if (text.includes('display')) score += 8;
  if (text.includes('battery')) score += 6;
  if (text.includes('camera') || text.includes('back glass')) score += 5;
  if (
    text.includes('iphone 15') ||
    text.includes('iphone 14') ||
    text.includes('s23') ||
    text.includes('s24')
  ) {
    score += 6;
  }
  return score;
}

function selectGenericPopular<T extends RelatedServiceInput>(
  candidates: Array<{ service: T; meta: ServiceMeta }>,
  limit: number
): T[] {
  if (candidates.length === 0 || limit <= 0) return [];

  const ranked = [...candidates].sort((a, b) => {
    const scoreDiff = scorePopularService(b.service) - scorePopularService(a.service);
    if (scoreDiff !== 0) return scoreDiff;
    return compareStable(a, b);
  });

  const selected: T[] = [];
  const usedIds = new Set<string>();
  const usedParts = new Set<string>();
  const usedDevices = new Set<string>();

  // Pass 1: distinct part types + distinct devices
  for (const entry of ranked) {
    if (selected.length >= limit) break;
    const partKey = entry.meta.partType === 'other'
      ? normalizeForTokens(entry.service.category) || 'other'
      : entry.meta.partType;
    const devKey = `${entry.meta.brandKey}|${entry.meta.modelKey || ''}`;
    if (!usedParts.has(partKey) && !usedDevices.has(devKey)) {
      selected.push(entry.service);
      usedIds.add(entry.service.id);
      usedParts.add(partKey);
      usedDevices.add(devKey);
    }
  }

  // Pass 2: distinct part types
  if (selected.length < limit) {
    for (const entry of ranked) {
      if (selected.length >= limit) break;
      if (usedIds.has(entry.service.id)) continue;
      const partKey = entry.meta.partType === 'other'
        ? normalizeForTokens(entry.service.category) || 'other'
        : entry.meta.partType;
      if (!usedParts.has(partKey)) {
        selected.push(entry.service);
        usedIds.add(entry.service.id);
        usedParts.add(partKey);
      }
    }
  }

  // Pass 3: fill remaining slots
  if (selected.length < limit) {
    for (const entry of ranked) {
      if (selected.length >= limit) break;
      if (usedIds.has(entry.service.id)) continue;
      selected.push(entry.service);
      usedIds.add(entry.service.id);
    }
  }

  return selected;
}

function getArchiveDeviceTypeParam(deviceType: string): string | null {
  const norm = normalizeDeviceType(deviceType);
  if (norm === 'smartphone') return null;
  if (norm === 'smart tv' || norm === 'tv') return 'tv';
  if (norm === 'ipad' || norm === 'tablet') return 'tablet';
  if (norm === 'laptop') return 'laptop';
  return norm;
}

function resolveScopeFromItems(
  currentMeta: ServiceMeta,
  itemsMeta: ServiceMeta[],
  isGenericFallback: boolean
): { scope: RelatedScope; displayBrand: string | null; displayModel: string | null } {
  if (isGenericFallback || itemsMeta.length === 0 || !currentMeta.brandKey) {
    return { scope: 'generic', displayBrand: null, displayModel: null };
  }

  const allSameBrand = itemsMeta.every((m) => m.brandKey === currentMeta.brandKey);
  if (!allSameBrand) {
    // Mixed family (e.g. Xiaomi + Redmi/POCO) must never carry a brand-specific heading
    return { scope: 'generic', displayBrand: null, displayModel: null };
  }

  if (
    currentMeta.modelKey &&
    itemsMeta.every((m) => m.modelKey !== null && m.modelKey === currentMeta.modelKey)
  ) {
    return {
      scope: 'model',
      displayBrand: currentMeta.displayBrand,
      displayModel: currentMeta.displayModel,
    };
  }

  if (itemsMeta.every((m) => m.partType === currentMeta.partType)) {
    return {
      scope: 'partType',
      displayBrand: currentMeta.displayBrand,
      displayModel: null,
    };
  }

  return {
    scope: 'brand',
    displayBrand: currentMeta.displayBrand,
    displayModel: null,
  };
}

/**
 * Deterministic, cross-brand-safe related services selector.
 */
export function getRelatedServices<T extends RelatedServiceInput>(
  current: T | null | undefined,
  all: readonly T[] | null | undefined,
  options: RelatedServicesOptions = {}
): RelatedServicesResult<T> {
  const limit = clampRelatedLimit(options.limit);
  const currentMeta = normalizeServiceMeta(current);

  if (!current || !Array.isArray(all) || all.length === 0 || limit <= 0) {
    return {
      items: [],
      scope: 'generic',
      brandKey: currentMeta.brandKey,
      displayBrand: null,
      displayModel: null,
      deviceType: currentMeta.deviceType,
    };
  }

  // Deduplicate active catalog by ID before slug resolution and candidate filtering
  const uniqueActive: T[] = [];
  const seenIds = new Set<string>();
  for (const item of all) {
    if (!isServiceActive(item)) continue;
    if (seenIds.has(item.id)) continue;
    seenIds.add(item.id);
    uniqueActive.push(item);
  }

  // Resolve slugs for exclusion by resolved slug (reuse caller map when provided)
  const idToSlug = options.serviceIdToSlug ?? buildSlugMap(
    isServiceActive(current) && !seenIds.has(current.id)
      ? [current, ...uniqueActive]
      : uniqueActive
  ).serviceIdToSlug;

  const currentId = safeText(current.id);
  const currentSlug = safeText(options.currentSlug || idToSlug.get(currentId)).toLowerCase();

  const candidates: Array<{ service: T; meta: ServiceMeta }> = [];
  for (const item of uniqueActive) {
    if (item.id === currentId) continue;
    if (currentSlug) {
      const itemSlug = safeText(idToSlug.get(item.id)).toLowerCase();
      if (itemSlug && itemSlug === currentSlug) continue;
    }

    const meta = normalizeServiceMeta(item);
    // Strict deviceType boundary: never cross smartphone / tablet / ipad / laptop / tv
    if (meta.deviceType !== currentMeta.deviceType) continue;
    candidates.push({ service: item, meta });
  }

  const sameBrandPool = currentMeta.brandKey
    ? candidates.filter((c) => c.meta.brandKey === currentMeta.brandKey)
    : [];

  const familyKeys = currentMeta.brandKey ? BRAND_FAMILIES[currentMeta.brandKey] : undefined;
  const familyOtherPool = familyKeys
    ? candidates.filter(
        (c) => c.meta.brandKey !== currentMeta.brandKey && familyKeys.includes(c.meta.brandKey)
      )
    : [];

  // Generic fallback ONLY when the same-brand candidate pool is completely empty
  if (sameBrandPool.length === 0) {
    if (familyOtherPool.length > 0) {
      const familySorted = [...familyOtherPool].sort(compareStable);
      const familyPicked = familySorted.slice(0, limit);
      return {
        items: familyPicked.map((p) => p.service),
        scope: 'generic',
        brandKey: currentMeta.brandKey,
        displayBrand: null,
        displayModel: null,
        deviceType: currentMeta.deviceType,
      };
    }

    const genericItems = selectGenericPopular(candidates, limit);
    return {
      items: genericItems,
      scope: 'generic',
      brandKey: currentMeta.brandKey,
      displayBrand: null,
      displayModel: null,
      deviceType: currentMeta.deviceType,
    };
  }

  // Strict same-brand ranked selection across tiers
  const selected: Array<{ service: T; meta: ServiceMeta }> = [];
  const pickedIds = new Set<string>();

  const pushEntry = (entry: { service: T; meta: ServiceMeta }) => {
    if (selected.length >= limit) return;
    if (pickedIds.has(entry.service.id)) return;
    pickedIds.add(entry.service.id);
    selected.push(entry);
  };

  // Tier 1: Same brand + same model (only when current service has a non-null modelKey)
  if (currentMeta.modelKey) {
    const tier1 = sameBrandPool
      .filter((c) => c.meta.modelKey !== null && c.meta.modelKey === currentMeta.modelKey)
      .sort(compareStable);

    // Pass 1a: one best candidate for each DIFFERENT partType than current
    const usedPartTypes = new Set<PartType>([currentMeta.partType]);
    for (const entry of tier1) {
      if (selected.length >= limit) break;
      if (!usedPartTypes.has(entry.meta.partType)) {
        usedPartTypes.add(entry.meta.partType);
        pushEntry(entry);
      }
    }

    // Pass 1b: remaining same-model candidates (including same partType variants)
    for (const entry of tier1) {
      if (selected.length >= limit) break;
      pushEntry(entry);
    }
  }

  // Tier 2: Same brand + same part type (other models)
  if (selected.length < limit) {
    const tier2 = sameBrandPool
      .filter((c) => !pickedIds.has(c.service.id) && c.meta.partType === currentMeta.partType)
      .sort(compareStable);
    for (const entry of tier2) {
      if (selected.length >= limit) break;
      pushEntry(entry);
    }
  }

  // Tier 3a: Remaining same-brand services regardless of model or part type
  if (selected.length < limit) {
    const tier3SameBrand = sameBrandPool
      .filter((c) => !pickedIds.has(c.service.id))
      .sort(compareStable);
    for (const entry of tier3SameBrand) {
      if (selected.length >= limit) break;
      pushEntry(entry);
    }
  }

  // Tier 3b: Limited Xiaomi/Redmi/POCO brand-family widening (never for other brands)
  if (selected.length < limit && familyOtherPool.length > 0) {
    const tier3Family = [...familyOtherPool].sort(compareStable);
    for (const entry of tier3Family) {
      if (selected.length >= limit) break;
      pushEntry(entry);
    }
  }

  const { scope, displayBrand, displayModel } = resolveScopeFromItems(
    currentMeta,
    selected.map((s) => s.meta),
    false
  );

  return {
    items: selected.map((s) => s.service),
    scope,
    brandKey: currentMeta.brandKey,
    displayBrand,
    displayModel,
    deviceType: currentMeta.deviceType,
  };
}

/**
 * Generates section heading, archive filter URL, and link label strictly from
 * the returned recommendation result.
 */
export function buildRelatedHeading<T extends RelatedServiceInput>(
  result: RelatedServicesResult<T>
): RelatedHeadingResult {
  const archiveDeviceType = getArchiveDeviceTypeParam(result.deviceType);
  const params = new URLSearchParams();

  if (result.scope === 'model' && result.displayBrand && result.displayModel) {
    params.set('brand', result.displayBrand);
    params.set('model', result.displayModel);
    if (archiveDeviceType) params.set('deviceType', archiveDeviceType);
    return {
      title: `More Repairs for ${result.displayBrand} ${result.displayModel}`,
      viewAllHref: `/services?${params.toString()}`,
      viewAllLabel: `View All ${result.displayBrand} ${result.displayModel} Repairs`,
    };
  }

  if (
    (result.scope === 'partType' || result.scope === 'brand') &&
    result.displayBrand
  ) {
    params.set('brand', result.displayBrand);
    if (archiveDeviceType) params.set('deviceType', archiveDeviceType);
    return {
      title: `Related Repairs for ${result.displayBrand}`,
      viewAllHref: `/services?${params.toString()}`,
      viewAllLabel: `View All ${result.displayBrand} Repairs`,
    };
  }

  if (archiveDeviceType) params.set('deviceType', archiveDeviceType);
  const query = params.toString();
  return {
    title: 'Other Popular Repairs',
    viewAllHref: query ? `/services?${query}` : '/services',
    viewAllLabel: 'View All Services',
  };
}

/**
 * Builds descriptive anchor text for SSR/SEO links without hardcoded brands.
 */
export function buildRelatedAnchorText(service: RelatedServiceInput): string {
  const meta = normalizeServiceMeta(service);
  const brand = meta.displayBrand;
  const model = meta.displayModel || safeText(service.model);
  const serviceName = safeText(service.serviceName) || PART_TYPE_LABELS[meta.partType];

  const deviceParts = [brand, model].filter(Boolean).join(' ').trim();
  if (!deviceParts) return serviceName;

  const normDevice = normalizeForTokens(deviceParts);
  const normService = normalizeForTokens(serviceName);
  if (normService && normService.startsWith(normDevice)) {
    return serviceName;
  }
  return `${deviceParts} ${serviceName}`.trim();
}
