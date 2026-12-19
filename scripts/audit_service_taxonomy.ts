/**
 * READ-ONLY SERVICE TAXONOMY & DATA QUALITY AUDIT
 * Inspects the active RepairPrice catalog without mutating any records.
 *
 * Usage:
 *   npx tsx scripts/audit_service_taxonomy.ts
 *   npx tsx scripts/audit_service_taxonomy.ts --csv
 *
 * URL PROTECTION NOTICE:
 * Never mutate stored brand, model, variant, or serviceName without approved
 * redirects in LEGACY_SLUGS, vercel.json, and tests/legacySlugs.test.ts because
 * those fields derive public /services/:slug URLs.
 */

import { supabaseAdmin } from '../api/_server/config/supabase';
import { parseServiceItem } from '../api/_server/services/repairPriceImportExportService';
import { DEVICE_BRANDS, BRAND_ALIAS_MAP, isStandardDeviceBrand } from '../src/lib/deviceBrands';
import {
  normalizeServiceMeta,
  inferPartType,
  PART_TYPE_RULES,
  type RelatedServiceInput,
  type PartType,
} from '../src/lib/relatedServices';

const KNOWN_BRAND_TARGETS = Array.from(
  new Set([
    ...DEVICE_BRANDS.map((b) => b.value.toLowerCase()),
    ...Object.keys(BRAND_ALIAS_MAP),
  ])
);

function levenshtein(a: string, b: string): number {
  const s = a.toLowerCase();
  const t = b.toLowerCase();
  if (s === t) return 0;
  if (s.length === 0) return t.length;
  if (t.length === 0) return s.length;

  const prev = new Array<number>(t.length + 1);
  const curr = new Array<number>(t.length + 1);
  for (let j = 0; j <= t.length; j++) prev[j] = j;

  for (let i = 1; i <= s.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= t.length; j++) prev[j] = curr[j];
  }
  return prev[t.length];
}

function findClosestMatch(raw: string, candidates: string[], maxDist = 2): { target: string; dist: number } | null {
  const lower = raw.trim().toLowerCase();
  if (!lower || lower.length < 3) return null;

  let best: { target: string; dist: number } | null = null;
  for (const candidate of candidates) {
    if (candidate === lower) return null;
    const dist = levenshtein(lower, candidate);
    if (dist > 0 && dist <= maxDist && (!best || dist < best.dist)) {
      best = { target: candidate, dist };
    }
  }
  return best;
}

