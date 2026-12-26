import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { supabaseAdmin } from '../config/supabase';
import { parseServiceItem, onRepairPricesChanged } from './repairPrices';
import {
  SITE_URL,
  BUSINESS_NAME,
  BUSINESS_PHONE,
  BUSINESS_PHONE_INTL,
  BUSINESS_LANDLINE,
  BUSINESS_EMAIL,
  BUSINESS_ADDRESS,
  ServiceLike,
  buildSlugMap,
  resolveServiceSlug,
  formatNprPrice,
  getServiceSeoTitle,
  getServiceSeoDescription,
  getServiceDirectAnswer,
  getServiceFaqs,
  getLocalBusinessJsonLd,
  getOrganizationJsonLd,
  getWebSiteJsonLd,
  getServicePageJsonLd,
  getShopProductJsonLd,
  getShopStorefrontJsonLd,
  buildDefaultShopProductSeo,
  resolveAbsoluteSeoImageUrl,
  getServiceFaqSubtitle,
  sanitizeServiceDescription,
  STATIC_PAGES_SEO,
  escapeHtml,
  safeJsonLdString,
  type RelatedJsonLdItem,
} from '../../../src/lib/seo';
import {
  getRelatedServices,
  buildRelatedHeading,
  buildRelatedAnchorText,
  type RelatedServicesResult,
} from '../../../src/lib/relatedServices';
import {
  buildDynamicRobotsTxt,
  getPublicShopProductDetail,
  getShopSettings,
  listShopCategories,
  listShopProducts,
  onShopSeoChanged,
  resolveShopRedirect,
} from '../services/shopStorage';

const router = Router();

// Memory-bounded caching for active services
let cachedActiveServices: ServiceLike[] | null = null;
let lastCacheFetchTime = 0;
const CACHE_TTL_MS = 60 * 1000; // 60 seconds

export function invalidateSeoServicesCache() {
  cachedActiveServices = null;
  lastCacheFetchTime = 0;
}

// Memory-bounded caching for dynamic sitemap
interface CachedSitemapSnapshot {
  generatedAt: string;
  totalUrls: number;
  staticCount: number;
  serviceCount: number;
  categoryCount: number;
  productCount: number;
  paginated: boolean;
  pageCount: number;
  mainXml: string;
  indexXml: string;
  shopPageXmls: string[];
  shopUrls: Array<{ loc: string; lastmod: string | null; type: 'STOREFRONT' | 'CATEGORY' | 'PRODUCT' }>;
}

let cachedSitemapSnapshot: CachedSitemapSnapshot | null = null;
let lastSitemapCacheAt = 0;

export function invalidateShopSitemapCache() {
  cachedSitemapSnapshot = null;
  lastSitemapCacheAt = 0;
}

onShopSeoChanged(() => {
  invalidateShopSitemapCache();
});

// Invalidate on repair prices change
onRepairPricesChanged(() => {
  invalidateSeoServicesCache();
  invalidateShopSitemapCache();
});

async function getAuthoritativeActiveServices(): Promise<ServiceLike[]> {
  const now = Date.now();
  if (cachedActiveServices && now - lastCacheFetchTime < CACHE_TTL_MS) {
    return cachedActiveServices;
  }

  const { data, error } = await supabaseAdmin
    .from('RepairPrice')
    .select('*')
    .eq('status', 'ACTIVE')
    .order('brand', { ascending: true })
    .order('model', { ascending: true });

  if (error) {
    console.error('[SEO ROUTER SUPABASE QUERY ERROR]', error);
    // If cache exists even if stale, return it on transient db error
    if (cachedActiveServices) {
      return cachedActiveServices;
    }
    throw new Error('Database service retrieval failed');
  }

  const parsed = (data || []).map((item) => parseServiceItem(item, true));
  cachedActiveServices = parsed;
  lastCacheFetchTime = now;
  return parsed;
}

