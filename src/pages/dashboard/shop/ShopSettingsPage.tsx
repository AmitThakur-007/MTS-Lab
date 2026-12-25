import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { ShopSettingsSkeleton } from '@/components/shop/ShopSkeletons';
import { ErrorState } from '@/components/common/ErrorState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { toast } from 'sonner';
import { getShopCapabilitiesForRole, type ShopStoreSettingsConfig } from '@/types/shop';
import {
  Store,
  Save,
  Loader2,
  ShieldCheck,
  ArrowRight,
  Globe,
  FileCode2,
  MessageCircle,
  LayoutTemplate,
} from 'lucide-react';

export default function ShopSettingsPage() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const capabilities = getShopCapabilitiesForRole(user?.role);

  const [store, setStore] = useState<ShopStoreSettingsConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchSettings = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ store: ShopStoreSettingsConfig }>('/shop/settings');
      setStore(res.store);
      setLastUpdated(new Date());
    } catch (err: any) {
      setError(err?.message || 'Failed to load Global Shop Settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  useRealtimeSync(['shopsettings'], () => {
    fetchSettings(true);
  });

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!store || !capabilities.canManageSettings) return;
    setSaving(true);
    try {
      const res = await api.put<{ store: ShopStoreSettingsConfig }>('/shop/settings', {
        ...store,
        defaultProductsPerPage: Math.max(4, Math.min(48, Number(store.defaultProductsPerPage) || 12)),
      });
      setStore(res.store);
      setLastUpdated(new Date());
      toast.success('Global Shop Settings saved.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save Shop Settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !store) {
    return <ShopSettingsSkeleton />;
  }

  if (error && !store) {
    return (
      <ErrorState
        title="Unable to load Global Shop Settings"
        message={error}
        onRetry={() => fetchSettings()}
      />
    );
  }

  const current = store!;

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            Shop Settings
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Storefront identity, showcase pagination defaults, and non-transactional enquiry configuration.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefreshButton
            onRefresh={() => fetchSettings(true)}
            lastUpdated={lastUpdated}
            size="sm"
          />
          {capabilities.canManageSettings && (
            <Button
              type="submit"
              form="shop-global-settings-form"
              variant="accent"
              size="sm"
              disabled={saving}
              className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {saving ? 'Saving...' : 'Save Settings'}
            </Button>
          )}
        </div>
      </div>

      {/* Non-Transactional Policy Banner */}
      <div className="rounded-2xl border border-[var(--info)]/50 bg-cyan-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-[var(--text-primary)]">
          <ShieldCheck className="w-4 h-4 text-[var(--info)] shrink-0" />
          <span>
            <strong>Showcase & WhatsApp Enquiry Platform:</strong> Shopping cart, checkout, and online payments are permanently disabled by system architecture.
          </span>
        </div>
        <Badge variant="outline" className="text-[10px] font-bold">
          Enquiry-Only Mode Locked
        </Badge>
      </div>

      <form id="shop-global-settings-form" onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-2 gap-5 min-w-0">
        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
          <CardContent className="p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-[var(--text-primary)] flex items-center gap-2 pb-2 border-b border-[var(--border-subtle)]">
              <Store className="w-4 h-4 text-[var(--info)]" />
              Storefront Identity & Lab Details
            </h3>

            <div className="space-y-1.5">
              <Label htmlFor="store-title" className="text-xs font-bold">
                Storefront Display Title
              </Label>
              <Input
                id="store-title"
                disabled={!capabilities.canManageSettings}
                value={current.storefrontTitle}
                onChange={(e) => setStore({ ...current, storefrontTitle: e.target.value })}
                className="rounded-xl h-10"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="store-tagline" className="text-xs font-bold">
                Storefront Tagline
              </Label>
              <Input
                id="store-tagline"
                disabled={!capabilities.canManageSettings}
                value={current.storefrontTagline}
                onChange={(e) => setStore({ ...current, storefrontTagline: e.target.value })}
                className="rounded-xl h-10"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="store-notice" className="text-xs font-bold">
                Public Enquiry-Only Notice
              </Label>
              <Input
                id="store-notice"
                disabled={!capabilities.canManageSettings}
                value={current.enquiryOnlyNotice}
                onChange={(e) => setStore({ ...current, enquiryOnlyNotice: e.target.value })}
                className="rounded-xl h-10"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="store-addr" className="text-xs font-bold">
                  Lab Address Line
                </Label>
                <Input
                  id="store-addr"
                  disabled={!capabilities.canManageSettings}
                  value={current.labAddressLine}
                  onChange={(e) => setStore({ ...current, labAddressLine: e.target.value })}
                  className="rounded-xl h-10 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="store-hours" className="text-xs font-bold">
                  Lab Operating Hours
                </Label>
                <Input
                  id="store-hours"
                  disabled={!capabilities.canManageSettings}
                  value={current.labHoursSummary}
                  onChange={(e) => setStore({ ...current, labHoursSummary: e.target.value })}
                  className="rounded-xl h-10 text-xs"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
          <CardContent className="p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-[var(--text-primary)] pb-2 border-b border-[var(--border-subtle)]">
              Catalog & Display Defaults
            </h3>

            <div className="space-y-1.5">
              <Label htmlFor="store-per-page" className="text-xs font-bold">
                Default Products Per Page (4 – 48)
              </Label>
              <Input
                id="store-per-page"
                type="number"
                min={4}
                max={48}
                disabled={!capabilities.canManageSettings}
                value={current.defaultProductsPerPage}
                onChange={(e) =>
                  setStore({
                    ...current,
                    defaultProductsPerPage: Number(e.target.value) || 12,
                  })
                }
                className="rounded-xl h-10 max-w-xs"
              />
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
              <div>
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Show Public Price by Default on New Products
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Staff can still toggle price visibility per product.
                </p>
              </div>
              <Switch
                checked={current.defaultShowPublicPrice}
                disabled={!capabilities.canManageSettings}
                onCheckedChange={(v) => setStore({ ...current, defaultShowPublicPrice: v })}
              />
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
              <div>
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Display Out-of-Stock Products in Public Catalog
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  When disabled, OUT_OF_STOCK products are hidden from the storefront browse grid.
                </p>
              </div>
              <Switch
                checked={current.showOutOfStockInCatalog}
                disabled={!capabilities.canManageSettings}
                onCheckedChange={(v) => setStore({ ...current, showOutOfStockInCatalog: v })}
              />
            </div>

            {/* Quick Links to Related Config Modules */}
            <div className="pt-2 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                Connected Store Configuration Modules
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  { label: 'Homepage Sections', path: '/dashboard/shop/homepage-sections', icon: LayoutTemplate },
                  { label: 'SEO Management', path: '/dashboard/shop/seo', icon: Globe },
                  { label: 'Sitemap & Robots.txt', path: '/dashboard/shop/sitemap', icon: FileCode2 },
                  { label: 'WhatsApp Settings', path: '/dashboard/shop/whatsapp', icon: MessageCircle },
                ].map((link) => {
                  const Icon = link.icon;
                  return (
                    <button
                      key={link.path}
                      type="button"
                      onClick={() => navigate(link.path)}
                      className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-xs font-bold text-[var(--text-primary)] cursor-pointer"
                    >
                      <span className="flex items-center gap-2 truncate">
                        <Icon className="w-3.5 h-3.5 text-[var(--info)] shrink-0" />
                        {link.label}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                    </button>
                  );
                })}
              </div>
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