function csvCell(val: unknown): string {
  const str = String(val ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

async function loadActiveCatalog(): Promise<{ services: RelatedServiceInput[]; source: string }> {
  try {
    const { data, error } = await supabaseAdmin
      .from('RepairPrice')
      .select('*')
      .eq('status', 'ACTIVE')
      .order('brand', { ascending: true })
      .order('model', { ascending: true });

    if (!error && Array.isArray(data)) {
      return {
        services: data.map((row) => parseServiceItem(row, true)),
        source: 'supabaseAdmin (RepairPrice ACTIVE)',
      };
    }
  } catch {
    // Fallback to local public API
  }

  const res = await fetch('http://127.0.0.1:3000/api/public/repair-prices');
  if (!res.ok) {
    throw new Error(`Unable to load active catalog (HTTP ${res.status})`);
  }
  const json = await res.json();
  const active = Array.isArray(json) ? json.filter((s) => s.status === 'ACTIVE') : [];
  return {
    services: active,
    source: 'http://127.0.0.1:3000/api/public/repair-prices',
  };
}

async function runAudit() {
  const asCsv = process.argv.includes('--csv');
  const { services, source } = await loadActiveCatalog();

  const brandCounts = new Map<string, { raw: string; normalized: string; count: number }>();
  const missingOrUnusualModels: Array<{ id: string; brand: string; model: string; serviceName: string; reason: string }> = [];
  const otherPartTypeServices: Array<{ id: string; brand: string; model: string; category: string; serviceName: string }> = [];
  const brandTypos: Array<{ raw: string; suggestion: string; distance: number; count: number }> = [];
  const partTypeInconsistencies: Array<{
    id: string;
    brand: string;
    model: string;
    category: string;
    serviceName: string;
    categoryPart: PartType;
    namePart: PartType;
  }> = [];

  const partTypeCounts = new Map<PartType, number>();
  const knownPartKeywords = Array.from(
    new Set(PART_TYPE_RULES.flatMap((r) => r.keywords.map((k) => k.toLowerCase())))
  );
  const keywordTypos = new Map<string, { token: string; suggestion: string; distance: number; count: number }>();

  for (const svc of services) {
    const meta = normalizeServiceMeta(svc);
    const rawBrand = String(svc.brand ?? '').trim();
    const bKey = `${rawBrand}→${meta.displayBrand}`;
    const existingBrand = brandCounts.get(bKey);
    if (existingBrand) {
      existingBrand.count += 1;
    } else {
      brandCounts.set(bKey, { raw: rawBrand, normalized: meta.displayBrand, count: 1 });
    }

    partTypeCounts.set(meta.partType, (partTypeCounts.get(meta.partType) || 0) + 1);

    if (meta.partType === 'other') {
      otherPartTypeServices.push({
        id: svc.id,
        brand: meta.displayBrand,
        model: String(svc.model ?? '').trim(),
        category: String(svc.category ?? '').trim(),
        serviceName: String(svc.serviceName ?? '').trim(),
      });
    }

    // Missing or unusual model checks
    const rawModel = String(svc.model ?? '').trim();
    if (!meta.modelKey) {
      missingOrUnusualModels.push({
        id: svc.id,
        brand: meta.displayBrand,
        model: rawModel,
        serviceName: String(svc.serviceName ?? '').trim(),
        reason: rawModel ? 'model_normalized_to_null' : 'missing_model',
      });
    } else if (rawModel.length === 1 || rawModel.length > 60 || /^(all|general|other|n\/a|na|tbd|unknown|standard)$/i.test(rawModel)) {
      missingOrUnusualModels.push({
        id: svc.id,
        brand: meta.displayBrand,
        model: rawModel,
        serviceName: String(svc.serviceName ?? '').trim(),
        reason: 'unusual_model_value',
      });
    }

    // Category vs serviceName part-type disagreement
    if (svc.category && svc.serviceName) {
      const catPart = inferPartType({ category: svc.category, serviceName: '', problem: '' });
      const namePart = inferPartType({ category: '', serviceName: svc.serviceName, problem: '' });
      if (catPart !== 'other' && namePart !== 'other' && catPart !== namePart) {
        partTypeInconsistencies.push({
          id: svc.id,
          brand: meta.displayBrand,
          model: rawModel,
          category: String(svc.category),
          serviceName: String(svc.serviceName),
          categoryPart: catPart,
          namePart,
        });
      }
    }

    // Likely keyword typos in category/serviceName tokens
    const textTokens = `${svc.category ?? ''} ${svc.serviceName ?? ''}`
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, ' ')
      .split(/\s+/)
      .filter((tok) => tok.length >= 4 && !/^\d+$/.test(tok));
    for (const tok of textTokens) {
      if (knownPartKeywords.includes(tok)) continue;
      const match = findClosestMatch(tok, knownPartKeywords, 1);
      if (match) {
        const k = `${tok}→${match.target}`;
        const prev = keywordTypos.get(k);
        if (prev) prev.count += 1;
        else keywordTypos.set(k, { token: tok, suggestion: match.target, distance: match.dist, count: 1 });
      }
    }
  }

  // Brand typo scan
  const uniqueRawBrands = new Map<string, number>();
  for (const entry of brandCounts.values()) {
    uniqueRawBrands.set(entry.raw, (uniqueRawBrands.get(entry.raw) || 0) + entry.count);
  }
  for (const [raw, count] of uniqueRawBrands.entries()) {
    if (!isStandardDeviceBrand(raw)) {
      const match = findClosestMatch(raw, KNOWN_BRAND_TARGETS, 2);
      if (match) {
        brandTypos.push({ raw, suggestion: match.target, distance: match.dist, count });
      }
    }
  }

  if (asCsv) {
    console.log('section,field1,field2,field3,field4');
    for (const b of brandCounts.values()) {
      console.log(['brand_map', b.raw, b.normalized, b.count, ''].map(csvCell).join(','));
    }
    for (const m of missingOrUnusualModels) {
      console.log(['model_issue', m.id, m.brand, m.model, m.reason].map(csvCell).join(','));
    }
    for (const o of otherPartTypeServices) {
      console.log(['part_other', o.id, o.brand, o.category, o.serviceName].map(csvCell).join(','));
    }
    for (const t of brandTypos) {
      console.log(['brand_typo', t.raw, t.suggestion, t.distance, t.count].map(csvCell).join(','));
    }
    for (const inc of partTypeInconsistencies) {
      console.log(['part_conflict', inc.id, `${inc.categoryPart}!=${inc.namePart}`, inc.category, inc.serviceName].map(csvCell).join(','));
    }
    return;
  }

  console.log('========================================================================');
  console.log('MTS LAB — READ-ONLY SERVICE TAXONOMY AUDIT');
  console.log(`Source: ${source} | Active services: ${services.length}`);
  console.log('========================================================================');

  console.log('\n1. RAW BRAND -> NORMALIZED BRAND');
  console.table(
    Array.from(brandCounts.values()).sort((a, b) => a.normalized.localeCompare(b.normalized) || b.count - a.count)
  );

  console.log('\n2. PART TYPE COUNTS');
  console.table(
    Array.from(partTypeCounts.entries())
      .map(([partType, count]) => ({ partType, count }))
      .sort((a, b) => b.count - a.count)
  );

  console.log(`\n3. MISSING OR UNUSUAL MODELS (${missingOrUnusualModels.length})`);
  if (missingOrUnusualModels.length > 0) console.table(missingOrUnusualModels);

  console.log(`\n4. SERVICES CLASSIFIED AS "other" (${otherPartTypeServices.length})`);
  if (otherPartTypeServices.length > 0) console.table(otherPartTypeServices);

  console.log(`\n5. LIKELY BRAND TYPOS (${brandTypos.length})`);
  if (brandTypos.length > 0) console.table(brandTypos);

  console.log(`\n6. CATEGORY vs SERVICE NAME PART-TYPE CONFLICTS (${partTypeInconsistencies.length})`);
  if (partTypeInconsistencies.length > 0) console.table(partTypeInconsistencies);

  console.log(`\n7. LIKELY PART-TYPE KEYWORD TYPOS (${keywordTypos.size})`);
  if (keywordTypos.size > 0) console.table(Array.from(keywordTypos.values()));
}

runAudit().catch((err) => {
  console.error('[TAXONOMY AUDIT ERROR]', err instanceof Error ? err.message : err);
  process.exit(1);
});
