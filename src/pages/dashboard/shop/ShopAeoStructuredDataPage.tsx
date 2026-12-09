import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { ShopAeoStructuredDataSkeleton } from '@/components/shop/ShopSkeletons';
import { ErrorState } from '@/components/common/ErrorState';
import { EmptyState } from '@/components/common/EmptyState';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { type ShopSeoAuditSummary, type ShopProductRecord } from '@/types/shop';
import {
  Braces,
  CheckCircle2,
  AlertCircle,
  Code2,
  ExternalLink,
  Copy,
  Check,
  Loader2,
  Play,
} from 'lucide-react';

interface AeoOverviewResponse {
  organizationJsonLd: Record<string, unknown>;
  websiteJsonLd: Record<string, unknown>;
  storefrontJsonLd: Record<string, unknown>[];
  sampleProduct: {
    id: string;
    name: string;
    slug: string;
    jsonLd: Record<string, unknown>[];
  } | null;
  audit: ShopSeoAuditSummary;
}

interface ValidationResult {
  valid: boolean;
  schemaTypes: string[];
  checks: Array<{ label: string; passed: boolean }>;
  advisory: { advisoryScore: number; issues: string[]; severity: string };
  schemas: Record<string, unknown>[];
}

export default function ShopAeoStructuredDataPage() {
  const navigate = useNavigate();

  const [data, setData] = useState<AeoOverviewResponse | null>(null);
  const [products, setProducts] = useState<ShopProductRecord[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [validation, setValidation] = useState<ValidationResult | null>(null);
  const [validating, setValidating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const runValidation = useCallback(async (productId: string) => {
    if (!productId) {
      setValidation(null);
      return;
    }
    setValidating(true);
    try {
      const res = await api.post<ValidationResult>('/shop/aeo/validate-jsonld', { productId });
      setValidation(res);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to validate product structured data.');
    } finally {
      setValidating(false);
    }
  }, []);

  const fetchAeo = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [aeoRes, prodsRes] = await Promise.all([
        api.get<AeoOverviewResponse>('/shop/aeo'),
        api.get<{ products: ShopProductRecord[] }>('/shop/products'),
      ]);
      setData(aeoRes);
      const list = prodsRes.products || [];
      setProducts(list);
      const initialId = selectedProductId || aeoRes.sampleProduct?.id || list[0]?.id || '';
      if (initialId) {
        setSelectedProductId(initialId);
        await runValidation(initialId);
      }
      setLastUpdated(new Date());
    } catch (err: any) {
      setError(err?.message || 'Failed to load AEO & Structured Data overview.');
    } finally {
      setLoading(false);
    }
  }, [runValidation, selectedProductId]);

  useEffect(() => {
    fetchAeo();
  }, []);

  useRealtimeSync(['product', 'shopsettings'], () => {
    fetchAeo(true);
  });

  const handleCopyJson = async (key: string, value: unknown) => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(value, null, 2));
      setCopiedKey(key);
      toast.success('JSON-LD copied to clipboard');
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      toast.error('Unable to copy JSON-LD');
    }
  };

  if (loading && !data) {
    return <ShopAeoStructuredDataSkeleton />;
  }

  if (error && !data) {
    return (
      <ErrorState
        title="Unable to load AEO & Structured Data"
        message={error}
        onRetry={() => fetchAeo()}
      />
    );
  }

  const audit = data?.audit;
  const productAuditItems = (audit?.items || []).filter((i) => i.entityType === 'PRODUCT');

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            AEO & Structured Data
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Inspect Schema.org JSON-LD blocks, Organization entity data, and Answer Engine Optimization readiness across products.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefreshButton
            onRefresh={() => fetchAeo(true)}
            lastUpdated={lastUpdated}
            size="sm"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate('/dashboard/shop/seo')}
            className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
          >
            Global SEO
            <ExternalLink className="w-3.5 h-3.5" />
          </Button>
        </div>
      </div>

      {/* AEO Coverage Summary */}
      <div className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 min-w-0">
        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
          <CardContent className="p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Direct Answer Summaries
            </p>
            <p className="text-2xl font-black text-[var(--text-primary)]">
              {audit?.productsWithAeoAnswer ?? 0} / {audit?.totalPublishedProducts ?? 0}
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">Published products with AEO answers</p>
          </CardContent>
        </Card>

        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
          <CardContent className="p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              FAQPage Rich Schema
            </p>
            <p className="text-2xl font-black text-[var(--text-primary)]">
              {audit?.productsWithFaqs ?? 0}
            </p>
            <p className="text-[11px] text-[var(--text-muted)]">Emitted strictly from authored FAQs</p>
          </CardContent>
        </Card>

        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
          <CardContent className="p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Core Entity Graphs
            </p>
            <p className="text-2xl font-black text-[var(--text-primary)]">Organization + WebSite</p>
            <p className="text-[11px] text-[var(--text-muted)]">Verified MTS Lab Kathmandu schema</p>
          </CardContent>
        </Card>

        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
          <CardContent className="p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
              Non-Transactional Guard
            </p>
            <p className="text-2xl font-black text-emerald-600 dark:text-emerald-400">Active</p>
            <p className="text-[11px] text-[var(--text-muted)]">No fabricated ratings or checkout claims</p>
          </CardContent>
        </Card>
      </div>

      {/* Interactive Product JSON-LD Inspector */}
      <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden min-w-0">
        <div className="p-4 sm:p-5 border-b border-[var(--border-default)] bg-[var(--surface-secondary)] flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm sm:text-base font-extrabold text-[var(--text-primary)] flex items-center gap-2">
              <Braces className="w-4 h-4 text-cyan-500" />
              Product JSON-LD & Schema Validator
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              Select any Shop product to validate generated BreadcrumbList, Product, Offer, and FAQPage schemas.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedProductId}
              onChange={(e) => {
                setSelectedProductId(e.target.value);
                runValidation(e.target.value);
              }}
              className="h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-semibold text-[var(--text-primary)] max-w-xs"
            >
              {products.length === 0 && <option value="">No products available</option>}
              {products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.status})
                </option>
              ))}
            </select>
            <Button
              type="button"
              variant="accent"
              size="sm"
              disabled={!selectedProductId || validating}
              onClick={() => runValidation(selectedProductId)}
              className="h-9 rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
            >
              {validating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              Validate Schema
            </Button>
          </div>
        </div>

        <CardContent className="p-5">
          {!validation ? (
            <EmptyState
              compact
              icon={Code2}
              title="Select a product to inspect JSON-LD"
              description="Add a Shop product first or pick an existing product from the selector above."
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-w-0">
              <div className="lg:col-span-5 space-y-4 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[var(--text-primary)]">
                    Structural Integrity Checks
                  </span>
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-[10px] font-bold',
                      validation.valid
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                        : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                    )}
                  >
                    {validation.valid ? 'All Structural Checks Passed' : 'Attention Required'}
                  </Badge>
                </div>

                <div className="space-y-2">
                  {validation.checks.map((chk, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] flex items-center gap-2 text-xs"
                    >
                      {chk.passed ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
                      )}
                      <span className="text-[var(--text-primary)] font-medium">{chk.label}</span>
                    </div>
                  ))}
                </div>

                <div className="p-3.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold text-[var(--text-primary)]">
                      Advisory Content Readiness
                    </span>
                    <Badge variant="outline" className="text-[10px] font-bold">
                      {validation.advisory.advisoryScore}/100 (Advisory Only)
                    </Badge>
                  </div>
                  {validation.advisory.issues.length === 0 ? (
                    <p className="text-[11px] text-emerald-700 dark:text-emerald-300">
                      Direct answer, FAQs, specs, and alt text are complete.
                    </p>
                  ) : (
                    <ul className="space-y-1 text-[11px] text-[var(--text-secondary)]">
                      {validation.advisory.issues.map((issue, i) => (
                        <li key={i}>• {issue}</li>
                      ))}
                    </ul>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/dashboard/shop/products?edit=${encodeURIComponent(selectedProductId)}&tab=seo`)}
                    className="h-8 rounded-xl text-xs font-bold gap-1 mt-1 cursor-pointer"
                  >
                    Edit Product AEO & FAQs
                    <ExternalLink className="w-3 h-3" />
                  </Button>
                </div>
              </div>

              <div className="lg:col-span-7 space-y-2 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-[var(--text-primary)]">
                    Generated JSON-LD Output ({validation.schemaTypes.join(', ')})
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => handleCopyJson('product', validation.schemas)}
                    className="h-7 px-2.5 rounded-lg text-[11px] font-bold gap-1 cursor-pointer"
                  >
                    {copiedKey === 'product' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    Copy JSON-LD
                  </Button>
                </div>
                <pre className="p-4 rounded-2xl border border-[var(--border-default)] bg-slate-950 text-cyan-200 text-[11px] font-mono overflow-x-auto max-h-96 leading-relaxed">
                  {JSON.stringify(validation.schemas, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Organization & WebSite Base Entities */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 min-w-0">
        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden min-w-0">
          <div className="p-4 border-b border-[var(--border-subtle)] bg-[var(--surface-secondary)] flex items-center justify-between">
            <span className="text-xs font-extrabold text-[var(--text-primary)]">
              Organization Schema (@id: #organization)
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleCopyJson('org', data?.organizationJsonLd)}
              className="h-7 px-2 text-[11px] font-bold gap-1 cursor-pointer"
            >
              {copiedKey === 'org' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              Copy
            </Button>
          </div>
          <CardContent className="p-4">
            <pre className="p-3.5 rounded-xl bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto max-h-64">
              {JSON.stringify(data?.organizationJsonLd, null, 2)}
            </pre>
          </CardContent>
        </Card>

        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden min-w-0">
          <div className="p-4 border-b border-[var(--border-subtle)] bg-[var(--surface-secondary)] flex items-center justify-between">
            <span className="text-xs font-extrabold text-[var(--text-primary)]">
              WebSite SearchAction Schema (@id: #website)
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleCopyJson('site', data?.websiteJsonLd)}
              className="h-7 px-2 text-[11px] font-bold gap-1 cursor-pointer"
            >
              {copiedKey === 'site' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
              Copy
            </Button>
          </div>
          <CardContent className="p-4">
            <pre className="p-3.5 rounded-xl bg-slate-950 text-slate-200 text-[11px] font-mono overflow-x-auto max-h-64">
              {JSON.stringify(data?.websiteJsonLd, null, 2)}
            </pre>
          </CardContent>
        </Card>
      </div>

      {/* Product AEO Coverage List */}
      {productAuditItems.length > 0 && (
        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden min-w-0">
          <div className="p-4 border-b border-[var(--border-default)] bg-[var(--surface-secondary)]">
            <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
              Published Catalog AEO Readiness
            </h3>
          </div>
          <div className="divide-y divide-[var(--border-subtle)]">
            {productAuditItems.slice(0, 12).map((item) => (
              <div
                key={item.id}
                className="p-3.5 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 min-w-0"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-[var(--text-primary)] truncate">{item.entityName}</p>
                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                    <Badge variant="outline" className="text-[10px]">
                      Direct Answer: {item.hasAeoAnswer ? 'Yes' : 'Missing'}
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      FAQs: {item.faqCount}
                    </Badge>
                    <Badge variant="outline" className="text-[10px]">
                      Specs: {item.specCount}
                    </Badge>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => navigate(`/dashboard/shop/products?edit=${encodeURIComponent(item.id)}&tab=seo`)}
                  className="h-8 px-3 rounded-xl text-xs font-bold gap-1 self-start sm:self-center shrink-0 cursor-pointer"
                >
                  Configure AEO
                  <ExternalLink className="w-3 h-3" />
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}
