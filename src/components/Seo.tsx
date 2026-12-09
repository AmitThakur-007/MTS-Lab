import React, { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import {
  SITE_URL,
  BUSINESS_NAME,
  STATIC_PAGES_SEO,
  isNoindexRoute,
  normalizeSeoPath,
  slugToHumanTitle,
  INDEX_ROBOTS,
  NOINDEX_ROBOTS,
  getLocalBusinessJsonLd,
  safeJsonLdString,
} from '@/lib/seo';

export interface PageSeoProps {
  title?: string;
  description?: string;
  canonical?: string;
  noindex?: boolean;
  nofollow?: boolean;
  ogType?: 'website' | 'article' | 'product';
  ogTitle?: string;
  ogDescription?: string;
  ogImage?: string;
  twitterCard?: 'summary' | 'summary_large_image';
  jsonLd?: Record<string, unknown> | Record<string, unknown>[];
}

const JSON_LD_CONTAINER_ID = 'mts-seo-jsonld';

function setMetaTag(selector: string, attribute: 'name' | 'property', attrValue: string, content: string | null) {
  let element = document.querySelector(selector) as HTMLMetaElement | null;
  if (!content) {
    if (element) element.remove();
    return;
  }
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, attrValue);
    document.head.appendChild(element);
  }
  element.setAttribute('content', content);
}

function setCanonical(href: string | null) {
  let link = document.querySelector('link[rel="canonical"]') as HTMLLinkElement | null;
  if (!href) {
    if (link) link.remove();
    return;
  }
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    document.head.appendChild(link);
  }
  // Ensure absolute canonical URL
  const absoluteHref = href.startsWith('http') ? href : `${SITE_URL}${href.startsWith('/') ? '' : '/'}${href}`;
  link.setAttribute('href', absoluteHref);
}

export function updateDocumentSeo({
  title,
  description,
  canonical,
  noindex = false,
  nofollow = false,
  ogType = 'website',
  ogTitle,
  ogDescription,
  ogImage = `${SITE_URL}/mts-logo.jpg`,
  twitterCard = 'summary_large_image',
  jsonLd,
}: PageSeoProps) {
  if (typeof document === 'undefined') return;

  // 1. Document Title
  if (title) {
    document.title = title;
  }

  // 2. Meta Description
  if (description) {
    setMetaTag('meta[name="description"]', 'name', 'description', description);
  }

  // 3. Robots Directive
  const robotsDirective =
    noindex && nofollow
      ? NOINDEX_ROBOTS
      : noindex
      ? 'noindex, follow'
      : nofollow
      ? 'index, nofollow'
      : INDEX_ROBOTS;
  setMetaTag('meta[name="robots"]', 'name', 'robots', robotsDirective);

  // 4. Canonical URL
  if (canonical) {
    setCanonical(canonical);
  }

  // 5. Open Graph Metadata
  const resolvedOgTitle = ogTitle || title;
  const resolvedOgDesc = ogDescription || description;
  if (resolvedOgTitle) setMetaTag('meta[property="og:title"]', 'property', 'og:title', resolvedOgTitle);
  if (resolvedOgDesc) setMetaTag('meta[property="og:description"]', 'property', 'og:description', resolvedOgDesc);
  if (canonical) setMetaTag('meta[property="og:url"]', 'property', 'og:url', canonical);
  setMetaTag('meta[property="og:type"]', 'property', 'og:type', ogType);
  setMetaTag('meta[property="og:image"]', 'property', 'og:image', ogImage);
  setMetaTag('meta[property="og:site_name"]', 'property', 'og:site_name', BUSINESS_NAME);

  // 6. Twitter Card Metadata
  setMetaTag('meta[name="twitter:card"]', 'name', 'twitter:card', twitterCard);
  if (resolvedOgTitle) setMetaTag('meta[name="twitter:title"]', 'name', 'twitter:title', resolvedOgTitle);
  if (resolvedOgDesc) setMetaTag('meta[name="twitter:description"]', 'name', 'twitter:description', resolvedOgDesc);
  setMetaTag('meta[name="twitter:image"]', 'name', 'twitter:image', ogImage);

  // 7. JSON-LD Structured Data
  let script = document.getElementById(JSON_LD_CONTAINER_ID) as HTMLScriptElement | null;
  if (jsonLd) {
    if (!script) {
      script = document.createElement('script');
      script.id = JSON_LD_CONTAINER_ID;
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }
    script.textContent = safeJsonLdString(jsonLd);
  } else if (script) {
    script.remove();
  }
}

import { useAuthStore } from '@/store/authStore';
import { resolveDashboardRouteMeta } from '@/lib/dashboardRoutes';

