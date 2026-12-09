import React from 'react';
import { useNavigate } from 'react-router-dom';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Layers, ArrowLeft, ShoppingBag, ExternalLink } from 'lucide-react';
import type { ShopSubRouteItem } from '@/lib/dashboardRoutes';

interface ShopPhasePlaceholderPageProps {
  route: ShopSubRouteItem;
}

const PLANNED_DESCRIPTIONS: Record<string, string> = {
  banners:
    'Hero storefront banner scheduling, promotional slides, and campaign callouts are scheduled for Phase 2.',
  'homepage-sections':
    'Configurable storefront homepage section ordering, featured collections, and curated strips are scheduled for Phase 2.',
  seo:
    'Storefront page titles, meta descriptions, canonical rules, and OpenGraph templates are scheduled for Phase 2.',
  aeo:
    'Product JSON-LD structured data, FAQ schema, and answer-engine optimization controls are scheduled for Phase 2.',
  sitemap:
    'Automated product/category sitemap generation and robots.txt policy controls are scheduled for Phase 2.',
  redirects:
    'Slug history tracking and 301/302 URL redirect management are scheduled for Phase 2.',
  enquiries:
    'Customer product enquiry inbox, lead tracking, and follow-up workflow are scheduled for Phase 3.',
  whatsapp:
    'WhatsApp enquiry message templates, routing phone numbers, and prefill rules are scheduled for Phase 3.',
  settings:
    'Global storefront configuration, display policies, and catalog defaults are scheduled for Phase 3.',
  preview:
    'Integrated live storefront draft preview workspace is scheduled for Phase 3. You can still inspect the live published public catalog anytime.',
};

export default function ShopPhasePlaceholderPage({ route }: ShopPhasePlaceholderPageProps) {
  const navigate = useNavigate();

  return (
    <div className="min-h-[55vh] flex items-center justify-center p-2 sm:p-4">
      <Card className="mts-surface-card max-w-xl w-full rounded-3xl border border-[var(--border-default)] bg-[var(--surface-primary)] shadow-xs">
        <CardContent className="p-6 sm:p-8 text-center space-y-5">
          <div className="w-12 h-12 rounded-2xl bg-[var(--surface-secondary)] border border-[var(--border-default)] text-[var(--accent-primary)] flex items-center justify-center mx-auto">
            <Layers className="w-6 h-6" />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-center gap-2 flex-wrap">
              <Badge variant="outline" className="text-[11px] font-bold rounded-lg px-2.5 py-0.5">
                {route.group}
              </Badge>
              <Badge className="bg-[var(--accent-subtle)] text-[var(--accent-primary)] dark:text-[var(--accent-light)] border border-[var(--accent-border)] text-[11px] font-bold rounded-lg px-2.5 py-0.5">
                Scheduled for Phase {route.phase}
              </Badge>
            </div>

            <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
              {route.label}
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-secondary)] leading-relaxed max-w-md mx-auto">
              {PLANNED_DESCRIPTIONS[route.id] ||
                `This section is scheduled for Phase ${route.phase} and is not yet implemented in Phase 1.`}
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => navigate('/dashboard/shop/overview')}
              className="rounded-xl h-10 px-4 text-xs font-bold gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Shop Overview</span>
            </Button>
            <Button
              type="button"
              variant="accent"
              onClick={() => navigate('/dashboard/shop/products')}
              className="rounded-xl h-10 px-4 text-xs font-bold gap-1.5 cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" />
              <span>Product Management</span>
            </Button>
            {route.id === 'preview' && (
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate('/shop')}
                className="rounded-xl h-10 px-4 text-xs font-bold gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" />
                <span>Open Public Shop</span>
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
