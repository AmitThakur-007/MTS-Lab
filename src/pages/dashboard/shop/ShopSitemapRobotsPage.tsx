import React, { useState, useEffect, useCallback } from 'react';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { ShopSitemapRobotsSkeleton } from '@/components/shop/ShopSkeletons';
import { ErrorState } from '@/components/common/ErrorState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { getShopCapabilitiesForRole, type ShopRobotsConfig } from '@/types/shop';
import {
  FileCode2,
  RefreshCw,
  Save,
  Loader2,
  Lock,
  ExternalLink,
  Copy,
  Check,
  ShieldCheck,
} from 'lucide-react';

interface SitemapPreviewData {
  xml: string;
  totalUrls: number;
  productCount: number;
  categoryCount: number;
  serviceCount: number;
  staticCount: number;
  paginated: boolean;
  pageCount: number;
  generatedAt: string;
}

interface RobotsData {
  content: string;
  config: ShopRobotsConfig;
  lockedRules: string[];
}

export default function ShopSitemapRobotsPage() {
  const { user } = useAuthStore();
  const capabilities = getShopCapabilitiesForRole(user?.role);

  const [sitemap, setSitemap] = useState<SitemapPreviewData | null>(null);
  const [robots, setRobots] = useState<RobotsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingSitemap, setRefreshingSitemap] = useState(false);
  const [savingRobots, setSavingRobots] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [copiedType, setCopiedType] = useState<'sitemap' | 'robots' | null>(null);

  const fetchAll = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const [sitemapRes, robotsRes] = await Promise.all([
        api.get<SitemapPreviewData>('/shop/sitemap-preview'),
        api.get<RobotsData>('/shop/robots'),
      ]);
      setSitemap(sitemapRes);
      setRobots(robotsRes);
      setLastUpdated(new Date());
    } catch (err: any) {
      setError(err?.message || 'Failed to load Sitemap & Robots.txt management.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useRealtimeSync(['shopsettings', 'product', 'shopcategory'], () => {
    fetchAll(true);
  });

  const handleRefreshSitemap = async () => {
    if (!capabilities.canManageSettings) return;
    setRefreshingSitemap(true);
    try {
      const res = await api.post<SitemapPreviewData>('/shop/sitemap/refresh', {});
      setSitemap(res);
      setLastUpdated(new Date());
      toast.success(`Sitemap regenerated (${res.totalUrls} indexed URLs)`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to regenerate sitemap.');
    } finally {
      setRefreshingSitemap(false);
    }
  };

  const handleSaveRobots = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!robots || !capabilities.canManageSettings) return;
    setSavingRobots(true);
    try {
      const res = await api.put<RobotsData>('/shop/robots', robots.config);
      setRobots(res);
      setLastUpdated(new Date());
      toast.success('robots.txt directives updated.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update robots.txt.');
    } finally {
      setSavingRobots(false);
    }
  };

  const handleCopy = async (kind: 'sitemap' | 'robots', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedType(kind);
      toast.success(`Copied ${kind === 'sitemap' ? 'sitemap XML' : 'robots.txt'} to clipboard`);
      setTimeout(() => setCopiedType(null), 1800);
    } catch {
      toast.error('Copy failed');
    }
  };

  if (loading && !sitemap && !robots) {
    return <ShopSitemapRobotsSkeleton />;
  }

  if (error && !sitemap && !robots) {
    return (
      <ErrorState
        title="Unable to load Sitemap & Robots.txt"
        message={error}
        onRetry={() => fetchAll()}
      />
    );
  }

  const robotConfig = robots?.config;

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            Sitemap & Robots.txt
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Live dynamic XML sitemap inspection, cache invalidation, and crawler directive management with locked internal security rules.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefreshButton
            onRefresh={() => fetchAll(true)}
            lastUpdated={lastUpdated}
            size="sm"
          />
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] hover:bg-[var(--surface-hover)] text-xs font-bold text-[var(--text-primary)]"
          >
            /sitemap.xml
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
          <a
            href="/robots.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] hover:bg-[var(--surface-hover)] text-xs font-bold text-[var(--text-primary)]"
          >
            /robots.txt
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        </div>
      </div>

      {/* Sitemap URL Metrics */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 min-w-0">
        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
          <CardContent className="p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Total Sitemap URLs</p>
            <p className="text-2xl font-black text-[var(--text-primary)]">{sitemap?.totalUrls ?? 0}</p>
          </CardContent>
        </Card>
        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
          <CardContent className="p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Shop Products</p>
            <p className="text-2xl font-black text-cyan-600 dark:text-cyan-400">{sitemap?.productCount ?? 0}</p>
          </CardContent>
        </Card>
        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
          <CardContent className="p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Active Categories</p>
            <p className="text-2xl font-black text-[var(--text-primary)]">{sitemap?.categoryCount ?? 0}</p>
          </CardContent>
        </Card>
        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
          <CardContent className="p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Repair Services</p>
            <p className="text-2xl font-black text-[var(--text-primary)]">{sitemap?.serviceCount ?? 0}</p>
          </CardContent>
        </Card>
        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] col-span-2 lg:col-span-1">
          <CardContent className="p-4 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">Static Pages</p>
            <p className="text-2xl font-black text-[var(--text-primary)]">{sitemap?.staticCount ?? 0}</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 min-w-0">
        {/* Dynamic Sitemap Preview & Controls */}
        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden min-w-0">
          <div className="p-4 border-b border-[var(--border-default)] bg-[var(--surface-secondary)] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-[var(--text-primary)] flex items-center gap-2">
                <FileCode2 className="w-4 h-4 text-cyan-500" />
                Live Dynamic Sitemap XML
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Automatically excludes DRAFT, UNPUBLISHED, ARCHIVED, and noIndex products.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleCopy('sitemap', sitemap?.xml || '')}
                className="h-8 px-2.5 rounded-xl text-xs font-bold gap-1 cursor-pointer"
              >
                {copiedType === 'sitemap' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                Copy XML
              </Button>
              {capabilities.canManageSettings && (
                <Button
                  type="button"
                  variant="accent"
                  size="sm"
                  disabled={refreshingSitemap}
                  onClick={handleRefreshSitemap}
                  className="h-8 px-3 rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
                >
                  {refreshingSitemap ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3.5 h-3.5" />
                  )}
                  Regenerate
                </Button>
              )}
            </div>
          </div>

          <CardContent className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-muted)]">
              <span>
                Last generated:{' '}
                {sitemap?.generatedAt
                  ? format(new Date(sitemap.generatedAt), 'dd MMM yyyy, HH:mm:ss')
                  : '—'}
              </span>
              <Badge variant="outline" className="text-[10px]">
                {sitemap?.paginated ? `SitemapIndex (${sitemap.pageCount} shards)` : 'Single XML Sitemap'}
              </Badge>
            </div>
            <pre className="p-3.5 rounded-2xl bg-slate-950 text-cyan-200 text-[11px] font-mono overflow-x-auto max-h-[420px] leading-relaxed">
              {sitemap?.xml || ''}
            </pre>
          </CardContent>
        </Card>

        {/* Robots.txt Editor */}
        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden min-w-0">
          <div className="p-4 border-b border-[var(--border-default)] bg-[var(--surface-secondary)] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-extrabold text-[var(--text-primary)] flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-500" />
                Robots.txt Configuration
              </h3>
              <p className="text-[11px] text-[var(--text-muted)]">
                Internal admin, dashboard, and API paths remain locked as Disallow for security.
              </p>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => handleCopy('robots', robots?.content || '')}
              className="h-8 px-2.5 rounded-xl text-xs font-bold gap-1 cursor-pointer"
            >
              {copiedType === 'robots' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              Copy
            </Button>
          </div>

          <CardContent className="p-4">
            {robotConfig && (
              <form onSubmit={handleSaveRobots} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="flex items-center justify-between p-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
                    <div>
                      <p className="text-xs font-bold text-[var(--text-primary)]">Allow Public /shop</p>
                      <p className="text-[11px] text-[var(--text-muted)]">Permit crawling storefront</p>
                    </div>
                    <Switch
                      checked={robotConfig.allowPublicShop}
                      disabled={!capabilities.canManageSettings}
                      onCheckedChange={(v) =>
                        setRobots((prev) =>
                          prev ? { ...prev, config: { ...prev.config, allowPublicShop: v } } : prev
                        )
                      }
                    />
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
                    <div>
                      <p className="text-xs font-bold text-[var(--text-primary)]">Allow Public /services</p>
                      <p className="text-[11px] text-[var(--text-muted)]">Permit crawling repair tariffs</p>
                    </div>
                    <Switch
                      checked={robotConfig.allowPublicServices}
                      disabled={!capabilities.canManageSettings}
                      onCheckedChange={(v) =>
                        setRobots((prev) =>
                          prev ? { ...prev, config: { ...prev.config, allowPublicServices: v } } : prev
                        )
                      }
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="robots-crawl-delay" className="text-xs font-bold">
                    Crawl Delay (Seconds, Optional)
                  </Label>
                  <Input
                    id="robots-crawl-delay"
                    type="number"
                    min="0"
                    max="60"
                    disabled={!capabilities.canManageSettings}
                    value={robotConfig.crawlDelaySeconds ?? ''}
                    onChange={(e) =>
                      setRobots((prev) =>
                        prev
                          ? {
                              ...prev,
                              config: {
                                ...prev.config,
                                crawlDelaySeconds: e.target.value ? Number(e.target.value) : null,
                              },
                            }
                          : prev
                      )
                    }
                    placeholder="Leave blank for default crawler speed"
                    className="rounded-xl h-9 text-xs max-w-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="robots-custom" className="text-xs font-bold">
                    Additional Crawler Directives (Optional)
                  </Label>
                  <Textarea
                    id="robots-custom"
                    disabled={!capabilities.canManageSettings}
                    value={robotConfig.customDirectives || ''}
                    onChange={(e) =>
                      setRobots((prev) =>
                        prev ? { ...prev, config: { ...prev.config, customDirectives: e.target.value } } : prev
                      )
                    }
                    placeholder="e.g. Disallow: /shop?*sort="
                    rows={3}
                    className="rounded-xl font-mono text-xs resize-y"
                  />
                </div>

                <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 space-y-2">
                  <p className="text-[11px] font-bold text-[var(--text-primary)] flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-amber-500" />
                    Locked System Security Rules (Always Enforced)
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {(robots?.lockedRules || []).map((rule) => (
                      <Badge key={rule} variant="outline" className="font-mono text-[10px]">
                        {rule}
                      </Badge>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold text-[var(--text-muted)]">Rendered /robots.txt Preview</p>
                  <pre className="p-3 rounded-xl bg-slate-950 text-emerald-300 text-[11px] font-mono overflow-x-auto max-h-44">
                    {robots?.content || ''}
                  </pre>
                </div>

                {capabilities.canManageSettings && (
                  <div className="flex justify-end">
                    <Button
                      type="submit"
                      variant="accent"
                      size="sm"
                      disabled={savingRobots}
                      className="h-9 px-4 rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
                    >
                      {savingRobots ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      Save Robots.txt
                    </Button>
                  </div>
                )}
              </form>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
