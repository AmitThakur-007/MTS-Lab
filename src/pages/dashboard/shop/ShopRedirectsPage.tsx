import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { ShopRedirectsListSkeleton } from '@/components/shop/ShopSkeletons';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { DestructiveConfirmDialog } from '@/components/common/DestructiveConfirmDialog';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Card } from '@/components/ui/card';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { getShopCapabilitiesForRole, type ShopRedirectRecord } from '@/types/shop';
import {
  ArrowRightLeft,
  Plus,
  Search,
  Edit,
  Trash2,
  Loader2,
  Power,
  ArrowRight,
} from 'lucide-react';

export default function ShopRedirectsPage() {
  const { user } = useAuthStore();
  const capabilities = getShopCapabilitiesForRole(user?.role);

  const [redirects, setRedirects] = useState<ShopRedirectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [modeFilter, setModeFilter] = useState<'ALL' | 'AUTO' | 'MANUAL'>('ALL');

  // Create/Edit Dialog
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<ShopRedirectRecord | null>(null);
  const [sourcePath, setSourcePath] = useState('/shop/');
  const [targetPath, setTargetPath] = useState('/shop/');
  const [statusCode, setStatusCode] = useState<301 | 302>(301);
  const [isActive, setIsActive] = useState(true);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<ShopRedirectRecord | null>(null);

  const fetchRedirects = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ redirects: ShopRedirectRecord[] }>('/shop/redirects');
      setRedirects(res.redirects || []);
      setLastUpdated(new Date());
    } catch (err: any) {
      setError(err?.message || 'Failed to load URL redirects.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchRedirects();
  }, [fetchRedirects]);

  useRealtimeSync(['shopredirect'], () => {
    fetchRedirects(true);
  });

  const filteredRedirects = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return redirects.filter((r) => {
      if (modeFilter === 'AUTO' && !r.isAuto) return false;
      if (modeFilter === 'MANUAL' && r.isAuto) return false;
      if (q) {
        const hay = `${r.sourcePath} ${r.targetPath} ${r.notes || ''} ${r.entityType}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [redirects, searchTerm, modeFilter]);

  const openCreateDialog = () => {
    setEditingRule(null);
    setSourcePath('/shop/');
    setTargetPath('/shop/');
    setStatusCode(301);
    setIsActive(true);
    setNotes('');
    setDialogOpen(true);
  };

  const openEditDialog = (rule: ShopRedirectRecord) => {
    setEditingRule(rule);
    setSourcePath(rule.sourcePath);
    setTargetPath(rule.targetPath);
    setStatusCode(rule.statusCode === 302 ? 302 : 301);
    setIsActive(rule.isActive);
    setNotes(rule.notes || '');
    setDialogOpen(true);
  };

  const handleSaveRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!capabilities.canManageSettings) return;
    setSaving(true);
    try {
      const payload = {
        sourcePath: sourcePath.trim(),
        targetPath: targetPath.trim(),
        statusCode,
        isActive,
        notes: notes.trim() || null,
      };
      if (editingRule) {
        await api.put(`/shop/redirects/${editingRule.id}`, payload);
        toast.success('Redirect rule updated.');
      } else {
        await api.post('/shop/redirects', payload);
        toast.success('Redirect rule created.');
      }
      setDialogOpen(false);
      await fetchRedirects(true);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save redirect rule.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (rule: ShopRedirectRecord) => {
    if (!capabilities.canManageSettings) return;
    try {
      await api.put(`/shop/redirects/${rule.id}`, { isActive: !rule.isActive });
      toast.success(rule.isActive ? 'Redirect paused' : 'Redirect activated');
      await fetchRedirects(true);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to toggle redirect.');
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    await api.delete(`/shop/redirects/${deleteTarget.id}`);
    toast.success(`Removed redirect ${deleteTarget.sourcePath}`);
    await fetchRedirects(true);
  };

  return (
    <div className="space-y-6 min-w-0">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            URL & Redirect Management
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Manage 301/302 Shop redirects and inspect automatic slug-change redirects with loop prevention.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefreshButton
            onRefresh={() => fetchRedirects(true)}
            lastUpdated={lastUpdated}
            size="sm"
          />
          {capabilities.canManageSettings && (
            <Button
              type="button"
              variant="accent"
              size="sm"
              onClick={openCreateDialog}
              className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Redirect Rule
            </Button>
          )}
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--text-muted)]" />
          <Input
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search old path, destination URL, or notes..."
            className="pl-9 h-10 rounded-xl"
          />
        </div>
        <div className="flex items-center gap-1.5">
          {(['ALL', 'AUTO', 'MANUAL'] as const).map((mode) => (
            <Button
              key={mode}
              type="button"
              variant={modeFilter === mode ? 'accent' : 'outline'}
              size="sm"
              onClick={() => setModeFilter(mode)}
              className="h-9 px-3 rounded-xl text-xs font-bold cursor-pointer"
            >
              {mode === 'ALL' ? `All (${redirects.length})` : mode === 'AUTO' ? 'Auto Slug' : 'Manual'}
            </Button>
          ))}
        </div>
      </div>

      {loading && redirects.length === 0 ? (
        <ShopRedirectsListSkeleton />
      ) : error && redirects.length === 0 ? (
        <ErrorState
          title="Unable to load URL redirects"
          message={error}
          onRetry={() => fetchRedirects()}
        />
      ) : filteredRedirects.length === 0 ? (
        <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-8">
          <EmptyState
            icon={ArrowRightLeft}
            title="No redirect rules found"
            description="Automatic 301 redirects are created whenever a published product or category slug changes, or you can add a manual rule."
            actionLabel={capabilities.canManageSettings ? 'Add Redirect Rule' : undefined}
            onAction={capabilities.canManageSettings ? openCreateDialog : undefined}
          />
        </Card>
      ) : (
        <>
          {/* Mobile Cards */}
          <div className="md:hidden space-y-3">
            {filteredRedirects.map((rule) => (
              <div
                key={rule.id}
                className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Badge variant="outline" className="text-[10px] font-bold">
                      {rule.statusCode}
                    </Badge>
                    <Badge variant="outline" className="text-[10px] font-bold">
                      {rule.isAuto ? 'Auto Slug' : 'Manual'}
                    </Badge>
                  </div>
                  <Badge
                    variant="outline"
                    className={cn(
                      'text-[10px] font-bold',
                      rule.isActive
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                        : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                    )}
                  >
                    {rule.isActive ? 'Active' : 'Paused'}
                  </Badge>
                </div>

                <div className="space-y-1 text-xs font-mono">
                  <p className="text-[var(--text-primary)] break-all">{rule.sourcePath}</p>
                  <p className="text-cyan-600 dark:text-cyan-400 flex items-center gap-1 break-all">
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                    {rule.targetPath}
                  </p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[var(--border-subtle)] text-[11px] text-[var(--text-muted)]">
                  <span>{rule.hitCount} hit(s)</span>
                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleToggleActive(rule)}
                      className="h-8 px-2.5 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      <Power className="w-3.5 h-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => openEditDialog(rule)}
                      className="h-8 px-2.5 rounded-xl text-xs font-bold cursor-pointer"
                    >
                      Edit
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteTarget(rule)}
                      className="h-8 px-2.5 rounded-xl text-xs font-bold text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Fixed Table (Zero horizontal scroll) */}
          <div className="hidden md:block rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden">
            <table className="w-full table-fixed text-left border-collapse">
              <colgroup>
                <col className="w-[26%]" />
                <col className="w-[26%]" />
                <col className="w-[9%]" />
                <col className="w-[12%]" />
                <col className="w-[11%]" />
                <col className="w-[16%]" />
              </colgroup>
              <thead>
                <tr className="border-b border-[var(--border-default)] bg-[var(--surface-secondary)] text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                  <th className="py-3 px-4">Old Source Path</th>
                  <th className="py-3 px-3">Target Destination</th>
                  <th className="py-3 px-2">Code</th>
                  <th className="py-3 px-2">Origin</th>
                  <th className="py-3 px-2">Hits & Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-subtle)] text-xs">
                {filteredRedirects.map((rule) => (
                  <tr key={rule.id} className="hover:bg-[var(--surface-hover)]">
                    <td className="py-3 px-4 font-mono text-[11px] text-[var(--text-primary)] break-all">
                      {rule.sourcePath}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-cyan-600 dark:text-cyan-400 break-all">
                      {rule.targetPath}
                    </td>
                    <td className="py-3 px-2">
                      <Badge variant="outline" className="text-[10px] font-bold">
                        {rule.statusCode}
                      </Badge>
                    </td>
                    <td className="py-3 px-2">
                      <Badge variant="outline" className="text-[10px] font-bold">
                        {rule.isAuto ? 'Auto Slug' : 'Manual'}
                      </Badge>
                    </td>
                    <td className="py-3 px-2 space-y-1">
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] font-bold',
                          rule.isActive
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                            : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                        )}
                      >
                        {rule.isActive ? 'Active' : 'Paused'}
                      </Badge>
                      <p className="text-[10px] text-[var(--text-muted)]">
                        {rule.hitCount} hit(s)
                        {rule.lastHitAt ? ` · ${format(new Date(rule.lastHitAt), 'dd MMM')}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Tooltip content={rule.isActive ? 'Pause Redirect' : 'Activate Redirect'} side="top">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            onClick={() => handleToggleActive(rule)}
                            aria-label={rule.isActive ? 'Pause redirect' : 'Activate redirect'}
                            className="h-8 w-8 rounded-xl cursor-pointer"
                          >
                            <Power className="w-3.5 h-3.5" />
                          </Button>
                        </Tooltip>
                        <Tooltip content="Edit Redirect" side="top">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            onClick={() => openEditDialog(rule)}
                            aria-label="Edit redirect"
                            className="h-8 w-8 rounded-xl cursor-pointer"
                          >
                            <Edit className="w-3.5 h-3.5" />
                          </Button>
                        </Tooltip>
                        <Tooltip content="Delete Redirect" side="top">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => setDeleteTarget(rule)}
                            aria-label="Delete redirect"
                            className="h-8 w-8 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </Tooltip>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Create / Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={(open) => !saving && setDialogOpen(open)}>
        <DialogContent className="w-[calc(100vw-24px)] max-w-lg rounded-3xl border border-[var(--border-default)] bg-[var(--modal-surface)]">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold">
              {editingRule ? 'Edit Redirect Rule' : 'Add URL Redirect Rule'}
            </DialogTitle>
            <DialogDescription className="text-xs text-[var(--text-muted)]">
              Paths must start with /shop (or /shop/...) — self-redirects and redirect cycles are automatically blocked.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveRule} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="redirect-src" className="text-xs font-bold">
                Source Path (Old URL)
              </Label>
              <Input
                id="redirect-src"
                value={sourcePath}
                onChange={(e) => setSourcePath(e.target.value)}
                placeholder="/shop/old-product-slug"
                className="rounded-xl h-10 font-mono text-xs"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="redirect-target" className="text-xs font-bold">
                Target Path (New Destination)
              </Label>
              <Input
                id="redirect-target"
                value={targetPath}
                onChange={(e) => setTargetPath(e.target.value)}
                placeholder="/shop/new-product-slug"
                className="rounded-xl h-10 font-mono text-xs"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="redirect-code" className="text-xs font-bold">
                  HTTP Status
                </Label>
                <select
                  id="redirect-code"
                  value={statusCode}
                  onChange={(e) => setStatusCode(Number(e.target.value) === 302 ? 302 : 301)}
                  className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-bold"
                >
                  <option value={301}>301 Permanent</option>
                  <option value={302}>302 Temporary</option>
                </select>
              </div>
              <div className="flex items-center justify-between px-3 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] mt-5 h-10">
                <span className="text-xs font-bold">Active</span>
                <Switch checked={isActive} onCheckedChange={setIsActive} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="redirect-notes" className="text-xs font-bold">
                Notes (Optional)
              </Label>
              <Input
                id="redirect-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Reason for redirect or campaign tracking note"
                className="rounded-xl h-10 text-xs"
              />
            </div>

            <DialogFooter className="gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                disabled={saving}
                onClick={() => setDialogOpen(false)}
                className="rounded-xl h-10 text-xs font-bold cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="accent"
                disabled={saving}
                className="rounded-xl h-10 text-xs font-bold gap-1.5 cursor-pointer"
              >
                {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {editingRule ? 'Save Rule' : 'Create Redirect'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <DestructiveConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete Redirect Rule"
        description="Removing this rule stops automatic forwarding from the old URL. Visitors opening the old URL will see a 404 unless another route handles it."
        itemName={deleteTarget?.sourcePath}
        confirmButtonText="Delete Rule"
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
}
