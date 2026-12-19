/**
 * REAL-CATALOG RELATED SERVICES LEAKAGE & HEADING CONSISTENCY CHECKER
 * Read-only verification across every ACTIVE service in the catalog.
 *
 * Usage:
 *   npm run check:related
 */

import { supabaseAdmin } from '../api/_server/config/supabase';
import { parseServiceItem } from '../api/_server/services/repairPriceImportExportService';
import { buildSlugMap } from '../src/lib/seo';
import {
  getRelatedServices,
  buildRelatedHeading,
  normalizeServiceMeta,
  type RelatedServiceInput,
} from '../src/lib/relatedServices';

interface Violation {
  type: string;
  currentId: string;
  currentBrand: string;
  currentModel: string;
  currentDeviceType: string;
  currentSlug: string;
  detail: string;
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

async function main() {
  const { services, source } = await loadActiveCatalog();
  const { serviceIdToSlug } = buildSlugMap(services);
  const violations: Violation[] = [];
  const scopeCounts: Record<string, number> = { model: 0, partType: 0, brand: 0, generic: 0 };
  let otherPartCount = 0;
  let missingModelCount = 0;

  for (const current of services) {
    const currentMeta = normalizeServiceMeta(current);
    const currentSlug = serviceIdToSlug.get(current.id) || '';
    if (currentMeta.partType === 'other') otherPartCount += 1;
    if (!currentMeta.modelKey) missingModelCount += 1;

    const result = getRelatedServices(current, services, {
      limit: 4,
      currentSlug,
      serviceIdToSlug,
    });
    const heading = buildRelatedHeading(result);
    scopeCounts[result.scope] = (scopeCounts[result.scope] || 0) + 1;

    // Validate heading matches scope
    if (result.scope === 'generic') {
      if (heading.title !== 'Other Popular Repairs') {
        violations.push({
          type: 'GENERIC_HEADING_MISMATCH',
          currentId: current.id,
          currentBrand: currentMeta.displayBrand,
          currentModel: current.model,
          currentDeviceType: currentMeta.deviceType,
          currentSlug,
          detail: `Expected "Other Popular Repairs" for generic scope, got "${heading.title}"`,
        });
      }
      if (result.displayBrand !== null) {
        violations.push({
          type: 'GENERIC_DISPLAY_BRAND_SET',
          currentId: current.id,
          currentBrand: currentMeta.displayBrand,
          currentModel: current.model,
          currentDeviceType: currentMeta.deviceType,
          currentSlug,
          detail: `Generic result must have displayBrand=null, got "${result.displayBrand}"`,
        });
      }
    } else if (result.scope === 'model') {
      if (!heading.title.startsWith(`More Repairs for ${result.displayBrand} `)) {
        violations.push({
          type: 'MODEL_HEADING_MISMATCH',
          currentId: current.id,
          currentBrand: currentMeta.displayBrand,
          currentModel: current.model,
          currentDeviceType: currentMeta.deviceType,
          currentSlug,
          detail: `Unexpected model heading "${heading.title}"`,
        });
      }
    } else if (!heading.title.startsWith(`Related Repairs for ${result.displayBrand}`)) {
      violations.push({
        type: 'BRAND_HEADING_MISMATCH',
        currentId: current.id,
        currentBrand: currentMeta.displayBrand,
        currentModel: current.model,
        currentDeviceType: currentMeta.deviceType,
        currentSlug,
        detail: `Unexpected brand heading "${heading.title}"`,
      });
    }

    // Validate archive URL
    const parsedUrl = new URL(heading.viewAllHref, 'https://www.mobiletechnologystation.com.np');
    if (parsedUrl.pathname !== '/services') {
      violations.push({
        type: 'INVALID_ARCHIVE_PATH',
        currentId: current.id,
        currentBrand: currentMeta.displayBrand,
        currentModel: current.model,
        currentDeviceType: currentMeta.deviceType,
        currentSlug,
        detail: `Unexpected viewAllHref path "${heading.viewAllHref}"`,
      });
    }
    if (result.scope !== 'generic' && parsedUrl.searchParams.get('brand') !== result.displayBrand) {
      violations.push({
        type: 'ARCHIVE_BRAND_MISMATCH',
        currentId: current.id,
        currentBrand: currentMeta.displayBrand,
        currentModel: current.model,
        currentDeviceType: currentMeta.deviceType,
        currentSlug,
        detail: `Archive brand param "${parsedUrl.searchParams.get('brand')}" !== "${result.displayBrand}"`,
      });
    }

    // Validate each returned item
    const seenReturned = new Set<string>();
    for (const rel of result.items) {
      const relMeta = normalizeServiceMeta(rel);
      const relSlug = serviceIdToSlug.get(rel.id) || '';

      if (rel.id === current.id || (currentSlug && relSlug === currentSlug)) {
        violations.push({
          type: 'SELF_RECOMMENDATION',
          currentId: current.id,
          currentBrand: currentMeta.displayBrand,
          currentModel: current.model,
          currentDeviceType: currentMeta.deviceType,
          currentSlug,
          detail: `Returned current service itself: ${rel.id} (${relSlug})`,
        });
      }

      if (seenReturned.has(rel.id)) {
        violations.push({
          type: 'DUPLICATE_ITEM',
          currentId: current.id,
          currentBrand: currentMeta.displayBrand,
          currentModel: current.model,
          currentDeviceType: currentMeta.deviceType,
          currentSlug,
          detail: `Duplicate returned id: ${rel.id}`,
        });
      }
      seenReturned.add(rel.id);

      if (rel.status !== 'ACTIVE') {
        violations.push({
          type: 'INACTIVE_ITEM',
          currentId: current.id,
          currentBrand: currentMeta.displayBrand,
          currentModel: current.model,
          currentDeviceType: currentMeta.deviceType,
          currentSlug,
          detail: `Returned non-ACTIVE item ${rel.id} (status=${rel.status})`,
        });
      }

      if (relMeta.deviceType !== currentMeta.deviceType) {
        violations.push({
          type: 'DEVICE_TYPE_LEAKAGE',
          currentId: current.id,
          currentBrand: currentMeta.displayBrand,
          currentModel: current.model,
          currentDeviceType: currentMeta.deviceType,
          currentSlug,
          detail: `Returned ${rel.id} (${relMeta.displayBrand} ${rel.model}) with deviceType="${relMeta.deviceType}" !== "${currentMeta.deviceType}"`,
        });
      }

      if (result.scope !== 'generic' && relMeta.brandKey !== currentMeta.brandKey) {
        violations.push({
          type: 'CROSS_BRAND_LEAKAGE',
          currentId: current.id,
          currentBrand: currentMeta.displayBrand,
          currentModel: current.model,
          currentDeviceType: currentMeta.deviceType,
          currentSlug,
          detail: `Under scope="${result.scope}" heading="${heading.title}", returned ${rel.id} (${rel.brand} -> ${relMeta.displayBrand} ${rel.model})`,
        });
      }

      if (result.scope === 'model' && relMeta.modelKey !== currentMeta.modelKey) {
        violations.push({
          type: 'MODEL_SCOPE_MISMATCH',
          currentId: current.id,
          currentBrand: currentMeta.displayBrand,
          currentModel: current.model,
          currentDeviceType: currentMeta.deviceType,
          currentSlug,
          detail: `Under model heading="${heading.title}", returned ${rel.id} (${rel.brand} ${rel.model}, modelKey="${relMeta.modelKey}")`,
        });
      }
    }
  }

  console.log('========================================================================');
  console.log('MTS LAB — RELATED SERVICES LEAKAGE CHECKER');
  console.log(`Source: ${source}`);
  console.log(`Checked active services: ${services.length}`);
  console.log(`Scopes: model=${scopeCounts.model}, partType=${scopeCounts.partType}, brand=${scopeCounts.brand}, generic=${scopeCounts.generic}`);
  console.log(`Metadata stats: partType="other"=${otherPartCount}, missingModel=${missingModelCount}`);
  console.log('========================================================================');

  if (violations.length > 0) {
    console.error(`\nFOUND ${violations.length} VIOLATION(S):`);
    for (const v of violations.slice(0, 50)) {
      console.error(`  [${v.type}] ${v.currentBrand} ${v.currentModel} (${v.currentSlug || v.currentId}) -> ${v.detail}`);
    }
    if (violations.length > 50) {
      console.error(`  ... and ${violations.length - 50} more violation(s).`);
    }
    process.exit(1);
  }

  console.log('\nPASS: Zero cross-brand leakage, zero device-type leakage, and 100% heading consistency.');
}

main().catch((err) => {
  console.error('[RELATED LEAKAGE CHECK ERROR]', err instanceof Error ? err.message : err);
  process.exit(1);
});