const FALLBACK_HTML_TEMPLATE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link rel="icon" type="image/x-icon" href="/favicon.ico" />
    <link rel="icon" type="image/jpeg" href="/mts-logo.jpg" />
    <title>MTS Lab – Smartphone Hardware &amp; Chip-Level Repair Lab Kathmandu</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>`;

function getHtmlTemplate(): string {
  if (process.env.NODE_ENV === 'production') {
    try {
      const prodPath = path.join(process.cwd(), 'dist', 'index.html');
      if (fs.existsSync(prodPath)) {
        return fs.readFileSync(prodPath, 'utf8');
      }
    } catch (_) {}
  }
  try {
    const devPath = path.join(process.cwd(), 'index.html');
    if (fs.existsSync(devPath)) {
      return fs.readFileSync(devPath, 'utf8');
    }
  } catch (_) {}
  return FALLBACK_HTML_TEMPLATE;
}

async function sendSeoHtml(req: Request, res: Response, statusCode: number, html: string) {
  let output = html;
  if (process.env.NODE_ENV !== 'production') {
    const vite = req.app?.get?.('vite');
    if (vite && typeof vite.transformIndexHtml === 'function') {
      try {
        output = await vite.transformIndexHtml(req.originalUrl || req.url, output);
      } catch (e) {
        console.warn('[SEO VITE TRANSFORM WARN]', e);
      }
    }
  }
  if (statusCode === 404 && !res.getHeader('Cache-Control')) {
    res.setHeader('Cache-Control', 'no-store');
  }
  return res.status(statusCode).send(output);
}

interface PageMetaOptions {
  title: string;
  description: string;
  canonicalUrl: string;
  noindex?: boolean;
  nofollow?: boolean;
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  ogType?: string;
  twitterCard?: 'summary' | 'summary_large_image';
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
  bodyHtml: string;
}

function replaceRootContainer(html: string, bodyHtml: string): string {
  const marker = '<div id="root">';
  const startIdx = html.indexOf(marker);
  if (startIdx === -1) return html;

  let depth = 0;
  let cursor = startIdx;
  while (cursor < html.length) {
    const nextOpen = html.indexOf('<div', cursor);
    const nextClose = html.indexOf('</div>', cursor);
    if (nextClose === -1) break;

    if (nextOpen !== -1 && nextOpen < nextClose) {
      // Ensure it is an opening <div tag boundary (<div or <div...)
      const charAfter = html[nextOpen + 4] || '';
      if (charAfter === '>' || charAfter === ' ' || charAfter === '\n' || charAfter === '\t' || charAfter === '/') {
        depth += 1;
      }
      cursor = nextOpen + 4;
    } else {
      depth -= 1;
      cursor = nextClose + 6;
      if (depth === 0) {
        return `${html.slice(0, startIdx)}${marker}${bodyHtml}</div>${html.slice(cursor)}`;
      }
    }
  }

  return html.replace(/<div id="root">[\s\S]*?<\/div>/, `${marker}${bodyHtml}</div>`);
}

/**
 * Renders the SSR Related Repairs section strictly from the shared recommendation
 * result and resolved slug map, escaping every interpolated value with escapeHtml.
 */
export function renderRelatedServicesSsrHtml(
  service: ServiceLike,
  services: ServiceLike[],
  serviceIdToSlug: Map<string, string>,
  currentSlug: string,
  limit = 4
): {
  html: string;
  jsonLdItems: RelatedJsonLdItem[];
  result: RelatedServicesResult<ServiceLike>;
} {
  const rawResult = getRelatedServices(service, services, {
    limit,
    currentSlug,
    serviceIdToSlug,
  });

  const validEntries = rawResult.items
    .map((item) => ({
      item,
      slug: (serviceIdToSlug.get(item.id) || '').trim().toLowerCase(),
    }))
    .filter((entry) => Boolean(entry.slug) && !entry.slug.includes('?') && !entry.slug.includes('#'));

  if (validEntries.length === 0) {
    return {
      html: '',
      jsonLdItems: [],
      result: { ...rawResult, items: [] },
    };
  }

  const finalResult: RelatedServicesResult<ServiceLike> =
    validEntries.length === rawResult.items.length
      ? rawResult
      : { ...rawResult, items: validEntries.map((e) => e.item) };

  const heading = buildRelatedHeading(finalResult);
  const jsonLdItems: RelatedJsonLdItem[] = validEntries.map(({ item, slug }) => ({
    name: buildRelatedAnchorText(item),
    slug,
  }));

  const listItemsHtml = validEntries
    .map(({ item, slug }) => {
      const anchorText = buildRelatedAnchorText(item);
      const hasPriceInfo =
        item.price > 0 ||
        item.priceType === 'ON_INSPECTION' ||
        item.priceType === 'CONTACT_FOR_PRICE';
      const priceText = hasPriceInfo ? formatNprPrice(item.price, item.priceType) : '';
      const estTime = item.estimatedTime ? String(item.estimatedTime).trim() : '';
      const metaParts = [priceText, estTime].filter(Boolean);

      return `<li style="margin:0 0 10px 0;">
            <a href="/services/${escapeHtml(slug)}" style="color:#0f172a; font-weight:700; text-decoration:underline;">${escapeHtml(anchorText)}</a>${metaParts.length > 0 ? `<span style="color:#475569; font-size:13px;"> &mdash; ${escapeHtml(metaParts.join(' · '))}</span>` : ''}
          </li>`;
    })
    .join('\n          ');

  const html = `
        <section aria-labelledby="related-repairs-heading" style="background:#fff; border:1px solid #e2e8f0; border-radius:16px; padding:24px; margin-bottom:24px;">
          <div style="display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:8px 16px; margin-bottom:14px;">
            <h2 id="related-repairs-heading" style="font-size:20px; font-weight:800; color:#0f172a; margin:0;">${escapeHtml(heading.title)}</h2>
            <a href="${escapeHtml(heading.viewAllHref)}" style="font-size:13px; font-weight:700; color:#334155; text-decoration:underline;">${escapeHtml(heading.viewAllLabel)} &rarr;</a>
          </div>
          <ul style="list-style:disc; padding-left:20px; margin:0; color:#334155; font-size:14px; line-height:1.5;">
          ${listItemsHtml}
          </ul>
        </section>`;

  return { html, jsonLdItems, result: finalResult };
}

function injectSeoIntoTemplate(template: string, options: PageMetaOptions): string {
  const {
    title,
    description,
    canonicalUrl,
    noindex = false,
    nofollow = false,
    ogTitle,
    ogDescription,
    ogImage,
    ogType = 'website',
    twitterCard = 'summary_large_image',
    jsonLd,
    bodyHtml,
  } = options;

  let html = template;

  // Replace <title>
  const escapedTitle = escapeHtml(title);
  if (html.includes('<title>')) {
    html = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapedTitle}</title>`);
  } else {
    html = html.replace('</head>', `  <title>${escapedTitle}</title>\n</head>`);
  }

  const robotsValue = noindex
    ? 'noindex, nofollow'
    : nofollow
    ? 'index, nofollow'
    : 'index, follow, max-snippet:-1, max-image-preview:large';

  const resolvedOgTitle = escapeHtml(ogTitle || title);
  const resolvedOgDesc = escapeHtml(ogDescription || description);
  const resolvedOgImage = escapeHtml(resolveAbsoluteSeoImageUrl(ogImage || '/mts-logo.jpg'));

  const metaTags = [
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta name="robots" content="${robotsValue}" />`,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:title" content="${resolvedOgTitle}" />`,
    `<meta property="og:description" content="${resolvedOgDesc}" />`,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`,
    `<meta property="og:type" content="${escapeHtml(ogType)}" />`,
    `<meta property="og:image" content="${resolvedOgImage}" />`,
    `<meta property="og:site_name" content="${escapeHtml(BUSINESS_NAME)}" />`,
    `<meta name="twitter:card" content="${escapeHtml(twitterCard)}" />`,
    `<meta name="twitter:title" content="${resolvedOgTitle}" />`,
    `<meta name="twitter:description" content="${resolvedOgDesc}" />`,
    `<meta name="twitter:image" content="${resolvedOgImage}" />`,
  ];

  if (jsonLd) {
    metaTags.push(`<script type="application/ld+json">${safeJsonLdString(jsonLd)}</script>`);
  }

  const metaString = metaTags.join('\n    ');

  // Strip ALL existing meta/link SEO tags in template to prevent any duplicate tags
  html = html.replace(/<meta name="description"[^>]*>/gi, '');
  html = html.replace(/<meta name="robots"[^>]*>/gi, '');
  html = html.replace(/<link rel="canonical"[^>]*>/gi, '');
  html = html.replace(/<meta property="og:[^>]*>/gi, '');
  html = html.replace(/<meta name="twitter:[^>]*>/gi, '');

  html = html.replace('</head>', `    ${metaString}\n  </head>`);

  // Inject content inside <div id="root">
  html = replaceRootContainer(html, bodyHtml);

  return html;
}

const STATIC_PAGE_FILES: Record<string, string> = {
  '/': 'src/pages/Home.tsx',
  '/services': 'src/pages/Services.tsx',
  '/about': 'src/pages/About.tsx',
  '/contact': 'src/pages/Contact.tsx',
  '/track': 'src/pages/Tracking.tsx',
  '/shop': 'src/pages/Shop.tsx',
  '/terms': 'src/pages/Terms.tsx',
  '/privacy': 'src/pages/Privacy.tsx',
};

function getStaticPageLastmod(routePath: string): string | null {
  const relFile = STATIC_PAGE_FILES[routePath];
  if (relFile) {
    try {
      const fullPath = path.join(process.cwd(), relFile);
      if (fs.existsSync(fullPath)) {
        const stat = fs.statSync(fullPath);
        if (stat.mtime && !isNaN(stat.mtime.getTime())) {
          return stat.mtime.toISOString().split('T')[0];
        }
      }
    } catch (_) {}
  }
  // Stable release date fallback, never fabricated dynamically on each request
  return '2026-10-18';
}

function getValidW3cDate(val?: string | null): string | null {
  if (!val) return null;
  try {
    const d = new Date(val);
    if (!isNaN(d.getTime())) {
      return d.toISOString().split('T')[0];
    }
  } catch (_) {}
  return null;
}

// ==========================================
// 1. ROBOTS.TXT: GET /robots.txt
// ==========================================
router.get('/robots.txt', async (_req: Request, res: Response) => {
  try {
    const { content } = await buildDynamicRobotsTxt();
    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300, s-maxage=300, must-revalidate');
    return res.status(200).send(content);
  } catch (err) {
    console.warn('[SEO ROUTER DYNAMIC ROBOTS WARN]', err);
    try {
      const publicRobots = path.join(process.cwd(), 'public', 'robots.txt');
      if (fs.existsSync(publicRobots)) {
        const content = fs.readFileSync(publicRobots, 'utf8');
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.setHeader('Cache-Control', 'public, max-age=300');
        return res.status(200).send(content);
      }
    } catch (_) {}
  }

  const fallbackRobots = `# MTS Lab Kathmandu Robots Configuration\nUser-agent: *\nAllow: /\nAllow: /api/public/\nDisallow: /dashboard\nDisallow: /dashboard/\nDisallow: /login\nDisallow: /forgot-password\nDisallow: /reset-password\nDisallow: /pending-approval\nDisallow: /rejected-access\nDisallow: /api/\n\nUser-agent: OAI-SearchBot\nAllow: /\nAllow: /api/public/\nDisallow: /dashboard\nDisallow: /dashboard/\nDisallow: /login\nDisallow: /api/\n\nSitemap: ${SITE_URL}/sitemap.xml\n`;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=300');
  return res.status(200).send(fallbackRobots);
});

