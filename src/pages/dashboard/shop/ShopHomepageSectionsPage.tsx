import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { ShopHomepageSectionsSkeleton } from '@/components/shop/ShopSkeletons';
import { ErrorState } from '@/components/common/ErrorState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import {
  getShopCapabilitiesForRole,
  type ShopHomepageSectionConfig,
  type ShopHomepageSectionKey,
} from '@/types/shop';
import {
  ArrowUp,
  ArrowDown,
  Save,
  Eye,
  LayoutTemplate,
  Loader2,
  ShieldCheck,
  RotateCcw,
} from 'lucide-react';

const SECTION_DESCRIPTIONS: Record<ShopHomepageSectionKey, string> = {
  HERO_BANNER: 'Full-width hero showcase carousel displaying active SHOP_HERO banners.',
  CATEGORIES_STRIP: 'Horizontal & grid strip of active Shop categories with product counts.',
  PROMO_BANNER: 'Mid-page promotional banners configured in Banner Management (SHOP_PROMO).',
  FEATURED_PRODUCTS: 'Curated spotlight products marked as Featured in Product Management.',
  CATALOG_GRID: 'Main searchable, filterable product showcase & WhatsApp enquiry catalog.',
  LAB_GUARANTEE: 'MTS Lab Kathmandu authentic lab credentials & direct contact showcase block.',
};

