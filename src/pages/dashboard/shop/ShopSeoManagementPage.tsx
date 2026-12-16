import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { ShopSeoManagementSkeleton } from '@/components/shop/ShopSkeletons';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { SafeImage } from '@/components/common/SafeImage';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { resolveAbsoluteSeoImageUrl, SITE_URL } from '@/lib/seo';
import {
  getShopCapabilitiesForRole,
  type ShopGlobalSeoConfig,
  type ShopSeoAuditSummary,
} from '@/types/shop';
import {
  Globe,
  Save,
  Loader2,
  Search,
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  ShieldCheck,
  Braces,
  Tag,
} from 'lucide-react';

export default function ShopSeoManagementPage() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const capabilities = getShopCapabilitiesForRole(user?.role);

  const [seo, setSeo] = useState<ShopGlobalSeoConfig | null>(null);
  const [audit, setAudit] = useState<ShopSeoAuditSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const [auditSearch, setAuditSearch] = useState('');
  const [severityFilter, setSeverityFilter] = useState<'ALL' | 'HIGH' | 'MEDIUM' | 'INFO'>('ALL');

  const fetchSeo = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await api.get<{
        seo: ShopGlobalSeoConfig;
        audit: ShopSeoAuditSummary;
      }>('/shop/seo');
      setSeo(res.seo);
      setAudit(res.audit);
      setLastUpdated(new Date());
    } catch (err: any) {
      setError(err?.message || 'Failed to load Shop SEO settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSeo();
  }, [fetchSeo]);

  useRealtimeSync(['shopsettings', 'product', 'shopcategory'], () => {
    fetchSeo(true);
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!seo || !capabilities.canManageSettings) return;
    setSaving(true);
    try {
      const res = await api.put<{
        seo: ShopGlobalSeoConfig;
        audit: ShopSeoAuditSummary;
      }>('/shop/seo', seo);
      setSeo(res.seo);
      setAudit(res.audit);
      setLastUpdated(new Date());
      toast.success('Global Shop SEO & social metadata saved.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save Shop SEO settings.');
    } finally {
      setSaving(false);
    }
  };

  const filteredAuditItems = useMemo(() => {
    if (!audit?.items) return [];
    const q = auditSearch.trim().toLowerCase();
    return audit.items.filter((item) => {
      if (severityFilter !== 'ALL' && item.severity !== severityFilter) return false;
      if (q) {
        const hay = `${item.entityName} ${item.slug} ${item.issues.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [audit, auditSearch, severityFilter]);

  if (loading && !seo) {
    return <ShopSeoManagementSkeleton />;
  }

  if (error && !seo) {
    return (
      <ErrorState
        title="Unable to load SEO Management"
        message={error}
        onRetry={() => fetchSeo()}
      />
    );
  }

  const currentSeo = seo!;
  const ogPreviewImage = resolveAbsoluteSeoImageUrl(currentSeo.ogImageUrl);

  const statCards = [
    {
      label: 'Indexable Products',
      value: `${audit?.indexableProducts ?? 0} / ${audit?.totalPublishedProducts ?? 0}`,
      sub: `${audit?.noIndexProducts ?? 0} marked noindex`,
    },
    {
      label: 'Missing Custom SEO Title',
      value: audit?.productsMissingSeoTitle ?? 0,
      sub: 'Using default template fallback',
    },
    {
      label: 'Missing Meta Description',
      value: audit?.productsMissingMetaDesc ?? 0,
      sub: 'Recommended 80–158 characters',
    },
    {
      label: 'Missing Image Alt / OG',
      value: (audit?.productsMissingAltText ?? 0) + (audit?.productsMissingOgImage ?? 0),
      sub: `${audit?.activeRedirectsCount ?? 0} active 301/302 redirects`,
    },
  ];

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            SEO Management
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Configure storefront search metadata, product/category SEO templates, and review advisory catalog diagnostics.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefreshButton
            onRefresh={() => fetchSeo(true)}
            lastUpdated={lastUpdated}
            size="sm"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate('/dashboard/shop/aeo')}
            className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <Braces className="w-3.5 h-3.5 text-cyan-500" />
            AEO & Schema
          </Button>
          {capabilities.canManageSettings && (
            <Button
              type="submit"
              form="shop-global-seo-form"
              variant="accent"
              size="sm"
              disabled={saving}
              className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {saving ? 'Saving...' : 'Save SEO Settings'}
            </Button>
          )}
        </div>
      </div>

      {/* Diagnostic Metric Cards */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 min-w-0">
        {statCards.map((c) => (
          <Card
            key={c.label}
            className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]"
          >
            <CardContent className="p-4 space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] truncate">
                {c.label}
              </p>
              <p className="text-2xl font-black text-[var(--text-primary)] tracking-tight">{c.value}</p>
              <p className="text-[11px] text-[var(--text-muted)] truncate">{c.sub}</p>
            </CardContent>
          </Card>
        ))}
      </div>

      {!capabilities.canManageSettings && (
        <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-4 py-3 flex items-center gap-2 text-xs text-[var(--text-secondary)]">
          <ShieldCheck className="w-4 h-4 text-cyan-500 shrink-0" />
          <span>Read-only mode for Receptionist. Global SEO settings require Admin or Super Admin authorization.</span>
        </div>
      )}

      {/* Global Storefront SEO Form + Live Previews */}
      <form id="shop-global-seo-form" onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-w-0">
        <Card className="lg:col-span-7 mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] min-w-0">
          <CardContent className="p-5 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--border-subtle)]">
              <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
                Global Storefront Metadata & Templates
              </h3>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">{SITE_URL}/shop</span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="seo-shop-title" className="text-xs font-bold">
                  Shop SEO Title
                </Label>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">
                  {currentSeo.shopSeoTitle.length}/68 chars
                </span>
              </div>
              <Input
                id="seo-shop-title"
                disabled={!capabilities.canManageSettings}
                value={currentSeo.shopSeoTitle}
                onChange={(e) => setSeo({ ...currentSeo, shopSeoTitle: e.target.value })}
                className="rounded-xl h-10"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="seo-meta-desc" className="text-xs font-bold">
                  Shop Meta Description
                </Label>
                <span className="text-[10px] font-mono text-[var(--text-muted)]">
                  {currentSeo.metaDescription.length}/160 chars
                </span>
              </div>
              <Textarea
                id="seo-meta-desc"
                disabled={!capabilities.canManageSettings}
                value={currentSeo.metaDescription}
                onChange={(e) => setSeo({ ...currentSeo, metaDescription: e.target.value })}
                rows={3}
                className="rounded-xl resize-y"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="seo-canonical" className="text-xs font-bold">
                  Shop Canonical URL
                </Label>
                <Input
                  id="seo-canonical"
                  disabled={!capabilities.canManageSettings}
                  value={currentSeo.canonicalUrl}
                  onChange={(e) => setSeo({ ...currentSeo, canonicalUrl: e.target.value })}
                  className="rounded-xl h-10 font-mono text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="seo-twitter-card" className="text-xs font-bold">
                  Social Card Format
                </Label>
                <select
                  id="seo-twitter-card"
                  disabled={!capabilities.canManageSettings}
                  value={currentSeo.twitterCardType}
                  onChange={(e) =>
                    setSeo({
                      ...currentSeo,
                      twitterCardType: e.target.value as 'summary' | 'summary_large_image',
                    })
                  }
                  className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-sm text-[var(--text-primary)]"
                >
                  <option value="summary_large_image">Large Preview Card (summary_large_image)</option>
                  <option value="summary">Compact Card (summary)</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="seo-og-title" className="text-xs font-bold">
                  Open Graph Title
                </Label>
                <Input
                  id="seo-og-title"
                  disabled={!capabilities.canManageSettings}
                  value={currentSeo.ogTitle}
                  onChange={(e) => setSeo({ ...currentSeo, ogTitle: e.target.value })}
                  className="rounded-xl h-10"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="seo-og-image" className="text-xs font-bold">
                  Open Graph Image Path / URL
                </Label>
                <Input
                  id="seo-og-image"
                  disabled={!capabilities.canManageSettings}
                  value={currentSeo.ogImageUrl}
                  onChange={(e) => setSeo({ ...currentSeo, ogImageUrl: e.target.value })}
                  className="rounded-xl h-10 font-mono text-xs"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="seo-og-desc" className="text-xs font-bold">
                Open Graph Social Description
              </Label>
              <Textarea
                id="seo-og-desc"
                disabled={!capabilities.canManageSettings}
                value={currentSeo.ogDescription}
                onChange={(e) => setSeo({ ...currentSeo, ogDescription: e.target.value })}
                rows={2}
                className="rounded-xl resize-y"
              />
            </div>

            <div className="pt-2 border-t border-[var(--border-subtle)] space-y-3">
              <p className="text-xs font-extrabold text-[var(--text-primary)] flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-cyan-500" />
                Default Fallback Templates (tokens: {'{productName}'}, {'{category}'}, {'{brand}'}, {'{model}'})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="seo-prod-tpl" className="text-[11px] font-bold text-[var(--text-muted)]">
                    Default Product Title Template
                  </Label>
                  <Input
                    id="seo-prod-tpl"
                    disabled={!capabilities.canManageSettings}
                    value={currentSeo.defaultProductSeoTemplate}
                    onChange={(e) => setSeo({ ...currentSeo, defaultProductSeoTemplate: e.target.value })}
                    className="rounded-xl h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="seo-cat-tpl" className="text-[11px] font-bold text-[var(--text-muted)]">
                    Default Category Title Template
                  </Label>
                  <Input
                    id="seo-cat-tpl"
                    disabled={!capabilities.canManageSettings}
                    value={currentSeo.defaultCategorySeoTemplate}
                    onChange={(e) => setSeo({ ...currentSeo, defaultCategorySeoTemplate: e.target.value })}
                    className="rounded-xl h-9 text-xs font-mono"
                  />
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <Label htmlFor="seo-prod-desc-tpl" className="text-[11px] font-bold text-[var(--text-muted)]">
                    Default Product Meta Description Template
                  </Label>
                  <Input
                    id="seo-prod-desc-tpl"
                    disabled={!capabilities.canManageSettings}
                    value={currentSeo.defaultProductDescTemplate}
                    onChange={(e) => setSeo({ ...currentSeo, defaultProductDescTemplate: e.target.value })}
                    className="rounded-xl h-9 text-xs font-mono"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
              <div className="flex items-center justify-between p-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
                <div>
                  <p className="text-xs font-bold text-[var(--text-primary)]">Allow Search Indexing</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Emit index directive on Shop routes</p>
                </div>
                <Switch
                  checked={currentSeo.allowIndexing}
                  disabled={!capabilities.canManageSettings}
                  onCheckedChange={(v) => setSeo({ ...currentSeo, allowIndexing: v })}
                />
              </div>
              <div className="flex items-center justify-between p-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
                <div>
                  <p className="text-xs font-bold text-[var(--text-primary)]">Allow Link Following</p>
                  <p className="text-[11px] text-[var(--text-muted)]">Emit follow directive for crawlers</p>
                </div>
                <Switch
                  checked={currentSeo.allowFollowing}
                  disabled={!capabilities.canManageSettings}
                  onCheckedChange={(v) => setSeo({ ...currentSeo, allowFollowing: v })}
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Live Google Search & Social Preview */}
        <div className="lg:col-span-5 space-y-4 min-w-0">
          <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
            <CardContent className="p-5 space-y-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-cyan-500" />
                Storefront Search Result Preview
              </p>
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)] p-4 space-y-1.5">
                <p className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 truncate">
                  {currentSeo.canonicalUrl}
                </p>
                <p className="text-base font-bold text-blue-700 dark:text-blue-400 leading-snug">
                  {currentSeo.shopSeoTitle}
                </p>
                <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
                  {currentSeo.metaDescription}
                </p>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                <span>Robots meta:</span>
                <Badge variant="outline" className="font-mono text-[10px]">
                  {currentSeo.allowIndexing ? 'index' : 'noindex'},{' '}
                  {currentSeo.allowFollowing ? 'follow' : 'nofollow'}
                </Badge>
              </div>
            </CardContent>
          </Card>

          <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden">
            <div className="p-4 border-b border-[var(--border-subtle)] bg-[var(--surface-secondary)]">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Social Share Card Preview ({currentSeo.twitterCardType})
              </p>
            </div>
            <div className="bg-[var(--surface-primary)]">
              <div className="aspect-[16/9] w-full bg-[var(--surface-secondary)] overflow-hidden border-b border-[var(--border-subtle)] flex items-center justify-center">
                <SafeImage
                  src={ogPreviewImage}
                  optimize={{ width: 800 }}
                  alt={currentSeo.ogTitle || 'Shop social preview'}
                  className="w-full h-full object-cover"
                  fallback={<Globe className="w-8 h-8 text-[var(--text-muted)] opacity-50" />}
                />
              </div>
              <div className="p-4 space-y-1">
                <p className="text-[10px] font-mono uppercase text-[var(--text-muted)]">
                  www.mobiletechnologystation.com.np
                </p>
                <p className="text-sm font-extrabold text-[var(--text-primary)] line-clamp-1">
                  {currentSeo.ogTitle || currentSeo.shopSeoTitle}
                </p>
                <p className="text-xs text-[var(--text-secondary)] line-clamp-2">
                  {currentSeo.ogDescription || currentSeo.metaDescription}
                </p>
              </div>
            </div>
          </Card>
        </div>
      </form>

      {/* Catalog Advisory SEO Audit */}
      <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden min-w-0">
        <div className="p-4 sm:p-5 border-b border-[var(--border-default)] bg-[var(--surface-secondary)] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)]">
              Product & Category SEO Readiness Audit (Advisory Only)
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Checks metadata completeness, focus keywords, image alt text, and AEO readiness — scores are advisory guidance only.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-56">
              <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
              <Input
                value={auditSearch}
                onChange={(e) => setAuditSearch(e.target.value)}
                placeholder="Filter items..."
                className="pl-8 h-9 rounded-xl text-xs"
              />
            </div>
            <select
              value={severityFilter}
              onChange={(e) => setSeverityFilter(e.target.value as any)}
              className="h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-semibold text-[var(--text-primary)]"
            >
              <option value="ALL">All Severities ({audit?.items?.length ?? 0})</option>
              <option value="HIGH">High Priority</option>
              <option value="MEDIUM">Needs Attention</option>
              <option value="INFO">Good Standing</option>
            </select>
          </div>
        </div>

        {filteredAuditItems.length === 0 ? (
          <div className="p-8">
            <EmptyState
              compact
              icon={CheckCircle2}
              title="No matching audit items"
              description="Adjust your search filter or add products to inspect their metadata diagnostics."
            />
          </div>
        ) : (
          <>
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-[var(--border-subtle)]">
              {filteredAuditItems.map((item) => (
                <div key={`${item.entityType}-${item.id}`} className="p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-[var(--text-primary)] break-words">
                        {item.entityName}
                      </p>
                      <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                        /shop/{item.slug}
                      </p>
                    </div>
                    <Badge
                      variant="outline"
                      className={cn(
                        'text-[10px] font-bold shrink-0',
                        item.severity === 'INFO'
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                          : item.severity === 'MEDIUM'
                          ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                          : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                      )}
                    >
                      {item.advisoryScore}/100 · Advisory
                    </Badge>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    {item.issues.length > 0 ? item.issues.join(' · ') : 'Metadata complete'}
                  </p>
                  <div className="flex items-center justify-end gap-2">
                    {item.entityType === 'PRODUCT' ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => navigate(`/dashboard/shop/products?edit=${encodeURIComponent(item.id)}&tab=seo`)}
                        className="h-8 text-xs font-bold rounded-xl gap-1 cursor-pointer"
                      >
                        Edit SEO <ExternalLink className="w-3 h-3" />
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => navigate('/dashboard/shop/categories')}
                        className="h-8 text-xs font-bold rounded-xl gap-1 cursor-pointer"
                      >
                        Categories <ExternalLink className="w-3 h-3" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Responsive Fixed Table (Zero horizontal scroll) */}
            <div className="hidden md:block w-full">
              <table className="w-full table-fixed text-left border-collapse">
                <colgroup>
                  <col className="w-[26%]" />
                  <col className="w-[10%]" />
                  <col className="w-[14%]" />
                  <col className="w-[36%]" />
                  <col className="w-[14%]" />
                </colgroup>
                <thead>
                  <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    <th className="py-3 px-4">Item & Slug</th>
                    <th className="py-3 px-2">Type</th>
                    <th className="py-3 px-2">Advisory Score</th>
                    <th className="py-3 px-2">Findings</th>
                    <th className="py-3 px-4 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                  {filteredAuditItems.map((item) => (
                    <tr key={`${item.entityType}-${item.id}`} className="hover:bg-[var(--surface-hover)]">
                      <td className="py-3 px-4 min-w-0">
                        <p className="font-bold text-[var(--text-primary)] truncate">{item.entityName}</p>
                        <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                          {item.entityType === 'PRODUCT' ? `/shop/${item.slug}` : `/shop?category=${item.slug}`}
                        </p>
                      </td>
                      <td className="py-3 px-2">
                        <Badge variant="outline" className="text-[10px] font-bold">
                          {item.entityType}
                        </Badge>
                      </td>
                      <td className="py-3 px-2">
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-[10px] font-bold rounded-md px-2 py-0.5 whitespace-nowrap',
                            item.severity === 'INFO'
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                              : item.severity === 'MEDIUM'
                              ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                              : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                          )}
                        >
                          {item.advisoryScore}/100 (Advisory)
                        </Badge>
                      </td>
                      <td className="py-3 px-2 min-w-0">
                        {item.issues.length === 0 ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-medium">
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                            Complete
                          </span>
                        ) : (
                          <span className="inline-flex items-start gap-1 text-[var(--text-secondary)] break-words">
                            <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                            <span>{item.issues.slice(0, 2).join('; ')}{item.issues.length > 2 ? ` (+${item.issues.length - 2} more)` : ''}</span>
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {item.entityType === 'PRODUCT' ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => navigate(`/dashboard/shop/products?edit=${encodeURIComponent(item.id)}&tab=seo`)}
                            className="h-8 px-2.5 text-[11px] font-bold rounded-xl gap-1 cursor-pointer"
                          >
                            Edit SEO
                            <ExternalLink className="w-3 h-3" />
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => navigate('/dashboard/shop/categories')}
                            className="h-8 px-2.5 text-[11px] font-bold rounded-xl gap-1 cursor-pointer"
                          >
                            Edit
                            <ExternalLink className="w-3 h-3" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