const SITEMAP_SHOP_PAGE_SIZE = 5000;

export async function generateDynamicSitemapSnapshot(forceRefresh = false): Promise<CachedSitemapSnapshot> {
  const now = Date.now();
  if (!forceRefresh && cachedSitemapSnapshot && now - lastSitemapCacheAt < CACHE_TTL_MS) {
    return cachedSitemapSnapshot;
  }

  let services: ServiceLike[] = [];
  try {
    services = await getAuthoritativeActiveServices();
  } catch (dbErr) {
    console.warn('[SITEMAP NOTICE] Database services unavailable, emitting static canonical URLs:', dbErr);
  }

  const { slugToService } = buildSlugMap(services);
  const settings = await getShopSettings();
  const shopIndexable = settings.seo.allowIndexing && settings.robots.allowPublicShop;

  const staticUrls = [
    { path: '/', loc: `${SITE_URL}/`, priority: '1.0', changefreq: 'weekly' },
    { path: '/services', loc: `${SITE_URL}/services`, priority: '0.9', changefreq: 'daily' },
    { path: '/about', loc: `${SITE_URL}/about`, priority: '0.8', changefreq: 'monthly' },
    { path: '/contact', loc: `${SITE_URL}/contact`, priority: '0.8', changefreq: 'monthly' },
    { path: '/track', loc: `${SITE_URL}/track`, priority: '0.7', changefreq: 'monthly' },
    ...(shopIndexable ? [{ path: '/shop', loc: `${SITE_URL}/shop`, priority: '0.85', changefreq: 'daily' }] : []),
    { path: '/terms', loc: `${SITE_URL}/terms`, priority: '0.4', changefreq: 'yearly' },
    { path: '/privacy', loc: `${SITE_URL}/privacy`, priority: '0.4', changefreq: 'yearly' },
  ];

  const entries: string[] = [];
  let serviceCount = 0;
  let categoryCount = 0;
  let productCount = 0;
  const shopUrls: CachedSitemapSnapshot['shopUrls'] = [];

  for (const item of staticUrls) {
    const lastmod = getStaticPageLastmod(item.path);
    entries.push(
      `  <url>\n    <loc>${escapeHtml(item.loc)}</loc>\n${lastmod ? `    <lastmod>${lastmod}</lastmod>\n` : ''}    <changefreq>${item.changefreq}</changefreq>\n    <priority>${item.priority}</priority>\n  </url>`
    );
    if (item.path === '/shop') {
      shopUrls.push({ loc: item.loc, lastmod, type: 'STOREFRONT' });
    }
  }

  slugToService.forEach((svc, slug) => {
    if (!svc || !svc.serviceName || !svc.brand || !svc.model) return;
    if (svc.status && svc.status !== 'ACTIVE') return;
    const cleanSlug = slug.trim().toLowerCase();
    if (!cleanSlug || cleanSlug === 'service' || cleanSlug.includes('?') || cleanSlug.includes('#')) return;

    const serviceLastmod = getValidW3cDate(svc.updatedAt) || getValidW3cDate(svc.createdAt);
    entries.push(
      `  <url>\n    <loc>${escapeHtml(`${SITE_URL}/services/${cleanSlug}`)}</loc>\n${serviceLastmod ? `    <lastmod>${serviceLastmod}</lastmod>\n` : ''}    <changefreq>weekly</changefreq>\n    <priority>0.8</priority>\n  </url>`
    );
    serviceCount += 1;
  });

  const shopOnlyEntries: string[] = [];
  if (shopIndexable) {
    try {
      const [activeCategories, publishedShopProducts] = await Promise.all([
        listShopCategories({ activeOnly: true }),
        listShopProducts({ publicOnly: true }),
      ]);

      for (const cat of activeCategories) {
        if (!cat?.slug || cat.status !== 'ACTIVE' || cat.isArchived) continue;
        const catLoc = `${SITE_URL}/shop?category=${encodeURIComponent(cat.slug)}`;
        const catLastmod = getValidW3cDate(cat.updatedAt) || getValidW3cDate(cat.createdAt);
        const xmlRow = `  <url>\n    <loc>${escapeHtml(catLoc)}</loc>\n${catLastmod ? `    <lastmod>${catLastmod}</lastmod>\n` : ''}    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>`;
        entries.push(xmlRow);
        shopOnlyEntries.push(xmlRow);
        shopUrls.push({ loc: catLoc, lastmod: catLastmod, type: 'CATEGORY' });
        categoryCount += 1;
      }

      for (const prod of publishedShopProducts) {
        if (!prod?.slug || prod.status !== 'PUBLISHED' || prod.noIndex) continue;
        const cleanProdSlug = prod.slug.trim().toLowerCase();
        const prodLoc = `${SITE_URL}/shop/${cleanProdSlug}`;
        const prodLastmod = getValidW3cDate(prod.updatedAt) || getValidW3cDate(prod.createdAt);
        const xmlRow = `  <url>\n    <loc>${escapeHtml(prodLoc)}</loc>\n${prodLastmod ? `    <lastmod>${prodLastmod}</lastmod>\n` : ''}    <changefreq>weekly</changefreq>\n    <priority>0.75</priority>\n  </url>`;
        entries.push(xmlRow);
        shopOnlyEntries.push(xmlRow);
        shopUrls.push({ loc: prodLoc, lastmod: prodLastmod, type: 'PRODUCT' });
        productCount += 1;
      }
    } catch (shopErr) {
      console.warn('[SITEMAP SHOP PRODUCTS WARN]', shopErr);
    }
  }

  const mainXml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.join('\n')}\n</urlset>`;

  const shopPageXmls: string[] = [];
  for (let i = 0; i < shopOnlyEntries.length; i += SITEMAP_SHOP_PAGE_SIZE) {
    const slice = shopOnlyEntries.slice(i, i + SITEMAP_SHOP_PAGE_SIZE);
    shopPageXmls.push(
      `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${slice.join('\n')}\n</urlset>`
    );
  }
  const paginated = shopPageXmls.length > 1;
  const indexEntries = paginated
    ? [
        `  <sitemap>\n    <loc>${SITE_URL}/sitemap.xml</loc>\n  </sitemap>`,
        ...shopPageXmls.map(
          (_xml, idx) => `  <sitemap>\n    <loc>${SITE_URL}/sitemap-shop-${idx + 1}.xml</loc>\n  </sitemap>`
        ),
      ]
    : [`  <sitemap>\n    <loc>${SITE_URL}/sitemap.xml</loc>\n  </sitemap>`];

  const indexXml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${indexEntries.join('\n')}\n</sitemapindex>`;

  cachedSitemapSnapshot = {
    generatedAt: new Date(now).toISOString(),
    totalUrls: entries.length,
    staticCount: staticUrls.length,
    serviceCount,
    categoryCount,
    productCount,
    paginated,
    pageCount: Math.max(1, shopPageXmls.length),
    mainXml,
    indexXml,
    shopPageXmls,
    shopUrls: shopUrls.slice(0, 500),
  };
  lastSitemapCacheAt = now;
  return cachedSitemapSnapshot;
}

