import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { api } from '@/services/api';
import { useDebounce } from '@/hooks/useDebounce';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { DestructiveConfirmDialog } from '@/components/common/DestructiveConfirmDialog';
import { ShopMediaLibrarySkeleton } from '@/components/shop/ShopSkeletons';
import { uploadOptimizedShopImage } from '@/lib/shopImageOptimizer';
import { SafeImage } from '@/components/common/SafeImage';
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
import { Card } from '@/components/ui/card';
import { Tooltip } from '@/components/ui/tooltip';
import { toast } from 'sonner';
import {
  getShopCapabilitiesForRole,
  type ShopMediaRecord,
} from '@/types/shop';
import {
  Images,
  Upload,
  Search,
  Copy,
  Edit,
  Trash2,
  Loader2,
  Check,
  X,
} from 'lucide-react';

function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export default function ShopMediaLibraryPage() {
  const { user } = useAuthStore();
  const capabilities = getShopCapabilitiesForRole(user?.role);

  const [mediaItems, setMediaItems] = useState<ShopMediaRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [searchTerm, setSearchTerm] = useState('');
  const debouncedSearchTerm = useDebounce(searchTerm, 250);
  const effectiveSearchTerm = searchTerm.trim() === '' ? '' : debouncedSearchTerm;
  const [entityFilter, setEntityFilter] = useState<string>('ALL');
  const [uploading, setUploading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Edit metadata modal
  const [editingAsset, setEditingAsset] = useState<ShopMediaRecord | null>(null);
  const [editAltText, setEditAltText] = useState('');
  const [editCaption, setEditCaption] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<ShopMediaRecord | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fetchSeqRef = useRef(0);

  const fetchMedia = useCallback(async (silent = false) => {
    const seq = ++fetchSeqRef.current;
    if (!silent) setLoading(true);
    setError(null);
    try {
      const res = await api.get<{ media: ShopMediaRecord[] }>(
        '/shop/media?limit=200',
        silent ? { forceFresh: true } : undefined
      );
      if (seq !== fetchSeqRef.current) return;
      setMediaItems(res.media || []);
      setLastUpdated(new Date());
    } catch (err: any) {
      if (seq !== fetchSeqRef.current) return;
      setError(err?.message || 'Failed to load Media Library.');
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchMedia();
  }, [fetchMedia]);

  useRealtimeSync(['shopmedia', 'product', 'shopcategory', 'shopbanner'], () => {
    fetchMedia(true);
  });

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    setUploading(true);
    let successCount = 0;
    try {
      for (const file of files) {
        await uploadOptimizedShopImage(file, {
          entityType: 'LIBRARY',
          altText: file.name.replace(/\.[^.]+$/, ''),
        });
        successCount += 1;
      }
      toast.success(`Uploaded ${successCount} image${successCount > 1 ? 's' : ''} to Media Library`);
      await fetchMedia(true);
    } catch (err: any) {
      toast.error(err?.message || 'Upload failed');
      if (successCount > 0) await fetchMedia(true);
    } finally {
      setUploading(false);
    }
  };

  const handleCopyUrl = async (asset: ShopMediaRecord) => {
    try {
      await navigator.clipboard.writeText(asset.url);
      setCopiedId(asset.id);
      toast.success('Image URL copied');
      window.setTimeout(() => setCopiedId((prev) => (prev === asset.id ? null : prev)), 1600);
    } catch {
      toast.error('Unable to copy URL in this browser context');
    }
  };

  const openEditModal = (asset: ShopMediaRecord) => {
    setEditingAsset(asset);
    setEditAltText(asset.altText || '');
    setEditCaption(asset.caption || '');
  };

  const handleSaveMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAsset) return;
    setSavingMeta(true);
    try {
      await api.patch(`/shop/media/${editingAsset.id}`, {
        altText: editAltText.trim(),
        caption: editCaption.trim(),
      });
      toast.success('Image metadata updated');
      setEditingAsset(null);
      await fetchMedia(true);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update metadata');
    } finally {
      setSavingMeta(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    await api.delete(`/shop/media/${deleteTarget.id}`);
    toast.success('Media asset deleted');
    await fetchMedia(true);
  };

  const filteredMedia = useMemo(() => {
    const q = effectiveSearchTerm.trim().toLowerCase();
    return mediaItems.filter((m) => {
      if (entityFilter !== 'ALL' && m.entityType !== entityFilter) return false;
      if (q) {
        const hay = `${m.fileName || ''} ${m.altText || ''} ${m.caption || ''} ${(m.usedByTitles || []).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [mediaItems, effectiveSearchTerm, entityFilter]);

  return (
    <div className="space-y-5 min-w-0">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple
        className="hidden"
        onChange={handleUploadFiles}
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            Product Images / Media Library
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Upload, optimize, inspect usage, and edit alt text &amp; captions ({filteredMedia.length} assets).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefreshButton
            onRefresh={() => fetchMedia(true)}
            lastUpdated={lastUpdated}
            size="sm"
          />
          {capabilities.canUploadMedia && (
            <Button
              type="button"
              variant="accent"
              size="sm"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>{uploading ? 'Uploading...' : 'Upload Images'}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Filter Toolbar */}
      <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3.5 shadow-xs">
        <div className="flex flex-col sm:flex-row gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <Input
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search filename, alt text, caption, or linked product..."
              className="pl-9 h-9 rounded-xl text-xs"
            />
          </div>
          <div className="flex items-center gap-2">
            <select
              value={entityFilter}
              onChange={(e) => setEntityFilter(e.target.value)}
              aria-label="Filter by asset scope"
              className="h-9 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-xs font-medium text-[var(--text-primary)]"
            >
              <option value="ALL">All Scopes</option>
              <option value="PRODUCT">Product Images</option>
              <option value="CATEGORY">Category Images</option>
              <option value="BANNER">Banner Images</option>
              <option value="LIBRARY">General Library</option>
            </select>
            {(searchTerm || entityFilter !== 'ALL') && (
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => {
                  setSearchTerm('');
                  setEntityFilter('ALL');
                }}
                className="h-9 w-9 rounded-xl shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>
      </Card>

      {loading && mediaItems.length === 0 ? (
        <ShopMediaLibrarySkeleton />
      ) : error && mediaItems.length === 0 ? (
        <ErrorState title="Unable to load Media Library" message={error} onRetry={() => fetchMedia()} />
      ) : filteredMedia.length === 0 ? (
        <EmptyState
          icon={Images}
          title="No media assets found"
          description="Upload product or category images (JPG, PNG, WEBP, GIF up to 5MB) to build the Shop Media Library."
          actionLabel={capabilities.canUploadMedia ? 'Upload First Image' : undefined}
          onAction={capabilities.canUploadMedia ? () => fileInputRef.current?.click() : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 min-[440px]:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 min-w-0">
          {filteredMedia.map((asset) => (
            <Card
              key={asset.id}
              className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] overflow-hidden shadow-xs flex flex-col"
            >
              <div className="relative h-44 bg-[var(--surface-secondary)] border-b border-[var(--border-subtle)] flex items-center justify-center overflow-hidden">
                <SafeImage
                  src={asset.url}
                  optimize={{ width: 420 }}
                  alt={asset.altText || asset.fileName || 'Shop media'}
                  className="w-full h-full object-contain p-2"
                  loading="lazy"
                  decoding="async"
                  fallback={
                    <div className="w-full h-full flex flex-col items-center justify-center text-[var(--text-muted)] p-3 text-center">
                      <Images className="w-7 h-7 opacity-45" />
                      <span className="text-[11px] font-medium mt-1">Preview unavailable</span>
                    </div>
                  }
                />
                <Badge
                  variant="secondary"
                  className="absolute top-2.5 left-2.5 text-[10px] font-bold uppercase rounded-md"
                >
                  {asset.format || 'IMG'} · {formatBytes(asset.bytes)}
                </Badge>
              </div>

              <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5 min-w-0">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-extrabold text-[var(--text-primary)] truncate" title={asset.fileName || asset.url}>
                    {asset.fileName || 'Shop Asset'}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)] truncate">
                    Alt: {asset.altText || <span className="italic text-[var(--text-muted)]">Not set</span>}
                  </p>
                  {asset.width && asset.height && (
                    <p className="text-[10px] text-[var(--text-muted)] font-mono">
                      {asset.width} × {asset.height}px · {asset.storageProvider}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border-subtle)]">
                  <Badge
                    variant="outline"
                    className="text-[10px] font-bold rounded-md truncate max-w-[140px]"
                    title={(asset.usedByTitles || []).join(', ')}
                  >
                    {asset.usageCount && asset.usageCount > 0
                      ? `Used in ${asset.usageCount}`
                      : 'Unused'}
                  </Badge>

                  <div className="flex items-center gap-1 shrink-0">
                    <Tooltip content={copiedId === asset.id ? 'Copied' : 'Copy Image URL'} side="top">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => handleCopyUrl(asset)}
                        aria-label="Copy image URL"
                        className="h-8 w-8 rounded-lg cursor-pointer"
                      >
                        {copiedId === asset.id ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </Button>
                    </Tooltip>
                    {capabilities.canEditMediaMetadata && (
                      <Tooltip content="Edit Alt Text & Caption" side="top">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => openEditModal(asset)}
                          aria-label="Edit alt text and caption"
                          className="h-8 w-8 rounded-lg cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" />
                        </Button>
                      </Tooltip>
                    )}
                    {capabilities.canDeleteMedia && (
                      <Tooltip content="Delete Media Asset" side="top">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => setDeleteTarget(asset)}
                          aria-label="Delete media asset"
                          className="h-8 w-8 rounded-lg cursor-pointer text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </Tooltip>
                    )}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {/* Edit Metadata Dialog */}
      <Dialog open={Boolean(editingAsset)} onOpenChange={(val) => !savingMeta && !val && setEditingAsset(null)}>
        <DialogContent className="w-[calc(100vw-24px)] max-w-md rounded-3xl border border-[var(--border-default)] bg-[var(--modal-surface)]">
          <DialogHeader>
            <DialogTitle className="text-base font-extrabold">Edit Image Metadata</DialogTitle>
            <DialogDescription className="text-xs text-[var(--text-muted)]">
              Update accessibility alt text and optional display caption.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSaveMetadata} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="media-alt" className="text-xs font-bold">Alt Text</Label>
              <Input
                id="media-alt"
                value={editAltText}
                onChange={(e) => setEditAltText(e.target.value)}
                placeholder="Descriptive alt text for search & screen readers"
                className="rounded-xl h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="media-caption" className="text-xs font-bold">Optional Caption</Label>
              <Input
                id="media-caption"
                value={editCaption}
                onChange={(e) => setEditCaption(e.target.value)}
                placeholder="Optional image caption"
                className="rounded-xl h-10"
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingAsset(null)}
                disabled={savingMeta}
                className="rounded-xl h-9 text-xs font-bold cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="accent"
                disabled={savingMeta}
                className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
              >
                {savingMeta && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Save Metadata</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <DestructiveConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
        title="Delete Media Asset"
        description={
          deleteTarget?.usageCount && deleteTarget.usageCount > 0
            ? `This image is currently referenced by ${deleteTarget.usageCount} item(s): ${(deleteTarget.usedByTitles || []).join(', ')}. Deleting it will break those image links.`
            : 'Permanently delete this asset from Shop Media Library?'
        }
        itemName={deleteTarget?.fileName || deleteTarget?.url}
        confirmButtonText="Delete Image"
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
