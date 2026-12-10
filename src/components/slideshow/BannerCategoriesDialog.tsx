import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { api } from '@/services/api';
import { toast } from 'sonner';
import { BannerCategoryRecord } from '@/types/promotionalBanner';
import { Check, Edit2, FolderPlus, Loader2, Plus, Trash2, X } from 'lucide-react';

export interface BannerCategoriesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  categories: BannerCategoryRecord[];
  onChanged: () => Promise<void> | void;
}

const COLOR_SWATCHES = [
  '#6366F1',
  '#2563EB',
  '#059669',
  '#0D9488',
  '#D97706',
  '#8B5CF6',
  '#E11D48',
  '#475569',
];

export function BannerCategoriesDialog({
  open,
  onOpenChange,
  categories,
  onChanged,
}: BannerCategoriesDialogProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState('#6366F1');
  const [saving, setSaving] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('#6366F1');
  const [busyId, setBusyId] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      toast.error('Please enter a category name.');
      return;
    }
    setSaving(true);
    try {
      await api.post('/admin/slides-cms/categories', {
        name: name.trim(),
        description: description.trim() || null,
        color,
      });
      toast.success(`Category "${name.trim()}" created`);
      setName('');
      setDescription('');
      await onChanged();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to create banner category');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEdit = async (cat: BannerCategoryRecord) => {
    if (!editName.trim()) {
      toast.error('Category name cannot be empty.');
      return;
    }
    setBusyId(cat.id);
    try {
      await api.put(`/admin/slides-cms/categories/${cat.id}`, {
        name: editName.trim(),
        color: editColor,
      });
      toast.success('Category updated');
      setEditingId(null);
      await onChanged();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update category');
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (cat: BannerCategoryRecord) => {
    setBusyId(cat.id);
    try {
      await api.delete(`/admin/slides-cms/categories/${cat.id}`);
      toast.success(`Deleted category "${cat.name}"`);
      await onChanged();
    } catch (err: any) {
      toast.error(err?.message || 'Cannot delete category while banners are assigned to it.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-[95vw] max-h-[88vh] overflow-y-auto p-0 rounded-2xl border border-[var(--border-default)] bg-[var(--modal-surface)]">
        <DialogHeader className="p-4 sm:p-5 pr-12 border-b border-[var(--border-default)] bg-[var(--surface-secondary)]">
          <DialogTitle className="text-base sm:text-lg font-extrabold text-[var(--text-primary)] flex items-center gap-2">
            <FolderPlus className="h-5 w-5 text-[var(--accent-primary)] shrink-0" />
            <span>Manage Banner Categories</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-[var(--text-secondary)]">
            Organize promotional banners into categories. Reassign banners before removing an active category.
          </DialogDescription>
        </DialogHeader>

        <div className="p-5 space-y-5">
          {/* Add Category Form */}
          <form
            onSubmit={handleCreate}
            className="rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4 space-y-3"
          >
            <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
              Create New Category
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="new-cat-name" className="text-xs font-bold">
                  Category Name *
                </Label>
                <Input
                  id="new-cat-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Festive Exchange Offer"
                  className="h-9 text-xs"
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="new-cat-desc" className="text-xs font-bold">
                  Short Description
                </Label>
                <Input
                  id="new-cat-desc"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional summary"
                  className="h-9 text-xs"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-semibold text-[var(--text-secondary)] mr-1">
                  Badge Color:
                </span>
                {COLOR_SWATCHES.map((swatch) => (
                  <button
                    key={swatch}
                    type="button"
                    onClick={() => setColor(swatch)}
                    aria-label={`Select color ${swatch}`}
                    className="h-5 w-5 rounded-full border-2 transition-transform cursor-pointer"
                    style={{
                      backgroundColor: swatch,
                      borderColor: color === swatch ? '#FFFFFF' : 'transparent',
                      boxShadow: color === swatch ? `0 0 0 2px ${swatch}` : undefined,
                    }}
                  />
                ))}
              </div>
              <Button
                type="submit"
                variant="accent"
                size="sm"
                disabled={saving}
                className="h-9 px-4 rounded-xl text-xs font-bold gap-1.5 cursor-pointer"
              >
                {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
                Add Category
              </Button>
            </div>
          </form>

          {/* Existing Categories List */}
          <div className="space-y-2">
            <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-muted)]">
              Configured Categories ({categories.length})
            </p>
            <div className="divide-y divide-[var(--border-default)] rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
              {categories.map((cat) => {
                const isEditing = editingId === cat.id;
                const isBusy = busyId === cat.id;
                return (
                  <div
                    key={cat.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3"
                  >
                    {isEditing ? (
                      <div className="flex flex-1 flex-wrap items-center gap-2 min-w-0">
                        <Input
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="h-8 w-full sm:max-w-[220px] min-w-0 text-xs"
                        />
                        <div className="flex items-center gap-1">
                          {COLOR_SWATCHES.map((swatch) => (
                            <button
                              key={swatch}
                              type="button"
                              onClick={() => setEditColor(swatch)}
                              className="h-4 w-4 rounded-full cursor-pointer"
                              style={{
                                backgroundColor: swatch,
                                outline: editColor === swatch ? `2px solid ${swatch}` : 'none',
                                outlineOffset: '2px',
                              }}
                            />
                          ))}
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="accent"
                          disabled={isBusy}
                          onClick={() => handleSaveEdit(cat)}
                          className="h-8 px-2.5 text-xs cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingId(null)}
                          className="h-8 px-2 text-xs cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className="h-3 w-3 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color || '#6366F1' }}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs sm:text-sm font-bold text-[var(--text-primary)] truncate">
                              {cat.name}
                            </span>
                            <Badge variant="outline" className="text-[10px] font-semibold">
                              {cat.bannerCount ?? 0} banner{(cat.bannerCount ?? 0) === 1 ? '' : 's'}
                            </Badge>
                          </div>
                          {cat.description && (
                            <p className="text-[11px] text-[var(--text-muted)] truncate max-w-md">
                              {cat.description}
                            </p>
                          )}
                        </div>
                      </div>
                    )}

                    {!isEditing && (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 rounded-lg cursor-pointer"
                          onClick={() => {
                            setEditingId(cat.id);
                            setEditName(cat.name);
                            setEditColor(cat.color || '#6366F1');
                          }}
                          aria-label={`Edit ${cat.name}`}
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          disabled={isBusy || (cat.bannerCount ?? 0) > 0}
                          className="h-8 w-8 rounded-lg text-[var(--status-danger)] disabled:opacity-35 cursor-pointer"
                          onClick={() => handleDelete(cat)}
                          aria-label={`Delete ${cat.name}`}
                        >
                          {isBusy ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" />
                          )}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <DialogFooter className="p-4 border-t border-[var(--border-default)] bg-[var(--surface-secondary)]">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="rounded-xl text-xs font-bold cursor-pointer">
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