// ==========================================
// 2. SITEMAP: GET /sitemap.xml & /sitemap
// ==========================================
router.get(['/sitemap.xml', '/sitemap'], async (_req: Request, res: Response) => {
  try {
    const snapshot = await generateDynamicSitemapSnapshot();
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, must-revalidate');
    return res.status(200).send(snapshot.mainXml);
  } catch (err: any) {
    console.error('[SITEMAP GENERATION ERROR]', err);
    return res.status(500).type('text/plain').send('Failed to generate sitemap.xml');
  }
});

router.get('/sitemap-shop-:page.xml', async (req: Request, res: Response) => {
  try {
    const pageNum = Math.max(1, Math.floor(Number(req.params.page) || 1));
    const snapshot = await generateDynamicSitemapSnapshot();
    const xml = snapshot.shopPageXmls[pageNum - 1];
    if (!xml) {
      return res.status(404).type('text/plain').send('Sitemap shard not found');
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, must-revalidate');
    return res.status(200).send(xml);
  } catch {
    return res.status(500).type('text/plain').send('Failed to generate shop sitemap shard');
  }
});

// ==========================================
// 3. SITEMAP INDEX: GET /sitemap-index.xml
// ==========================================
router.get('/sitemap-index.xml', async (_req: Request, res: Response) => {
  try {
    const snapshot = await generateDynamicSitemapSnapshot();
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, must-revalidate');
    return res.status(200).send(snapshot.indexXml);
  } catch {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n  <sitemap>\n    <loc>${SITE_URL}/sitemap.xml</loc>\n  </sitemap>\n</sitemapindex>`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    return res.status(200).send(xml);
  }
});

// ==========================================
// 4. NONCANONICAL REDIRECT: GET /price-finder
// ==========================================
router.get('/price-finder', (req: Request, res: Response) => {
  return res.redirect(301, '/services');
});

// ==========================================
// 2. SERVICES CATALOG: GET /services
// ==========================================
router.get('/services', async (req: Request, res: Response) => {
  try {
    const services = await getAuthoritativeActiveServices();
    const { slugToService } = buildSlugMap(services);

    const seoConfig = STATIC_PAGES_SEO['/services'];
    const template = getHtmlTemplate();

    // Generate crawler-readable body HTML
    let serviceItemsHtml = '';
    slugToService.forEach((service, slug) => {
      const priceStr = formatNprPrice(service.price, service.priceType);
      const device = `${service.brand} ${service.model}${service.variant ? ` ${service.variant}` : ''}`;
      serviceItemsHtml += `
        <article style="border:1px solid #e2e8f0; border-radius:12px; padding:16px; margin-bottom:12px;">
          <h2 style="font-size:18px; margin:0 0 6px 0;">
            <a href="/services/${escapeHtml(slug)}" style="color:#0f172a; text-decoration:underline;">
              ${escapeHtml(service.serviceName)} - ${escapeHtml(device)}
            </a>
          </h2>
          <p style="margin:4px 0; color:#475569; font-size:14px;">Brand: <strong>${escapeHtml(service.brand)}</strong> | Category: <strong>${escapeHtml(service.category || 'Repair')}</strong></p>
          <p style="margin:4px 0; color:#059669; font-weight:bold; font-size:16px;">Cost: ${escapeHtml(priceStr)}</p>
          ${service.estimatedTime ? `<p style="margin:4px 0; color:#64748b; font-size:13px;">Estimated Turnaround: ${escapeHtml(service.estimatedTime)}</p>` : ''}
          ${service.problem ? `<p style="margin:4px 0; color:#334155; font-size:13px;">${escapeHtml(service.problem)}</p>` : ''}
          <p style="margin:6px 0 0 0;"><a href="/services/${escapeHtml(slug)}" style="color:#2563eb; font-weight:600;">View full service details &rarr;</a></p>
        </article>
      `;
    });

    const bodyHtml = `
      <main style="max-width:960px; margin:0 auto; padding:24px 16px; font-family:system-ui,-apple-system,sans-serif;">
        <nav aria-label="Breadcrumb" style="font-size:14px; color:#64748b; margin-bottom:16px;">
          <a href="/" style="color:#64748b; text-decoration:none;">Home</a> &gt; 
          <span style="color:#0f172a; font-weight:600;">Repair Services</span>
        </nav>
        <header style="margin-bottom:24px;">
          <h1 style="font-size:28px; font-weight:800; color:#0f172a;">${escapeHtml(seoConfig.title)}</h1>
          <p style="font-size:16px; color:#475569; margin-top:8px;">${escapeHtml(seoConfig.description)}</p>
          <div style="margin-top:12px; font-size:14px; color:#334155;">
            <strong>Location:</strong> ${escapeHtml(BUSINESS_ADDRESS.streetAddress)}, ${escapeHtml(BUSINESS_ADDRESS.addressLocality)} | 
            <strong>Hotline:</strong> <a href="tel:${BUSINESS_PHONE}" style="color:#059669; font-weight:bold;">${BUSINESS_PHONE}</a> | 
            <strong>Landline:</strong> ${BUSINESS_LANDLINE}
          </div>
        </header>
        <section>
          ${serviceItemsHtml}
        </section>
      </main>
    `;

    const html = injectSeoIntoTemplate(template, {
      title: seoConfig.title,
      description: seoConfig.description,
      canonicalUrl: seoConfig.canonical,
      jsonLd: getLocalBusinessJsonLd(),
      bodyHtml,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'index, follow, max-snippet:-1, max-image-preview:large');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600, must-revalidate');
    return await sendSeoHtml(req, res, 200, html);
  } catch (err: any) {
    console.error('[SEO /services ERROR]', err);
    return res.status(503).send('Authoritative repair service directory is temporarily unavailable.');
  }
});

// ==========================================
// 3. SERVICE DETAIL: GET /services/:slug
// ==========================================
router.get('/services/:slug', async (req: Request, res: Response) => {
  const reqSlug = (req.params.slug || '').trim().toLowerCase();
  try {
    const services = await getAuthoritativeActiveServices();
    const { slugToService, serviceIdToSlug } = buildSlugMap(services);

    const resolution = resolveServiceSlug(reqSlug, slugToService);

    // 1. If this is a legacy slug, issue genuine HTTP 301 Permanent Redirect (preserving query params)
    if (resolution.type === 'REDIRECT' && (resolution.targetUrl || resolution.targetSlug)) {
      const destination = resolution.targetUrl || `/services/${resolution.targetSlug}`;
      const [destPath, destQuery] = destination.split('?');
      const destParams = new URLSearchParams(destQuery || '');

      // Parse incoming query parameters
      const queryIndex = req.url.indexOf('?');
      if (queryIndex !== -1) {
        const incomingQuery = req.url.slice(queryIndex + 1);
        const incomingParams = new URLSearchParams(incomingQuery);
        incomingParams.forEach((val, key) => {
          if (!destParams.has(key)) {
            destParams.set(key, val);
          }
        });
      }

      const finalQuery = destParams.toString();
      const finalDestination = finalQuery ? `${destPath}?${finalQuery}` : destPath;

      res.setHeader('Cache-Control', 'public, max-age=86400, s-maxage=604800');
      return res.redirect(301, finalDestination);
    }

    const service = resolution.type === 'ACTIVE' ? resolution.service : undefined;
    const template = getHtmlTemplate();

    if (!service) {
      // Return HTTP 404 with noindex for nonexistent slugs
      const notFoundBody = `
        <main style="max-width:640px; margin:40px auto; padding:24px; text-align:center; font-family:system-ui,-apple-system,sans-serif;">
          <h1 style="font-size:24px; color:#0f172a;">Repair Service Not Found</h1>
          <p style="color:#64748b; margin:12px 0 24px;">The repair service slug "${escapeHtml(reqSlug)}" does not exist in our active database.</p>
          <p><a href="/services" style="display:inline-block; padding:10px 20px; background:#0f172a; color:#fff; text-decoration:none; border-radius:8px; font-weight:bold;">Browse All Services</a></p>
        </main>
      `;

      const notFoundHtml = injectSeoIntoTemplate(template, {
        title: `Service Not Found | ${BUSINESS_NAME}`,
        description: 'The requested smartphone repair service could not be found.',
        canonicalUrl: `${SITE_URL}/services/${reqSlug}`,
        noindex: true,
        bodyHtml: notFoundBody,
      });

      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      return await sendSeoHtml(req, res, 404, notFoundHtml);
    }

    const title = getServiceSeoTitle(service);
    const description = getServiceSeoDescription(service);
    const canonicalUrl = `${SITE_URL}/services/${reqSlug}`;
    const directAnswer = getServiceDirectAnswer(service);
    const faqs = getServiceFaqs(service);
    const faqSubtitle = getServiceFaqSubtitle(service);
    const { html: relatedHtml, jsonLdItems: relatedJsonLdItems } = renderRelatedServicesSsrHtml(
      service,
      services,
      serviceIdToSlug,
      reqSlug,
      4
    );
    const pageJsonLd = getServicePageJsonLd(service, reqSlug, relatedJsonLdItems);
    const priceDisplay = formatNprPrice(service.price, service.priceType);
    const fullDeviceName = `${service.brand} ${service.model}${service.variant ? ` ${service.variant}` : ''}`.trim();

    let faqHtml = '';
    for (const faq of faqs) {
      faqHtml += `
        <div style="margin-top:16px;">
          <h3 style="font-size:16px; font-weight:700; color:#0f172a; margin:0 0 4px 0;">${escapeHtml(faq.question)}</h3>
          <p style="color:#475569; font-size:14px; margin:0; line-height:1.5;">${escapeHtml(faq.answer)}</p>
        </div>
      `;
    }

    const bodyHtml = `
      <main style="max-width:800px; margin:0 auto; padding:32px 16px; font-family:system-ui,-apple-system,sans-serif;">
        <nav style="font-size:14px; color:#64748b; margin-bottom:16px;">
          <a href="/" style="color:#64748b; text-decoration:none;">Home</a> &gt; 
          <a href="/services" style="color:#64748b; text-decoration:none;">Repair Services</a> &gt; 
          <span style="color:#0f172a; font-weight:600;">${escapeHtml(service.serviceName)}</span>
        </nav>

        <article style="background:#fff; border:1px solid #e2e8f0; border-radius:16px; padding:24px; margin-bottom:24px;">
          <div style="display:inline-block; padding:4px 10px; background:#f1f5f9; border-radius:100px; font-size:12px; font-weight:700; color:#334155; margin-bottom:12px;">
            ${escapeHtml(service.brand)} &bull; ${escapeHtml(service.category || 'Repair')}
          </div>
          <h1 style="font-size:28px; font-weight:800; color:#0f172a; margin:0 0 8px 0; line-height:1.3;">
            ${escapeHtml(service.serviceName)} for ${escapeHtml(fullDeviceName)}
          </h1>
          <p style="font-size:16px; color:#475569; margin:0 0 16px 0;">Hardware Device: <strong>${escapeHtml(fullDeviceName)}</strong></p>

          <div style="background:#0f172a; color:#fff; border-radius:12px; padding:20px; margin:16px 0;">
            <div style="font-size:12px; text-transform:uppercase; letter-spacing:1px; color:#94a3b8;">Verified Laboratory Cost</div>
            <div style="font-size:28px; font-weight:900; color:#34d399; margin:4px 0;">${escapeHtml(priceDisplay)}</div>
            ${service.estimatedTime ? `<div style="font-size:13px; color:#cbd5e1; margin-top:6px;">Estimated Turnaround: <strong>${escapeHtml(service.estimatedTime)}</strong></div>` : ''}
          </div>

          <div style="margin:20px 0; padding:16px; background:#eff6ff; border-left:4px solid #3b82f6; border-radius:8px;">
            <strong style="color:#1e40af; font-size:14px; display:block; margin-bottom:4px;">Diagnostic Overview:</strong>
            <p style="margin:0; font-size:14px; color:#1e293b; line-height:1.5;">${escapeHtml(directAnswer)}</p>
          </div>

          ${service.problem ? `
            <div style="margin:20px 0;">
              <h2 style="font-size:18px; font-weight:700; color:#0f172a; margin:0 0 6px 0;">Problem Addressed</h2>
              <p style="font-size:14px; color:#334155; margin:0; line-height:1.5;">${escapeHtml(service.problem)}</p>
            </div>
          ` : ''}

          <div style="margin:24px 0; padding-top:16px; border-top:1px solid #e2e8f0;">
            <h2 style="font-size:20px; font-weight:800; color:#0f172a; margin:0 0 4px 0;">Frequently Asked Questions</h2>
            <p style="font-size:13px; color:#64748b; margin:0 0 12px 0;">${escapeHtml(faqSubtitle)}</p>
            ${faqHtml}
          </div>

          <div style="margin-top:24px; padding:16px; background:#f8fafc; border-radius:12px; border:1px solid #e2e8f0; font-size:14px; color:#334155;">
            <p style="margin:0 0 6px 0;"><strong>Laboratory Location:</strong> ${escapeHtml(BUSINESS_ADDRESS.streetAddress)}, ${escapeHtml(BUSINESS_ADDRESS.addressLocality)}, Nepal.</p>
            <p style="margin:0;"><strong>Hotline Call:</strong> <a href="tel:${BUSINESS_PHONE}" style="color:#059669; font-weight:700;">${BUSINESS_PHONE}</a> | <strong>Landline:</strong> ${BUSINESS_LANDLINE}</p>
          </div>
        </article>${relatedHtml}
      </main>
    `;

    const html = injectSeoIntoTemplate(template, {
      title,
      description,
      canonicalUrl,
      jsonLd: pageJsonLd,
      bodyHtml,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'index, follow, max-snippet:-1, max-image-preview:large');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=600, must-revalidate');
    return await sendSeoHtml(req, res, 200, html);
  } catch (err: any) {
    console.error(`[SEO /services/${reqSlug} ERROR]`, err);
    return res.status(503).send('Authoritative repair service details are temporarily unavailable.');
  }
});

// ==========================================
// 4. ABOUT PAGE: GET /about
// ==========================================
router.get('/about', async (req: Request, res: Response) => {
  try {
    const seoConfig = STATIC_PAGES_SEO['/about'];
    const template = getHtmlTemplate();

    const bodyHtml = `
      <main style="max-width:800px; margin:0 auto; padding:32px 16px; font-family:system-ui,-apple-system,sans-serif;">
        <h1 style="font-size:28px; font-weight:800; color:#0f172a; margin:0 0 12px 0;">${escapeHtml(seoConfig.title)}</h1>
        <p style="font-size:16px; color:#475569; line-height:1.6;">${escapeHtml(seoConfig.description)}</p>
        <section style="margin-top:24px; line-height:1.6; color:#334155; font-size:15px;">
          <h2 style="font-size:20px; font-weight:700; color:#0f172a; margin:16px 0 8px;">Cleanroom Hardware Repair Facility</h2>
          <p>MTS Lab is Kathmandu's advanced mobile hardware station specializing in laser screen line repairs, OCA laminations, motherboard IC micro-soldering, and certified hardware restoration.</p>
          <h2 style="font-size:20px; font-weight:700; color:#0f172a; margin:16px 0 8px;">Address & Contact</h2>
          <p>${escapeHtml(BUSINESS_ADDRESS.streetAddress)}, ${escapeHtml(BUSINESS_ADDRESS.addressLocality)}, Nepal.</p>
          <p>Phone: <a href="tel:${BUSINESS_PHONE}" style="color:#059669; font-weight:700;">${BUSINESS_PHONE}</a> | Landline: ${BUSINESS_LANDLINE}</p>
        </section>
      </main>
    `;

    const html = injectSeoIntoTemplate(template, {
      title: seoConfig.title,
      description: seoConfig.description,
      canonicalUrl: seoConfig.canonical,
      jsonLd: getLocalBusinessJsonLd(),
      bodyHtml,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'index, follow, max-snippet:-1, max-image-preview:large');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, must-revalidate');
    return await sendSeoHtml(req, res, 200, html);
  } catch (err: any) {
    console.error('[SEO /about ERROR]', err);
    return res.status(500).send('Unable to render page');
  }
});

// ==========================================
// 5. CONTACT PAGE: GET /contact
// ==========================================
router.get('/contact', async (req: Request, res: Response) => {
  try {
    const seoConfig = STATIC_PAGES_SEO['/contact'];
    const template = getHtmlTemplate();

    const bodyHtml = `
      <main style="max-width:800px; margin:0 auto; padding:32px 16px; font-family:system-ui,-apple-system,sans-serif;">
        <h1 style="font-size:28px; font-weight:800; color:#0f172a; margin:0 0 12px 0;">${escapeHtml(seoConfig.title)}</h1>
        <p style="font-size:16px; color:#475569; line-height:1.6;">${escapeHtml(seoConfig.description)}</p>
        <section style="margin-top:24px; line-height:1.6; color:#334155; font-size:15px; background:#fff; border:1px solid #e2e8f0; border-radius:16px; padding:24px;">
          <h2 style="font-size:20px; font-weight:700; color:#0f172a; margin:0 0 12px;">Kathmandu Laboratory Hub</h2>
          <p style="margin:4px 0;"><strong>Address:</strong> ${escapeHtml(BUSINESS_ADDRESS.streetAddress)}, ${escapeHtml(BUSINESS_ADDRESS.addressLocality)} 44600, Nepal.</p>
          <p style="margin:4px 0;"><strong>Hotline Phone:</strong> <a href="tel:${BUSINESS_PHONE}" style="color:#059669; font-weight:700;">${BUSINESS_PHONE}</a></p>
          <p style="margin:4px 0;"><strong>Landline:</strong> ${BUSINESS_LANDLINE}</p>
          <p style="margin:4px 0;"><strong>Email:</strong> <a href="mailto:${BUSINESS_EMAIL}" style="color:#2563eb;">${BUSINESS_EMAIL}</a></p>
          <div style="margin-top:16px; padding-top:12px; border-top:1px solid #e2e8f0;">
            <p style="margin:2px 0;"><strong>Hours:</strong> Sunday &ndash; Friday: 10:00 AM &ndash; 7:00 PM</p>
            <p style="margin:2px 0;">Saturday: 10:00 AM &ndash; 6:00 PM</p>
          </div>
        </section>
      </main>
    `;

    const html = injectSeoIntoTemplate(template, {
      title: seoConfig.title,
      description: seoConfig.description,
      canonicalUrl: seoConfig.canonical,
      jsonLd: getLocalBusinessJsonLd(),
      bodyHtml,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', 'index, follow, max-snippet:-1, max-image-preview:large');
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=3600, must-revalidate');
    return await sendSeoHtml(req, res, 200, html);
  } catch (err: any) {
    console.error('[SEO /contact ERROR]', err);
    return res.status(500).send('Unable to render page');
  }
});

// ==========================================
// 6. TRACKING PAGE: GET /track
// ==========================================
router.get('/track', async (req: Request, res: Response) => {
  try {
    const seoConfig = STATIC_PAGES_SEO['/track'];
    const template = getHtmlTemplate();

    // Check if customer query parameters are present (repairNumber, phone, ticket)
    const hasCustomerQuery = Boolean(
      req.query.repairNumber || req.query.phone || req.query.ticket || req.query.number
    );

    const bodyHtml = `
      <main style="max-width:800px; margin:0 auto; padding:32px 16px; font-family:system-ui,-apple-system,sans-serif;">
        <nav aria-label="Breadcrumb" style="font-size:14px; color:#64748b; margin-bottom:16px;">
          <a href="/" style="color:#64748b; text-decoration:none;">Home</a> &gt; 
          <span style="color:#0f172a; font-weight:600;">Track Repair</span>
        </nav>
        <header style="margin-bottom:24px;">
          <h1 style="font-size:28px; font-weight:800; color:#0f172a;">${escapeHtml(seoConfig.title)}</h1>
          <p style="font-size:16px; color:#475569; line-height:1.6; margin-top:8px;">${escapeHtml(seoConfig.description)}</p>
        </header>
        <section style="background:#fff; border:1px solid #e2e8f0; border-radius:16px; padding:24px; margin-bottom:24px;">
          <h2 style="font-size:20px; font-weight:700; color:#0f172a; margin:0 0 12px;">Live Laboratory Repair Tracking</h2>
          <p style="color:#334155; font-size:15px; line-height:1.6; margin:0 0 16px;">
            MTS Lab Kathmandu provides live repair journey tracking for smartphone hardware restorations, laser line fixes, OCA glass laminations, and chip-level motherboard IC repairs.
          </p>
          <div style="background:#f8fafc; border:1px solid #e2e8f0; border-radius:12px; padding:16px; font-size:14px; color:#334155;">
            <p style="margin:0 0 6px;"><strong>How to Track:</strong> Enter your 4-to-6 digit Repair Ticket Number (found on your intake receipt) or your registered Mobile Phone Number.</p>
            <p style="margin:0;"><strong>Hotline Support:</strong> <a href="tel:${BUSINESS_PHONE}" style="color:#059669; font-weight:700;">${BUSINESS_PHONE}</a> | <strong>Landline:</strong> ${BUSINESS_LANDLINE}</p>
          </div>
        </section>
      </main>
    `;

    const html = injectSeoIntoTemplate(template, {
      title: seoConfig.title,
      description: seoConfig.description,
      canonicalUrl: seoConfig.canonical,
      noindex: hasCustomerQuery, // Strictly noindex if individual customer query parameters exist
      jsonLd: getLocalBusinessJsonLd(),
      bodyHtml,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('X-Robots-Tag', hasCustomerQuery ? 'noindex, nofollow' : 'index, follow, max-snippet:-1, max-image-preview:large');
    res.setHeader('Cache-Control', hasCustomerQuery ? 'no-store, max-age=0' : 'public, max-age=0, s-maxage=3600, must-revalidate');
    return await sendSeoHtml(req, res, 200, html);
  } catch (err: any) {
    console.error('[SEO /track ERROR]', err);
    return res.status(500).send('Unable to render tracking page');
  }
});

// ==========================================
// 7. PUBLIC SHOP, REDIRECTS & PRODUCT PROFILE: GET /shop & /shop/:slug
// ==========================================
router.get('/shop', async (req: Request, res: Response) => {
  try {
    const matchedRedirect = await resolveShopRedirect(req.originalUrl || req.url, { recordHit: true });
    if (matchedRedirect) {
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.redirect(matchedRedirect.statusCode, matchedRedirect.targetPath);
    }

    const [settings, products, categories] = await Promise.all([
      getShopSettings(),
      listShopProducts({ publicOnly: true }).catch(() => []),
      listShopCategories({ activeOnly: true }).catch(() => []),
    ]);

    const title = settings.seo.shopSeoTitle || STATIC_PAGES_SEO['/shop'].title;
    const description = settings.seo.metaDescription || STATIC_PAGES_SEO['/shop'].description;
    const canonicalUrl = settings.seo.canonicalUrl || STATIC_PAGES_SEO['/shop'].canonical;
    const template = getHtmlTemplate();

    const catLinks = categories
      .map(
        (cat) =>
          `<a href="/shop?category=${escapeHtml(cat.slug)}" style="display:inline-block;margin:0 8px 8px 0;">${escapeHtml(cat.name)}</a>`
      )
      .join('');

    const itemsHtml = products
      .slice(0, 24)
      .map(
        (prod) => `
        <article style="border:1px solid #1e293b; border-radius:12px; padding:16px; margin-bottom:12px;">
          <h2 style="font-size:18px; margin:0 0 6px 0;">
            <a href="/shop/${escapeHtml(prod.slug)}">${escapeHtml(prod.name)}</a>
          </h2>
          ${prod.shortDescription ? `<p style="margin:4px 0;">${escapeHtml(prod.shortDescription)}</p>` : ''}
          <p style="margin:4px 0;">Category: ${escapeHtml(prod.category)}${prod.brand ? ` | Brand: ${escapeHtml(prod.brand)}` : ''}</p>
        </article>`
      )
      .join('');

    const bodyHtml = `
      <main style="max-width:960px; margin:0 auto; padding:24px 16px; font-family:system-ui,-apple-system,sans-serif;">
        <nav aria-label="Breadcrumb"><a href="/">Home</a> &gt; <span>Shop</span></nav>
        <h1>${escapeHtml(settings.store.storefrontTitle || title)}</h1>
        <p>${escapeHtml(settings.store.storefrontTagline || description)}</p>
        ${catLinks ? `<nav aria-label="Shop Categories" style="margin:16px 0;">${catLinks}</nav>` : ''}
        <section>${itemsHtml}</section>
      </main>
    `;

    const noindex = !settings.seo.allowIndexing;
    const nofollow = !settings.seo.allowFollowing;
    const html = injectSeoIntoTemplate(template, {
      title,
      description,
      canonicalUrl,
      noindex,
      nofollow,
      ogTitle: settings.seo.ogTitle || title,
      ogDescription: settings.seo.ogDescription || description,
      ogImage: settings.seo.ogImageUrl,
      ogType: 'website',
      twitterCard: settings.seo.twitterCardType,
      jsonLd: getShopStorefrontJsonLd({ title, description, canonicalUrl }),
      bodyHtml,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'X-Robots-Tag',
      noindex ? 'noindex, nofollow' : nofollow ? 'index, nofollow' : 'index, follow, max-snippet:-1, max-image-preview:large'
    );
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, must-revalidate');
    return await sendSeoHtml(req, res, 200, html);
  } catch (err: any) {
    console.error('[SEO /shop ERROR]', err);
    return res.status(500).send('Unable to render shop page');
  }
});

router.get('/shop/:slug', async (req: Request, res: Response) => {
  const reqSlug = (req.params.slug || '').trim().toLowerCase();
  try {
    const [detail, settings] = await Promise.all([
      getPublicShopProductDetail(reqSlug),
      getShopSettings(),
    ]);

    if (detail?.redirectTo && !detail.product) {
      await resolveShopRedirect(`/shop/${reqSlug}`, { recordHit: true });
      res.setHeader('Cache-Control', 'public, max-age=300');
      return res.redirect(detail.redirectStatusCode || 301, detail.redirectTo);
    }

    const template = getHtmlTemplate();

    if (!detail?.product) {
      const notFoundHtml = injectSeoIntoTemplate(template, {
        title: `Product Not Found | ${BUSINESS_NAME}`,
        description: 'The requested product could not be found in the MTS Lab public catalog.',
        canonicalUrl: `${SITE_URL}/shop/${reqSlug}`,
        noindex: true,
        bodyHtml: `<main style="max-width:640px;margin:40px auto;padding:24px;text-align:center;"><h1>Product Unavailable</h1><p>This product is unavailable or has been unpublished.</p><p><a href="/shop">Return to MTS Lab Shop</a></p></main>`,
      });
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('Cache-Control', 'no-store, max-age=0');
      return await sendSeoHtml(req, res, 404, notFoundHtml);
    }

    const prod = detail.product;
    const generated = buildDefaultShopProductSeo(prod, settings.seo);
    const title = prod.seoTitle || generated.seoTitle;
    const description = prod.seoMetaDescription || generated.seoMetaDescription;
    const canonicalUrl = prod.seoCanonicalUrl || generated.seoCanonicalUrl;
    const ogTitle = prod.ogTitle || title;
    const ogDescription = prod.ogDescription || description;
    const ogImage = prod.ogImageUrl || prod.imageUrl || settings.seo.ogImageUrl;
    const noindex = Boolean(prod.noIndex) || !settings.seo.allowIndexing;
    const nofollow = !settings.seo.allowFollowing;
    const waPhone = settings.whatsapp.whatsappNumber || '9779869276668';
    const waDisplay = settings.whatsapp.displayPhone || '+977 9869276668';

    const specsRows: string[] = [];
    if (prod.specifications?.deviceCompatibility) {
      specsRows.push(`<li><strong>Device Compatibility:</strong> ${escapeHtml(prod.specifications.deviceCompatibility)}</li>`);
    }
    if (prod.specifications?.qualityGrade) {
      specsRows.push(`<li><strong>Quality Grade:</strong> ${escapeHtml(prod.specifications.qualityGrade)}</li>`);
    }
    if (prod.specifications?.condition) {
      specsRows.push(`<li><strong>Condition:</strong> ${escapeHtml(prod.specifications.condition)}</li>`);
    }
    for (const s of prod.specifications?.items || []) {
      specsRows.push(`<li><strong>${escapeHtml(s.name)}:</strong> ${escapeHtml(s.value)}</li>`);
    }

    const faqs = (prod.aeoFaqs || []).filter((f) => f.question?.trim() && f.answer?.trim());
    const faqHtml = faqs
      .map(
        (faq) =>
          `<div style="margin-top:12px;"><h3>${escapeHtml(faq.question)}</h3><p>${escapeHtml(faq.answer)}</p></div>`
      )
      .join('');

    const bodyHtml = `
      <main style="max-width:860px; margin:0 auto; padding:32px 16px; font-family:system-ui,-apple-system,sans-serif;">
        <nav aria-label="Breadcrumb"><a href="/">Home</a> &gt; <a href="/shop">Shop</a> &gt; <span>${escapeHtml(prod.name)}</span></nav>
        <h1>${escapeHtml(prod.name)}</h1>
        ${prod.aeoDirectAnswer ? `<section aria-label="Product Quick Summary"><p>${escapeHtml(prod.aeoDirectAnswer)}</p></section>` : ''}
        <p>${escapeHtml(description)}</p>
        ${prod.brand || prod.model ? `<p>Brand / Model: ${escapeHtml([prod.brand, prod.model].filter(Boolean).join(' '))}</p>` : ''}
        ${specsRows.length > 0 ? `<section><h2>Specifications</h2><ul>${specsRows.join('')}</ul></section>` : ''}
        ${faqs.length > 0 ? `<section><h2>Frequently Asked Questions</h2>${faqHtml}</section>` : ''}
        <p>Enquire on WhatsApp: <a href="https://wa.me/${escapeHtml(waPhone)}">WhatsApp ${escapeHtml(waDisplay)}</a></p>
      </main>
    `;

    const html = injectSeoIntoTemplate(template, {
      title,
      description,
      canonicalUrl,
      noindex,
      nofollow,
      ogTitle,
      ogDescription,
      ogImage,
      ogType: 'product',
      twitterCard: settings.seo.twitterCardType,
      jsonLd: [getOrganizationJsonLd(), getWebSiteJsonLd(), ...getShopProductJsonLd(prod)],
      bodyHtml,
    });

    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader(
      'X-Robots-Tag',
      noindex ? 'noindex, nofollow' : nofollow ? 'index, nofollow' : 'index, follow, max-snippet:-1, max-image-preview:large'
    );
    res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=300, must-revalidate');
    return await sendSeoHtml(req, res, 200, html);
  } catch (err: any) {
    console.error(`[SEO /shop/${reqSlug} ERROR]`, err);
    return res.status(500).send('Unable to render product profile');
  }
});

export default router;
