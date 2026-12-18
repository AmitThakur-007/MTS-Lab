import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import * as lucide from 'lucide-react';
import {
  DASHBOARD_ROUTE_TABLE,
  SHOP_MANAGEMENT_ROLES,
  SHOP_SUB_ROUTES,
} from '../src/lib/dashboardRoutes.ts';
import { buildShopWhatsAppEnquiryPayload } from '../src/types/shop.ts';

const ROOT = process.cwd();

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function listTsxFiles(relDir: string): string[] {
  const full = path.join(ROOT, relDir);
  return fs
    .readdirSync(full)
    .filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'))
    .map((f) => path.join(relDir, f));
}

const AI_ICON_REGEX = /\b(?:Sparkles?|Wand2?|Brain(?:Circuit|Cog)?|Bot|Stars|Copilot|Magic)\b/;

test('Phase 2: AEO & Structured Data sidebar & command palette use supported Braces icon with preserved route & permissions', () => {
  assert.ok('Braces' in lucide && (lucide as any).Braces, 'lucide-react exports Braces');
  assert.ok('FileCode' in lucide && (lucide as any).FileCode, 'lucide-react exports FileCode');
  assert.ok('Code2' in lucide && (lucide as any).Code2, 'lucide-react exports Code2');

  const dashboardLayout = readSrc('src/components/DashboardLayout.tsx');
  assert.match(dashboardLayout, /\bae[oO]\s*:\s*Braces\b/, 'Shop sidebar aeo uses Braces icon');
  assert.doesNotMatch(dashboardLayout, /\bSparkles\b/, 'DashboardLayout removes Sparkles');

  const commandPalette = readSrc('src/components/common/CommandPalette.tsx');
  assert.match(
    commandPalette,
    /id:\s*'nav-shop-aeo'[\s\S]*?title:\s*'Shop AEO & Structured Data'[\s\S]*?icon:\s*Braces/,
    'CommandPalette maps Shop AEO & Structured Data to Braces'
  );
  assert.doesNotMatch(commandPalette, /\bSparkles\b/, 'CommandPalette removes Sparkles');

  const aeoSubRoute = SHOP_SUB_ROUTES.find((r) => r.id === 'aeo');
  assert.ok(aeoSubRoute, 'aeo sub-route remains registered');
  assert.equal(aeoSubRoute.label, 'AEO & Structured Data');
  assert.equal(aeoSubRoute.path, '/dashboard/shop/aeo');
  assert.deepEqual(aeoSubRoute.allowedRoles, SHOP_MANAGEMENT_ROLES);

  const aeoRouteMeta = DASHBOARD_ROUTE_TABLE.find((r) => r.id === 'shop-aeo');
  assert.ok(aeoRouteMeta, 'shop-aeo route metadata preserved');
  assert.deepEqual(aeoRouteMeta.allowedRoles, SHOP_MANAGEMENT_ROLES);
});

test('Phase 2: Product JSON-LD & Schema Validator & Shop AEO pages use clean technical icons', () => {
  const aeoPage = readSrc('src/pages/dashboard/shop/ShopAeoStructuredDataPage.tsx');
  assert.match(
    aeoPage,
    /<Braces className="w-4 h-4 text-\[var\(--brand\)\]" \/>\s*Product JSON-LD & Schema Validator/,
    'Product JSON-LD & Schema Validator uses Braces icon on the left of its heading'
  );
  assert.match(aeoPage, /Validate Schema/, 'Validation trigger preserved');
  assert.match(aeoPage, /Structural Integrity Checks/, 'Structural checks section preserved');
  assert.match(aeoPage, /Advisory Content Readiness/, 'Advisory readiness preserved');
  assert.match(aeoPage, /Organization Schema/, 'Organization schema card preserved');
  assert.match(aeoPage, /WebSite SearchAction Schema/, 'WebSite schema card preserved');
  assert.doesNotMatch(aeoPage, AI_ICON_REGEX, 'ShopAeoStructuredDataPage has zero AI icons');

  const seoPage = readSrc('src/pages/dashboard/shop/ShopSeoManagementPage.tsx');
  assert.match(
    seoPage,
    /<Braces className="w-3\.5 h-3\.5 text-\[var\(--brand\)\]" \/>\s*AEO & Schema/,
    'SEO Management page AEO & Schema button uses Braces icon'
  );
});

test('Phase 2: Zero AI/sparkle icons remain across all Shop dashboard pages, components, and public Shop views', () => {
  const filesToAudit = [
    ...listTsxFiles('src/pages/dashboard/shop'),
    ...listTsxFiles('src/components/shop'),
    'src/pages/Shop.tsx',
    'src/pages/ShopProductDetailPage.tsx',
  ];

  assert.ok(filesToAudit.length >= 20, 'Auditing all Shop dashboard and storefront modules');

  for (const filePath of filesToAudit) {
    const content = readSrc(filePath);
    assert.doesNotMatch(
      content,
      AI_ICON_REGEX,
      `Expected zero AI/sparkle icons in ${filePath}`
    );
  }
});

test('Phase 2: Shop WhatsApp enquiry link targets official MTS Lab number cleanly', () => {
  const payload = buildShopWhatsAppEnquiryPayload({
    productName: 'Samsung Galaxy S24 Ultra Original Service Pack Display',
    productSlug: 'samsung-s24-ultra-service-pack-display',
    sku: 'MTS-S24U-DISP',
  });
  assert.ok(payload.whatsappUrl.startsWith('https://wa.me/9779869276668?text='));
  const decoded = decodeURIComponent(payload.whatsappUrl.split('?text=')[1]);
  assert.match(decoded, /Samsung Galaxy S24 Ultra Original Service Pack Display/);
  assert.match(decoded, /MTS-S24U-DISP/);
  assert.match(decoded, /https:\/\/www\.mobiletechnologystation\.com\.np\/shop\/samsung-s24-ultra-service-pack-display/);
});
