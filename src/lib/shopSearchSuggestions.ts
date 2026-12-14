import type { ShopProductRecord } from '@/types/shop';
import { getPublicShopProductEffectivePrice } from '@/types/shop';

export interface ShopSuggestionPriceInfo {
  effectivePrice: number | null;
  basePrice: number | null;
  hasDiscount: boolean;
  priceLabel: string | null;
}

export interface ShopSuggestionFilterResult {
  suggestions: ShopProductRecord[];
  totalMatches: number;
}

export interface HighlightSegment {
  text: string;
  matched: boolean;
}

export function getShopSuggestionThumbnailUrl(
  product: Pick<ShopProductRecord, 'imageUrl' | 'galleryImages'>
): string | null {
  const direct = (product.imageUrl || '').trim();
  if (direct) return direct;
  const mainGalleryUrl = product.galleryImages?.find((g) => g.isMain)?.url?.trim();
  if (mainGalleryUrl) return mainGalleryUrl;
  const firstGalleryUrl = product.galleryImages?.[0]?.url?.trim();
  return firstGalleryUrl || null;
}

export function getEffectiveShopSuggestionPrice(
  product: Pick<ShopProductRecord, 'showPublicPrice' | 'price' | 'discountPrice' | 'priceLabel'>
): ShopSuggestionPriceInfo {
  const effectivePrice = getPublicShopProductEffectivePrice(product);
  const rawBase = Number(product.price ?? 0);
  const basePrice =
    product.showPublicPrice && Number.isFinite(rawBase) && rawBase > 0 ? rawBase : null;
  const hasDiscount =
    effectivePrice !== null && basePrice !== null && effectivePrice < basePrice;

  return {
    effectivePrice,
    basePrice,
    hasDiscount,
    priceLabel: product.priceLabel ? String(product.priceLabel).trim() : null,
  };
}

export function filterAndRankShopSuggestions(
  products: ShopProductRecord[],
  rawQuery: string,
  limit: number = 8
): ShopSuggestionFilterResult {
  const trimmed = rawQuery.trim().toLowerCase();
  if (!trimmed || !Array.isArray(products) || products.length === 0) {
    return { suggestions: [], totalMatches: 0 };
  }

  const tokens = trimmed.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) {
    return { suggestions: [], totalMatches: 0 };
  }

  const scored: Array<{ product: ShopProductRecord; score: number }> = [];

  for (const product of products) {
    if (product.status && product.status !== 'PUBLISHED') continue;

    const name = (product.name || '').toLowerCase();
    const brand = (product.brand || '').toLowerCase();
    const model = (product.model || '').toLowerCase();
    const category = (product.category || '').toLowerCase();
    const sku = (product.sku || '').toLowerCase();
    const compat = (product.specifications?.deviceCompatibility || '').toLowerCase();
    const specText = (product.specifications?.items || [])
      .map((item) => `${item.name} ${item.value}`)
      .join(' ')
      .toLowerCase();
    const desc = `${product.shortDescription || ''} ${product.description || ''}`.toLowerCase();

    const fullHaystack = `${name} ${brand} ${model} ${category} ${sku} ${compat} ${specText} ${desc}`;
    if (!tokens.every((token) => fullHaystack.includes(token))) {
      continue;
    }

    let score = 0;
    if (name === trimmed) score += 140;
    else if (name.startsWith(trimmed)) score += 100;
    else if (name.includes(trimmed)) score += 70;

    if (sku && sku === trimmed) score += 130;
    if (model && model.includes(trimmed)) score += 60;
    if (brand && brand.includes(trimmed)) score += 45;
    if (category && category.includes(trimmed)) score += 35;

    for (const token of tokens) {
      if (name.includes(token)) score += 20;
      if (model.includes(token)) score += 14;
      if (brand.includes(token)) score += 12;
      if (category.includes(token)) score += 10;
      if (compat.includes(token)) score += 8;
    }

    if (product.isFeatured) score += 4;
    if (product.availabilityStatus === 'IN_STOCK') score += 3;

    scored.push({ product, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.product.name.localeCompare(b.product.name);
  });

  return {
    suggestions: scored.slice(0, limit).map((entry) => entry.product),
    totalMatches: scored.length,
  };
}

export function splitHighlightSegments(text: string, rawQuery: string): HighlightSegment[] {
  const source = String(text || '');
  const trimmed = rawQuery.trim();
  if (!source || !trimmed) {
    return [{ text: source, matched: false }];
  }

  const tokens = Array.from(
    new Set(
      trimmed
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length > 0)
    )
  ).sort((a, b) => b.length - a.length);

  if (tokens.length === 0) {
    return [{ text: source, matched: false }];
  }

  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  const regex = new RegExp(`(${escaped.join('|')})`, 'gi');
  const parts = source.split(regex);

  const lowerSet = new Set(tokens.map((t) => t.toLowerCase()));
  return parts
    .filter((part) => part.length > 0)
    .map((part) => ({
      text: part,
      matched: lowerSet.has(part.toLowerCase()),
    }));
}