/**
 * RouteSeo Component: Mounts once inside <Router> to automatically sync
 * title, meta, canonical, and structured data across all static, dynamic, and private routes.
 */
export function RouteSeo() {
  const location = useLocation();
  const userRole = useAuthStore((s) => s.user?.role);

  useEffect(() => {
    const rawPath = location.pathname;
    const normalizedPath = normalizeSeoPath(rawPath);

    // 1. Check known static public routes (normalized matching removes trailing slashes)
    const staticConfig = STATIC_PAGES_SEO[normalizedPath];
    if (staticConfig) {
      const hasTrackingQuery = normalizedPath === '/track' && Boolean(location.search);
      updateDocumentSeo({
        title: staticConfig.title,
        description: staticConfig.description,
        canonical: staticConfig.canonical,
        noindex: hasTrackingQuery ? true : (staticConfig.noindex || false),
        jsonLd: normalizedPath === '/' ? getLocalBusinessJsonLd() : undefined,
      });
      return;
    }

    // 2. Dynamic service detail routes (/services/:slug)
    // Pre-populate indexable baseline metadata immediately so crawlers and WRS never encounter an empty/unindexed state
    if (normalizedPath.startsWith('/services/')) {
      const slug = normalizedPath.slice('/services/'.length).replace(/\/+$/, '');
      if (slug) {
        const humanName = slugToHumanTitle(slug);
        updateDocumentSeo({
          title: `${humanName} | ${BUSINESS_NAME} Kathmandu`,
          description: `Professional ${humanName} at MTS Lab Kathmandu. Laser repair, chip-level micro-soldering & certified technician service in New Road. Hotline: 9869276668.`,
          canonical: `${SITE_URL}/services/${slug}`,
          noindex: false,
        });
        return;
      }
    }

    // 2b. Dynamic shop product profile routes (/shop/:slug)
    if (normalizedPath.startsWith('/shop/')) {
      const slug = normalizedPath.slice('/shop/'.length).replace(/\/+$/, '');
      if (slug) {
        const humanName = slugToHumanTitle(slug);
        updateDocumentSeo({
          title: `${humanName} | Shop | ${BUSINESS_NAME}`,
          description: `Explore specifications, compatibility, availability and enquire on WhatsApp for ${humanName} at MTS Lab Store, New Road, Kathmandu.`,
          canonical: `${SITE_URL}/shop/${slug}`,
          ogType: 'product',
          noindex: false,
        });
        return;
      }
    }

    // 3. Synchronized Dashboard & Technician routes: active module title + strict noindex
    if (
      normalizedPath === '/dashboard' ||
      normalizedPath.startsWith('/dashboard/') ||
      normalizedPath === '/technician' ||
      normalizedPath.startsWith('/technician/')
    ) {
      const routeMeta = resolveDashboardRouteMeta(normalizedPath, userRole);
      updateDocumentSeo({
        title: routeMeta.documentTitle,
        description: 'Authorized administrative and technician workspace for MTS Lab.',
        canonical: `${SITE_URL}${normalizedPath}`,
        noindex: true,
      });
      return;
    }

    // 4. Other private portals, authentication, and internal workflows: strictly noindex
    if (isNoindexRoute(normalizedPath)) {
      updateDocumentSeo({
        title: `${BUSINESS_NAME} – Internal Portal`,
        description: 'Authorized administrative and technician workspace for MTS Lab.',
        canonical: `${SITE_URL}${normalizedPath}`,
        noindex: true,
      });
      return;
    }

    // 5. Default fallback for true 404 / unknown routes
    updateDocumentSeo({
      title: `Page Not Found | ${BUSINESS_NAME}`,
      description: 'The requested page could not be located on MTS Lab.',
      canonical: `${SITE_URL}${normalizedPath}`,
      noindex: true,
    });
  }, [location.pathname, location.search, userRole]);

  return null;
}

/**
 * PageSeo Component: Used by specific pages (like ServiceDetail and Services)
 * for fine-grained, data-rich SEO injection upon data resolution.
 */
export function PageSeo(props: PageSeoProps) {
  useEffect(() => {
    updateDocumentSeo(props);
    return () => {
      // Clean up injected dynamic JSON-LD on unmount
      const script = document.getElementById(JSON_LD_CONTAINER_ID);
      if (script) script.remove();
    };
  }, [
    props.title,
    props.description,
    props.canonical,
    props.noindex,
    props.nofollow,
    props.ogType,
    props.ogTitle,
    props.ogDescription,
    props.ogImage,
    props.twitterCard,
    JSON.stringify(props.jsonLd),
  ]);

  return null;
}

export default RouteSeo;
