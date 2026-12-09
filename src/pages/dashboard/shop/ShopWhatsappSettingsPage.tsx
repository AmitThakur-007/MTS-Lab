import React, { useState, useEffect, useCallback } from 'react';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { ShopWhatsappSettingsSkeleton } from '@/components/shop/ShopSkeletons';
import { ErrorState } from '@/components/common/ErrorState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Card, CardContent } from '@/components/ui/card';
import { toast } from 'sonner';
import {
  buildShopWhatsAppEnquiryPayload,
  DEFAULT_WHATSAPP_ENQUIRY_TEMPLATE,
  getShopCapabilitiesForRole,
  type ShopWhatsappSettingsConfig,
} from '@/types/shop';
import { MessageCircle, Save, Loader2, RotateCcw, ExternalLink } from 'lucide-react';

const TEMPLATE_TOKENS = [
  '{productName}',
  '{skuPart}',
  '{productUrl}',
  '{customNotePart}',
] as const;

export default function ShopWhatsappSettingsPage() {
  const { user } = useAuthStore();
  const capabilities = getShopCapabilitiesForRole(user?.role);

  const [config, setConfig] = useState<ShopWhatsappSettingsConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const fetchSettings = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ whatsapp: ShopWhatsappSettingsConfig }>('/shop/whatsapp-settings');
      setConfig(res.whatsapp);
      setLastUpdated(new Date());
    } catch (err: any) {
      setError(err?.message || 'Failed to load WhatsApp Enquiry Settings.');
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
    if (!config || !capabilities.canManageSettings) return;
    setSaving(true);
    try {
      const res = await api.put<{ whatsapp: ShopWhatsappSettingsConfig }>(
        '/shop/whatsapp-settings',
        config
      );
      setConfig(res.whatsapp);
      setLastUpdated(new Date());
      toast.success('WhatsApp Enquiry Settings updated.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save WhatsApp settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading && !config) {
    return <ShopWhatsappSettingsSkeleton />;
  }

  if (error && !config) {
    return (
      <ErrorState
        title="Unable to load WhatsApp Enquiry Settings"
        message={error}
        onRetry={() => fetchSettings()}
      />
    );
  }

  const current = config!;
  const samplePayload = buildShopWhatsAppEnquiryPayload({
    productName: 'iPhone 15 Pro OLED Original Display',
    productSlug: 'iphone-15-pro-oled-original-display',
    sku: 'MTS-DISP-IP15P',
    customEnquiryMessage: 'Confirm same-day fitting availability at New Road lab.',
    whatsappNumber: current.whatsappNumber,
    messageTemplate: current.defaultMessageTemplate,
  });

  const appendToken = (token: string) => {
    setConfig((prev) =>
      prev
        ? {
            ...prev,
            defaultMessageTemplate: `${prev.defaultMessageTemplate}${prev.defaultMessageTemplate.endsWith(' ') ? '' : ' '}${token}`,
          }
        : prev
    );
  };

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            WhatsApp Enquiry Settings
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Configure the MTS Lab WhatsApp destination number, button CTA wording, and pre-filled customer enquiry message template.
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
              form="shop-whatsapp-form"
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

      <form id="shop-whatsapp-form" onSubmit={handleSave} className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-w-0">
        <Card className="lg:col-span-7 mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
          <CardContent className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="wa-number" className="text-xs font-bold">
                  WhatsApp Destination Number (Digits + Country Code)
                </Label>
                <Input
                  id="wa-number"
                  disabled={!capabilities.canManageSettings}
                  value={current.whatsappNumber}
                  onChange={(e) => setConfig({ ...current, whatsappNumber: e.target.value })}
                  placeholder="9779869276668"
                  className="rounded-xl h-10 font-mono text-xs"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="wa-display" className="text-xs font-bold">
                  Formatted Display Phone
                </Label>
                <Input
                  id="wa-display"
                  disabled={!capabilities.canManageSettings}
                  value={current.displayPhone}
                  onChange={(e) => setConfig({ ...current, displayPhone: e.target.value })}
                  placeholder="+977 9869276668"
                  className="rounded-xl h-10"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="wa-cta-label" className="text-xs font-bold">
                  Primary Button CTA Label
                </Label>
                <Input
                  id="wa-cta-label"
                  disabled={!capabilities.canManageSettings}
                  value={current.ctaButtonLabel}
                  onChange={(e) => setConfig({ ...current, ctaButtonLabel: e.target.value })}
                  placeholder="Enquire on WhatsApp"
                  className="rounded-xl h-10"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="wa-template" className="text-xs font-bold">
                  Default WhatsApp Message Template
                </Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={!capabilities.canManageSettings}
                  onClick={() =>
                    setConfig({ ...current, defaultMessageTemplate: DEFAULT_WHATSAPP_ENQUIRY_TEMPLATE })
                  }
                  className="h-7 px-2 text-[11px] font-bold gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Reset Default
                </Button>
              </div>
              <Textarea
                id="wa-template"
                disabled={!capabilities.canManageSettings}
                value={current.defaultMessageTemplate}
                onChange={(e) => setConfig({ ...current, defaultMessageTemplate: e.target.value })}
                rows={4}
                className="rounded-xl text-xs resize-y font-mono"
              />
              <div className="flex flex-wrap items-center gap-1.5 pt-1">
                <span className="text-[11px] text-[var(--text-muted)]">Insert token:</span>
                {TEMPLATE_TOKENS.map((tok) => (
                  <button
                    key={tok}
                    type="button"
                    disabled={!capabilities.canManageSettings}
                    onClick={() => appendToken(tok)}
                    className="px-2 py-0.5 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] hover:bg-[var(--surface-hover)] text-[11px] font-mono text-cyan-600 dark:text-cyan-400 cursor-pointer"
                  >
                    {tok}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wa-intro" className="text-xs font-bold">
                Product Enquiry Supporting Note
              </Label>
              <Input
                id="wa-intro"
                disabled={!capabilities.canManageSettings}
                value={current.enquiryIntroText}
                onChange={(e) => setConfig({ ...current, enquiryIntroText: e.target.value })}
                className="rounded-xl h-10 text-xs"
              />
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
              <div>
                <p className="text-xs font-bold text-[var(--text-primary)]">
                  Track WhatsApp Enquiry Initiations
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  Records product enquiry clicks to the internal Product Enquiries inbox before opening WhatsApp.
                </p>
              </div>
              <Switch
                checked={current.enableInitiationTracking}
                disabled={!capabilities.canManageSettings}
                onCheckedChange={(v) => setConfig({ ...current, enableInitiationTracking: v })}
              />
            </div>
          </CardContent>
        </Card>

        {/* Live WhatsApp Message & CTA Preview */}
        <Card className="lg:col-span-5 mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
          <CardContent className="p-5 space-y-4">
            <div className="flex items-center gap-2 text-xs font-extrabold text-[var(--text-primary)]">
              <MessageCircle className="w-4 h-4 text-emerald-500" />
              Live Customer Message Preview
            </div>

            <div className="rounded-2xl border border-emerald-500/30 bg-emerald-950/90 text-emerald-50 p-4 space-y-3">
              <div className="flex items-center justify-between text-[11px] text-emerald-300 font-semibold">
                <span>To: {current.displayPhone || current.whatsappNumber}</span>
                <span>WhatsApp Showcase</span>
              </div>
              <p className="text-xs leading-relaxed whitespace-pre-wrap break-words bg-emerald-900/60 border border-emerald-700/40 rounded-xl p-3">
                {samplePayload.message}
              </p>
              <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 text-xs font-extrabold">
                  <MessageCircle className="w-4 h-4" />
                  {current.ctaButtonLabel || 'Enquire on WhatsApp'}
                </span>
                <a
                  href={samplePayload.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[11px] text-emerald-300 hover:text-emerald-200 inline-flex items-center gap-1 underline"
                >
                  Test wa.me Link <ExternalLink className="w-3 h-3" />
                </a>
              </div>
            </div>

            <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">
              {current.enquiryIntroText}
            </p>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}