export default function ShopHomepageSectionsPage() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const capabilities = getShopCapabilitiesForRole(user?.role);

  const [sections, setSections] = useState<ShopHomepageSectionConfig[]>([]);
  const [originalSnapshot, setOriginalSnapshot] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [updatedByName, setUpdatedByName] = useState<string | null>(null);

  const fetchSections = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await api.get<{
        homepageSections: ShopHomepageSectionConfig[];
        updatedAt?: string;
        updatedByName?: string | null;
      }>('/shop/homepage-sections');
      const sorted = [...(res.homepageSections || [])].sort(
        (a, b) => a.displayOrder - b.displayOrder
      );
      setSections(sorted);
      setOriginalSnapshot(JSON.stringify(sorted));
      setUpdatedByName(res.updatedByName || null);
      setLastUpdated(new Date());
    } catch (err: any) {
      setError(err?.message || 'Failed to load homepage sections configuration.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSections();
  }, [fetchSections]);

  useRealtimeSync(['shopsettings'], () => {
    fetchSections(true);
  });

  const hasUnsavedChanges = JSON.stringify(sections) !== originalSnapshot;

  const moveSection = (index: number, direction: -1 | 1) => {
    if (!capabilities.canManageSettings) return;
    const target = index + direction;
    if (target < 0 || target >= sections.length) return;
    const copy = [...sections];
    const [moved] = copy.splice(index, 1);
    copy.splice(target, 0, moved);
    setSections(copy.map((item, idx) => ({ ...item, displayOrder: idx + 1 })));
  };

  const updateSectionField = (
    key: ShopHomepageSectionKey,
    patch: Partial<ShopHomepageSectionConfig>
  ) => {
    if (!capabilities.canManageSettings) return;
    setSections((prev) =>
      prev.map((sec) => (sec.key === key ? { ...sec, ...patch } : sec))
    );
  };

  const handleSave = async () => {
    if (!capabilities.canManageSettings) return;
    setSaving(true);
    try {
      const ordered = sections.map((s, idx) => ({
        ...s,
        displayOrder: idx + 1,
      }));
      const res = await api.put<{
        homepageSections: ShopHomepageSectionConfig[];
        updatedByName?: string | null;
      }>('/shop/homepage-sections', { homepageSections: ordered });
      const next = [...(res.homepageSections || ordered)].sort(
        (a, b) => a.displayOrder - b.displayOrder
      );
      setSections(next);
      setOriginalSnapshot(JSON.stringify(next));
      setUpdatedByName(res.updatedByName || null);
      setLastUpdated(new Date());
      toast.success('Homepage sections layout updated.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save homepage sections.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    if (!originalSnapshot) return;
    try {
      setSections(JSON.parse(originalSnapshot));
    } catch {
      fetchSections(true);
    }
  };

  if (loading && sections.length === 0) {
    return <ShopHomepageSectionsSkeleton />;
  }

  if (error && sections.length === 0) {
    return (
      <ErrorState
        title="Unable to load Homepage Sections"
        message={error}
        onRetry={() => fetchSections()}
      />
    );
  }

  const enabledCount = sections.filter((s) => s.enabled).length;

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            Homepage Sections
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Control section visibility, headings, and display sequence on the public MTS Lab Shop storefront.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefreshButton
            onRefresh={() => fetchSections(true)}
            lastUpdated={lastUpdated}
            size="sm"
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => navigate('/dashboard/shop/preview')}
            className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            Storefront Preview
          </Button>
          {capabilities.canManageSettings && hasUnsavedChanges && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleReset}
              disabled={saving}
              className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Revert
            </Button>
          )}
          {capabilities.canManageSettings && (
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={handleSave}
              disabled={saving || !hasUnsavedChanges}
              className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
            >
              {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              {saving ? 'Saving...' : 'Save Layout'}
            </Button>
          )}
        </div>
      </div>

      {/* Summary & Permission Notice */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-4 py-3">
        <div className="flex items-center gap-2.5 text-xs text-[var(--text-secondary)]">
          <LayoutTemplate className="w-4 h-4 text-cyan-500 shrink-0" />
          <span>
            <strong className="text-[var(--text-primary)]">{enabledCount}</strong> of{' '}
            <strong className="text-[var(--text-primary)]">{sections.length}</strong> storefront sections active
            {updatedByName ? ` · Last saved by ${updatedByName}` : ''}
          </span>
        </div>
        {!capabilities.canManageSettings && (
          <Badge variant="outline" className="text-[11px] font-bold gap-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            Read-only for Receptionist · Admin required to publish changes
          </Badge>
        )}
      </div>

      {/* Section Cards */}
      <div className="space-y-3">
        {sections.map((section, idx) => (
          <Card
            key={section.key}
            className={cn(
              'mts-surface-card rounded-2xl border bg-[var(--surface-primary)] transition-colors',
              section.enabled
                ? 'border-[var(--border-default)]'
                : 'border-[var(--border-subtle)] opacity-75'
            )}
          >
            <CardContent className="p-4 sm:p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] flex items-center justify-center text-xs font-black text-[var(--text-primary)] shrink-0">
                    #{idx + 1}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-extrabold text-[var(--text-primary)]">
                        {section.title || section.key}
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] font-bold rounded-md px-2 py-0.5',
                          section.enabled
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                            : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                        )}
                      >
                        {section.enabled ? 'Visible' : 'Hidden'}
                      </Badge>
                      <span className="text-[10px] font-mono text-[var(--text-muted)]">
                        {section.key}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5">
                      {SECTION_DESCRIPTIONS[section.key]}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <Tooltip content="Move Section Up" side="top">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={!capabilities.canManageSettings || idx === 0}
                      onClick={() => moveSection(idx, -1)}
                      aria-label={`Move ${section.title} up`}
                      className="h-8 w-8 rounded-xl cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </Button>
                  </Tooltip>
                  <Tooltip content="Move Section Down" side="top">
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      disabled={!capabilities.canManageSettings || idx === sections.length - 1}
                      onClick={() => moveSection(idx, 1)}
                      aria-label={`Move ${section.title} down`}
                      className="h-8 w-8 rounded-xl cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </Button>
                  </Tooltip>
                  <div className="pl-2 flex items-center gap-2">
                    <Switch
                      checked={section.enabled}
                      disabled={!capabilities.canManageSettings}
                      onCheckedChange={(checked) => updateSectionField(section.key, { enabled: checked })}
                      aria-label={`Toggle ${section.title}`}
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-[var(--border-subtle)]">
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[var(--text-muted)]">
                    Section Display Heading
                  </label>
                  <Input
                    value={section.title}
                    disabled={!capabilities.canManageSettings}
                    onChange={(e) => updateSectionField(section.key, { title: e.target.value })}
                    placeholder="Section heading"
                    className="h-9 rounded-xl text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-[var(--text-muted)]">
                    Section Subtitle / Description
                  </label>
                  <Input
                    value={section.subtitle || ''}
                    disabled={!capabilities.canManageSettings}
                    onChange={(e) => updateSectionField(section.key, { subtitle: e.target.value })}
                    placeholder="Optional concise supporting subtitle"
                    className="h-9 rounded-xl text-xs"
                  />
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </div>
  );
}
