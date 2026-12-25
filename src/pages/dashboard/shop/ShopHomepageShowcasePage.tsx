import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '@/services/api';
import { useAuthStore } from '@/store/authStore';
import { useRealtimeSync } from '@/services/realtime';
import DashboardRefreshButton from '@/components/DashboardRefreshButton';
import { EmptyState } from '@/components/common/EmptyState';
import { ErrorState } from '@/components/common/ErrorState';
import { DestructiveConfirmDialog } from '@/components/common/DestructiveConfirmDialog';
import { SafeImage } from '@/components/common/SafeImage';
import {
  HomepageShowcaseSectionView,
  ShowcaseStaticSlotsBlock,
} from '@/components/shop/HomepageProductsShowcaseSection';
import { ShopHomepageShowcaseDashboardSkeleton } from '@/components/shop/ShopSkeletons';
import {
  ShowcaseSectionFormDialog,
  ShowcaseExistingProductPickerDialog,
  ShowcaseExistingServicePickerDialog,
  ShowcaseManualItemDialog,
  ShowcaseStaticSlotDialog,
  type SectionFormValues,
  type ManualItemFormValues,
  type StaticSlotFormValues,
} from '@/components/shop/ShopShowcaseModals';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { Tooltip } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { formatNPR } from '@/lib/format';
import { getCategoryInfo } from '@/lib/serviceCardStyle';
import { toast } from 'sonner';
import {
  getShopCapabilitiesForRole,
  type HomepageShowcaseAdminPayload,
  type HomepageShowcaseLinkedServiceSummary,
  type HomepageShowcaseResolvedItem,
  type HomepageShowcaseResolvedSection,
  type HomepageStaticSlotRecord,
  type ShopCategoryRecord,
  type ShopMediaRecord,
  type ShopProductRecord,
} from '@/types/shop';
import {
  Package,
  Wrench,
  Plus,
  Search,
  Edit,
  Trash2,
  ArrowUp,
  ArrowDown,
  GripVertical,
  Eye,
  Copy,
  ShieldCheck,
  AlertTriangle,
  ExternalLink,
  ShoppingBag,
  Images,
  LayoutList,
  Rows3,
  LayoutGrid,
  Smartphone,
  Tablet,
  Monitor,
  Layers,
  Image as ImageIcon,
} from 'lucide-react';

type BuilderTab = 'overview' | 'sections' | 'static-slots' | 'preview';
type PreviewViewport = 'mobile' | 'tablet' | 'desktop';

type DeleteTarget =
  | { kind: 'SECTION'; section: HomepageShowcaseResolvedSection }
  | { kind: 'ITEM'; sectionId: string; item: HomepageShowcaseResolvedItem }
  | { kind: 'SLOT'; slot: HomepageStaticSlotRecord }
  | null;

export default function ShopHomepageShowcasePage() {
  const { user } = useAuthStore();
  const navigate = useNavigate();
  const capabilities = getShopCapabilitiesForRole(user?.role);
  const canEdit = capabilities.canManageSettings;

  const [showcase, setShowcase] = useState<HomepageShowcaseAdminPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const [activeTab, setActiveTab] = useState<BuilderTab>('sections');
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>(null);

  // Item search & filtering inside active section
  const [itemSearch, setItemSearch] = useState('');
  const [itemSourceFilter, setItemSourceFilter] = useState<'ALL' | 'EXISTING' | 'MANUAL'>('ALL');
  const [draggedSectionId, setDraggedSectionId] = useState<string | null>(null);
  const [draggedItemId, setDraggedItemId] = useState<string | null>(null);

  // Preview state
  const [previewViewport, setPreviewViewport] = useState<PreviewViewport>('desktop');
  const [previewIncludeDrafts, setPreviewIncludeDrafts] = useState(false);
  const [previewFailedKeys, setPreviewFailedKeys] = useState<Set<string>>(() => new Set());

  // Catalog, Services & Media Library lazy caches
  const [catalogProducts, setCatalogProducts] = useState<ShopProductRecord[]>([]);
  const [catalogCategories, setCatalogCategories] = useState<ShopCategoryRecord[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogServices, setCatalogServices] = useState<HomepageShowcaseLinkedServiceSummary[]>([]);
  const [loadingServices, setLoadingServices] = useState(false);
  const [mediaAssets, setMediaAssets] = useState<ShopMediaRecord[]>([]);
  const [loadingMedia, setLoadingMedia] = useState(false);

  // Modal & Mutation state
  const [sectionModalOpen, setSectionModalOpen] = useState(false);
  const [editingSection, setEditingSection] = useState<HomepageShowcaseResolvedSection | null>(null);
  const [savingSection, setSavingSection] = useState(false);

  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [servicePickerOpen, setServicePickerOpen] = useState(false);
  const [addingExisting, setAddingExisting] = useState(false);

  const [manualDialogOpen, setManualDialogOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<HomepageShowcaseResolvedItem | null>(null);
  const [savingManualItem, setSavingManualItem] = useState(false);

  const [slotDialogOpen, setSlotDialogOpen] = useState(false);
  const [editingSlot, setEditingSlot] = useState<HomepageStaticSlotRecord | null>(null);
  const [savingSlot, setSavingSlot] = useState(false);

  const [mutatingOrder, setMutatingOrder] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget>(null);

  const syncFromPayload = useCallback((payload: HomepageShowcaseAdminPayload, preferredSectionId?: string) => {
    setShowcase(payload);
    setLastUpdated(new Date());
    setSelectedSectionId((prev) => {
      if (preferredSectionId && payload.sections.some((s) => s.id === preferredSectionId)) {
        return preferredSectionId;
      }
      if (prev && payload.sections.some((s) => s.id === prev)) {
        return prev;
      }
      return payload.sections[0]?.id ?? null;
    });
  }, []);

  const fetchShowcase = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      setError(null);
      try {
        const res = await api.get<HomepageShowcaseAdminPayload>('/shop/homepage-showcase', {
          forceFresh: true,
        });
        syncFromPayload(res);
      } catch (err: any) {
        setError(err?.message || 'Failed to load Homepage Showcase Builder.');
      } finally {
        setLoading(false);
      }
    },
    [syncFromPayload]
  );

  useEffect(() => {
    fetchShowcase();
  }, [fetchShowcase]);

  useRealtimeSync(
    ['product', 'shopproduct', 'repairPrice', 'repairprice', 'price', 'shopsettings', 'homepageshowcase'],
    () => {
      fetchShowcase(true);
    }
  );

  const loadCatalogData = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const [productsRes, categoriesRes] = await Promise.all([
        api.get<{ products: ShopProductRecord[] }>('/shop/products', { forceFresh: true }),
        api.get<{ categories: ShopCategoryRecord[] }>('/shop/categories', { forceFresh: true }),
      ]);
      setCatalogProducts(productsRes.products || []);
      setCatalogCategories(categoriesRes.categories || []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load Shop catalog.');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  const loadServicesCatalog = useCallback(async () => {
    setLoadingServices(true);
    try {
      const res = await api.get<{ services: HomepageShowcaseLinkedServiceSummary[] }>(
        '/shop/homepage-showcase/services',
        { forceFresh: true }
      );
      setCatalogServices(res.services || []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load Repair Services catalog.');
    } finally {
      setLoadingServices(false);
    }
  }, []);

  const loadMediaLibrary = useCallback(async () => {
    setLoadingMedia(true);
    try {
      const res = await api.get<{ media: ShopMediaRecord[] }>('/shop/media?limit=120', {
        forceFresh: true,
      });
      setMediaAssets(res.media || []);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to load Shop Media Library.');
    } finally {
      setLoadingMedia(false);
    }
  }, []);

  const handleRequestMediaLibrary = useCallback(() => {
    if (mediaAssets.length === 0 && !loadingMedia) {
      loadMediaLibrary();
    }
  }, [mediaAssets.length, loadingMedia, loadMediaLibrary]);

  const sections = showcase?.sections || [];
  const staticSlots = showcase?.staticSlots || [];
  const counts = showcase?.counts || {
    total: 0,
    active: 0,
    existingProducts: 0,
    existingServices: 0,
    manualItems: 0,
    unavailableSource: 0,
    totalSections: 0,
    activeSections: 0,
    publishedSections: 0,
    productSections: 0,
    serviceSections: 0,
    staticSlots: 0,
    activeStaticSlots: 0,
    publishedStaticSlots: 0,
  };

  const activeSection = useMemo(
    () => sections.find((s) => s.id === selectedSectionId) || sections[0] || null,
    [sections, selectedSectionId]
  );

  useEffect(() => {
    setItemSearch('');
    setItemSourceFilter('ALL');
  }, [activeSection?.id]);

  const existingProductIdsInActiveSection = useMemo(() => {
    if (!activeSection) return new Set<string>();
    return new Set(
      activeSection.items
        .filter((i) => i.itemType === 'EXISTING_PRODUCT' && i.productId)
        .map((i) => i.productId as string)
    );
  }, [activeSection]);

  const existingServiceIdsInActiveSection = useMemo(() => {
    if (!activeSection) return new Set<string>();
    return new Set(
      activeSection.items
        .filter((i) => i.itemType === 'EXISTING_SERVICE' && i.serviceId)
        .map((i) => i.serviceId as string)
    );
  }, [activeSection]);

  const filteredActiveItems = useMemo(() => {
    if (!activeSection) return [];
    const q = itemSearch.trim().toLowerCase();
    return activeSection.items.filter((item) => {
      if (itemSourceFilter === 'EXISTING' && item.itemType === 'MANUAL') return false;
      if (itemSourceFilter === 'MANUAL' && item.itemType !== 'MANUAL') return false;
      if (!q) return true;
      return `${item.title} ${item.category || ''} ${item.brand || ''} ${item.model || ''} ${
        item.shortDescription || ''
      }`
        .toLowerCase()
        .includes(q);
    });
  }, [activeSection, itemSearch, itemSourceFilter]);

  const previewSections = useMemo(() => {
    return sections
      .filter((s) => s.isActive && (previewIncludeDrafts || s.isPublished))
      .map((s) => {
        const eligibleItems = s.items.filter(
          (i) => i.isActive && (i.itemType === 'MANUAL' || i.isSourceAvailable)
        );
        const capped =
          s.maxItems && s.maxItems > 0 ? eligibleItems.slice(0, s.maxItems) : eligibleItems;
        return {
          ...s,
          items: capped,
        };
      })
      .filter((s) => s.items.length > 0);
  }, [sections, previewIncludeDrafts]);

  const previewSlots = useMemo(
    () =>
      staticSlots.filter(
        (slot) => slot.isActive && (previewIncludeDrafts || slot.isPublished) && Boolean(slot.imageUrl)
      ),
    [staticSlots, previewIncludeDrafts]
  );

  // --- SECTION HANDLERS ---

  const handleOpenCreateSection = () => {
    if (!canEdit) return;
    setEditingSection(null);
    setSectionModalOpen(true);
  };

  const handleOpenEditSection = (section: HomepageShowcaseResolvedSection) => {
    if (!canEdit) return;
    setEditingSection(section);
    setSectionModalOpen(true);
  };

  const handleSubmitSectionForm = async (values: SectionFormValues) => {
    if (!canEdit) return;
    setSavingSection(true);
    try {
      const body = {
        title: values.title.trim(),
        subtitle: values.subtitle.trim() || null,
        sectionType: values.sectionType,
        layout: values.layout,
        maxItems: values.maxItems.trim() ? Number(values.maxItems.trim()) : null,
        isActive: values.isActive,
        isPublished: values.isPublished,
        ctaLabel: values.ctaLabel.trim() || null,
        ctaUrl: values.ctaUrl.trim() || null,
      };

      if (editingSection) {
        const res = await api.put<HomepageShowcaseAdminPayload>(
          `/shop/homepage-showcase/sections/${editingSection.id}`,
          body
        );
        syncFromPayload(res, editingSection.id);
        toast.success(`Updated section "${values.title.trim()}".`);
      } else {
        const res = await api.post<{ payload: HomepageShowcaseAdminPayload; sectionId: string }>(
          '/shop/homepage-showcase/sections',
          body
        );
        syncFromPayload(res.payload, res.sectionId);
        setActiveTab('sections');
        toast.success(`Created section "${values.title.trim()}".`);
      }
      setSectionModalOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save showcase section.');
    } finally {
      setSavingSection(false);
    }
  };

  const handleQuickUpdateSection = async (
    section: HomepageShowcaseResolvedSection,
    patch: Partial<{ layout: 'HORIZONTAL' | 'GRID'; isActive: boolean; isPublished: boolean }>
  ) => {
    if (!canEdit) return;
    const key = `section:${section.id}`;
    setBusyKey(key);
    try {
      const res = await api.put<HomepageShowcaseAdminPayload>(
        `/shop/homepage-showcase/sections/${section.id}`,
        patch
      );
      syncFromPayload(res, section.id);
      if (patch.layout) {
        toast.success(
          `"${section.title}" switched to ${patch.layout === 'GRID' ? 'Normal Grid' : 'Horizontal Scroll'} layout.`
        );
      } else if (patch.isActive !== undefined) {
        toast.success(`"${section.title}" ${patch.isActive ? 'activated' : 'deactivated'}.`);
      } else if (patch.isPublished !== undefined) {
        toast.success(`"${section.title}" ${patch.isPublished ? 'published' : 'moved to draft'}.`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update section.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleDuplicateSection = async (section: HomepageShowcaseResolvedSection) => {
    if (!canEdit) return;
    setBusyKey(`dup:${section.id}`);
    try {
      const res = await api.post<{ payload: HomepageShowcaseAdminPayload; sectionId: string }>(
        `/shop/homepage-showcase/sections/${section.id}/duplicate`,
        {}
      );
      syncFromPayload(res.payload, res.sectionId);
      toast.success(`Duplicated "${section.title}" as draft.`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to duplicate section.');
    } finally {
      setBusyKey(null);
    }
  };

  const persistSectionReorder = async (orderedIds: string[]) => {
    if (!canEdit || orderedIds.length === 0) return;
    setMutatingOrder(true);
    try {
      const res = await api.patch<HomepageShowcaseAdminPayload>(
        '/shop/homepage-showcase/sections/reorder',
        { orderedIds }
      );
      syncFromPayload(res);
      toast.success('Homepage section display order updated.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to reorder sections.');
      fetchShowcase(true);
    } finally {
      setMutatingOrder(false);
    }
  };

  const handleMoveSection = (sectionId: string, direction: -1 | 1) => {
    if (!canEdit || mutatingOrder) return;
    const idx = sections.findIndex((s) => s.id === sectionId);
    const targetIdx = idx + direction;
    if (idx === -1 || targetIdx < 0 || targetIdx >= sections.length) return;
    const reordered = [...sections];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    setShowcase((prev) => (prev ? { ...prev, sections: reordered } : prev));
    persistSectionReorder(reordered.map((s) => s.id));
  };

  const handleDropOnSection = (targetId: string) => {
    if (!canEdit || !draggedSectionId || draggedSectionId === targetId || mutatingOrder) {
      setDraggedSectionId(null);
      return;
    }
    const fromIdx = sections.findIndex((s) => s.id === draggedSectionId);
    const toIdx = sections.findIndex((s) => s.id === targetId);
    setDraggedSectionId(null);
    if (fromIdx === -1 || toIdx === -1) return;
    const reordered = [...sections];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    setShowcase((prev) => (prev ? { ...prev, sections: reordered } : prev));
    persistSectionReorder(reordered.map((s) => s.id));
  };

  // --- ITEM HANDLERS ---

  const handleOpenAddExisting = () => {
    if (!canEdit || !activeSection) return;
    if (activeSection.sectionType === 'SERVICES') {
      setServicePickerOpen(true);
      loadServicesCatalog();
    } else {
      setProductPickerOpen(true);
      loadCatalogData();
    }
  };

  const handleAddSelectedProducts = async (productIds: string[]) => {
    if (!canEdit || !activeSection || productIds.length === 0) return;
    setAddingExisting(true);
    try {
      const res = await api.post<HomepageShowcaseAdminPayload>(
        `/shop/homepage-showcase/sections/${activeSection.id}/items`,
        { itemType: 'EXISTING_PRODUCT', productIds }
      );
      syncFromPayload(res, activeSection.id);
      toast.success(`Added ${productIds.length} product(s) to "${activeSection.title}".`);
      setProductPickerOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add selected products.');
    } finally {
      setAddingExisting(false);
    }
  };

  const handleAddSelectedServices = async (serviceIds: string[]) => {
    if (!canEdit || !activeSection || serviceIds.length === 0) return;
    setAddingExisting(true);
    try {
      const res = await api.post<HomepageShowcaseAdminPayload>(
        `/shop/homepage-showcase/sections/${activeSection.id}/items`,
        { itemType: 'EXISTING_SERVICE', serviceIds }
      );
      syncFromPayload(res, activeSection.id);
      toast.success(`Added ${serviceIds.length} service(s) to "${activeSection.title}".`);
      setServicePickerOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to add selected services.');
    } finally {
      setAddingExisting(false);
    }
  };

  const handleOpenManualCreate = () => {
    if (!canEdit || !activeSection) return;
    setEditingItem(null);
    setManualDialogOpen(true);
    if (activeSection.sectionType === 'PRODUCTS' && catalogProducts.length === 0) {
      loadCatalogData();
    }
  };

  const handleOpenEditItem = (item: HomepageShowcaseResolvedItem) => {
    if (!canEdit || !activeSection) return;
    setEditingItem(item);
    setManualDialogOpen(true);
    if (activeSection.sectionType === 'PRODUCTS' && catalogProducts.length === 0) {
      loadCatalogData();
    }
  };

  const handleSubmitManualItem = async (values: ManualItemFormValues) => {
    if (!canEdit || !activeSection) return;

    const parsedPrice = values.price.trim() ? Number(values.price.trim()) : null;
    if (parsedPrice !== null && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      toast.error('Price must be a valid non-negative number or blank.');
      return;
    }

    const parsedOrigPrice = values.originalPrice.trim() ? Number(values.originalPrice.trim()) : null;
    if (parsedOrigPrice !== null && (!Number.isFinite(parsedOrigPrice) || parsedOrigPrice < 0)) {
      toast.error('Original price must be a valid non-negative number or blank.');
      return;
    }

    setSavingManualItem(true);
    try {
      if (editingItem && editingItem.itemType === 'EXISTING_SERVICE') {
        const res = await api.put<HomepageShowcaseAdminPayload>(
          `/shop/homepage-showcase/sections/${activeSection.id}/items/${editingItem.id}`,
          {
            imageUrl: values.imageUrl.trim() || null,
            isActive: values.isActive,
          }
        );
        syncFromPayload(res, activeSection.id);
        toast.success(`Updated visual settings for "${editingItem.title}".`);
      } else {
        const isService = activeSection.sectionType === 'SERVICES';
        const body = {
          itemType: 'MANUAL',
          itemKind: isService ? 'SERVICE' : 'PRODUCT',
          title: values.title.trim(),
          imageUrl: values.imageUrl.trim() || null,
          category: values.category.trim() || null,
          brand: isService ? values.brand.trim() || null : null,
          model: isService ? values.model.trim() || null : null,
          estimatedTime: isService ? values.estimatedTime.trim() || null : null,
          shortDescription: values.shortDescription.trim() || null,
          price: parsedPrice,
          originalPrice: parsedOrigPrice,
          priceType: isService ? values.priceType || null : null,
          destinationUrl: values.destinationUrl.trim() || null,
          linkedProductId: !isService ? values.linkedProductId || null : null,
          isActive: values.isActive,
        };

        const res = editingItem
          ? await api.put<HomepageShowcaseAdminPayload>(
              `/shop/homepage-showcase/sections/${activeSection.id}/items/${editingItem.id}`,
              body
            )
          : await api.post<HomepageShowcaseAdminPayload>(
              `/shop/homepage-showcase/sections/${activeSection.id}/items`,
              body
            );
        syncFromPayload(res, activeSection.id);
        toast.success(editingItem ? 'Section item updated.' : 'Manual item added to section.');
      }
      setManualDialogOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save showcase item.');
    } finally {
      setSavingManualItem(false);
    }
  };

  const handleToggleItemStatus = async (sectionId: string, item: HomepageShowcaseResolvedItem) => {
    if (!canEdit) return;
    setBusyKey(`item:${item.id}`);
    try {
      const res = await api.patch<HomepageShowcaseAdminPayload>(
        `/shop/homepage-showcase/sections/${sectionId}/items/${item.id}/status`,
        { isActive: !item.isActive }
      );
      syncFromPayload(res, sectionId);
      toast.success(`"${item.title}" ${!item.isActive ? 'activated' : 'hidden'}.`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to toggle item status.');
    } finally {
      setBusyKey(null);
    }
  };

  const persistItemReorder = async (sectionId: string, orderedIds: string[]) => {
    if (!canEdit || orderedIds.length === 0) return;
    setMutatingOrder(true);
    try {
      const res = await api.patch<HomepageShowcaseAdminPayload>(
        `/shop/homepage-showcase/sections/${sectionId}/items/reorder`,
        { orderedIds }
      );
      syncFromPayload(res, sectionId);
      toast.success('Section item order updated.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to reorder section items.');
      fetchShowcase(true);
    } finally {
      setMutatingOrder(false);
    }
  };

  const handleMoveItem = (itemId: string, direction: -1 | 1) => {
    if (!canEdit || !activeSection || mutatingOrder) return;
    const currentItems = activeSection.items;
    const idx = currentItems.findIndex((i) => i.id === itemId);
    const targetIdx = idx + direction;
    if (idx === -1 || targetIdx < 0 || targetIdx >= currentItems.length) return;
    const reordered = [...currentItems];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    setShowcase((prev) =>
      prev
        ? {
            ...prev,
            sections: prev.sections.map((s) =>
              s.id === activeSection.id ? { ...s, items: reordered } : s
            ),
          }
        : prev
    );
    persistItemReorder(
      activeSection.id,
      reordered.map((i) => i.id)
    );
  };

  const handleDropOnItem = (targetId: string) => {
    if (!canEdit || !activeSection || !draggedItemId || draggedItemId === targetId || mutatingOrder) {
      setDraggedItemId(null);
      return;
    }
    const currentItems = activeSection.items;
    const fromIdx = currentItems.findIndex((i) => i.id === draggedItemId);
    const toIdx = currentItems.findIndex((i) => i.id === targetId);
    setDraggedItemId(null);
    if (fromIdx === -1 || toIdx === -1) return;
    const reordered = [...currentItems];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);
    setShowcase((prev) =>
      prev
        ? {
            ...prev,
            sections: prev.sections.map((s) =>
              s.id === activeSection.id ? { ...s, items: reordered } : s
            ),
          }
        : prev
    );
    persistItemReorder(
      activeSection.id,
      reordered.map((i) => i.id)
    );
  };

  // --- STATIC SLOTS HANDLERS ---

  const handleOpenCreateSlot = () => {
    if (!canEdit) return;
    setEditingSlot(null);
    setSlotDialogOpen(true);
  };

  const handleOpenEditSlot = (slot: HomepageStaticSlotRecord) => {
    if (!canEdit) return;
    setEditingSlot(slot);
    setSlotDialogOpen(true);
  };

  const handleSubmitSlot = async (values: StaticSlotFormValues) => {
    if (!canEdit) return;
    setSavingSlot(true);
    try {
      const body = {
        name: values.name.trim(),
        heading: values.heading.trim() || null,
        description: values.description.trim() || null,
        imageUrl: values.imageUrl.trim(),
        mobileImageUrl: values.mobileImageUrl.trim() || null,
        altText: values.altText.trim() || values.name.trim(),
        destinationUrl: values.destinationUrl.trim() || null,
        isActive: values.isActive,
        isPublished: values.isPublished,
      };

      if (editingSlot) {
        const res = await api.put<HomepageShowcaseAdminPayload>(
          `/shop/homepage-showcase/static-slots/${editingSlot.id}`,
          body
        );
        syncFromPayload(res);
        toast.success(`Updated static slot "${values.name.trim()}".`);
      } else {
        const res = await api.post<{ payload: HomepageShowcaseAdminPayload; slotId: string }>(
          '/shop/homepage-showcase/static-slots',
          body
        );
        syncFromPayload(res.payload);
        setActiveTab('static-slots');
        toast.success(`Created static slot "${values.name.trim()}".`);
      }
      setSlotDialogOpen(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save static image slot.');
    } finally {
      setSavingSlot(false);
    }
  };

  const handleToggleSlotFlag = async (
    slot: HomepageStaticSlotRecord,
    patch: Partial<{ isActive: boolean; isPublished: boolean }>
  ) => {
    if (!canEdit) return;
    setBusyKey(`slot:${slot.id}`);
    try {
      const res = await api.put<HomepageShowcaseAdminPayload>(
        `/shop/homepage-showcase/static-slots/${slot.id}`,
        patch
      );
      syncFromPayload(res);
      toast.success(`Updated "${slot.name}" visibility.`);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update static image slot.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleMoveSlot = async (slotId: string, direction: -1 | 1) => {
    if (!canEdit || mutatingOrder) return;
    const idx = staticSlots.findIndex((s) => s.id === slotId);
    const targetIdx = idx + direction;
    if (idx === -1 || targetIdx < 0 || targetIdx >= staticSlots.length) return;
    const reordered = [...staticSlots];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    setShowcase((prev) => (prev ? { ...prev, staticSlots: reordered } : prev));
    setMutatingOrder(true);
    try {
      const res = await api.patch<HomepageShowcaseAdminPayload>(
        '/shop/homepage-showcase/static-slots/reorder',
        { orderedIds: reordered.map((s) => s.id) }
      );
      syncFromPayload(res);
      toast.success('Static slot order updated.');
    } catch (err: any) {
      toast.error(err?.message || 'Failed to reorder static slots.');
      fetchShowcase(true);
    } finally {
      setMutatingOrder(false);
    }
  };

  // --- DELETE CONFIRMATION HANDLER ---

  const handleConfirmDelete = async () => {
    if (!deleteTarget || !canEdit) return;
    try {
      if (deleteTarget.kind === 'SECTION') {
        const res = await api.delete<HomepageShowcaseAdminPayload>(
          `/shop/homepage-showcase/sections/${deleteTarget.section.id}`
        );
        syncFromPayload(res);
        toast.success(`Deleted section "${deleteTarget.section.title}". Source products and services remain intact.`);
      } else if (deleteTarget.kind === 'ITEM') {
        const res = await api.delete<HomepageShowcaseAdminPayload>(
          `/shop/homepage-showcase/sections/${deleteTarget.sectionId}/items/${deleteTarget.item.id}`
        );
        syncFromPayload(res, deleteTarget.sectionId);
        toast.success(`Removed "${deleteTarget.item.title}" from section.`);
      } else if (deleteTarget.kind === 'SLOT') {
        const res = await api.delete<HomepageShowcaseAdminPayload>(
          `/shop/homepage-showcase/static-slots/${deleteTarget.slot.id}`
        );
        syncFromPayload(res);
        toast.success(`Deleted static image slot "${deleteTarget.slot.name}".`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Delete operation failed.');
      throw err;
    }
  };

  const handlePreviewImageError = useCallback((key: string) => {
    setPreviewFailedKeys((prev) => {
      if (prev.has(key)) return prev;
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  }, []);

  if (loading && !showcase) {
    return <ShopHomepageShowcaseDashboardSkeleton />;
  }

  if (error && !showcase) {
    return (
      <ErrorState
        title="Unable to load Homepage Showcase Builder"
        message={error}
        onRetry={() => fetchShowcase()}
      />
    );
  }

  const deleteCopy = (() => {
    if (!deleteTarget) return { title: '', description: '', label: 'Delete' };
    if (deleteTarget.kind === 'SECTION') {
      return {
        title: `Delete "${deleteTarget.section.title}"?`,
        description:
          'This removes the homepage showcase section and its item assignments. Linked Shop catalog products, Repair Price services, and Media Library files will NOT be deleted.',
        label: 'Delete Section',
      };
    }
    if (deleteTarget.kind === 'SLOT') {
      return {
        title: `Delete Static Slot "${deleteTarget.slot.name}"?`,
        description:
          'This removes the static promotional slot from the homepage. Underlying image files in your Shop Media Library will be preserved.',
        label: 'Delete Slot',
      };
    }
    return {
      title: `Remove "${deleteTarget.item.title}"?`,
      description:
        'This only removes the item from this homepage showcase section. Source Shop products and Repair Services remain unaffected.',
      label: 'Remove Item',
    };
  })();

  return (
    <div className="space-y-6 min-w-0">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-black tracking-tight text-[var(--text-primary)]">
            Homepage Showcase Builder
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] mt-0.5">
            Build unlimited Product and Service sections, toggle Horizontal Scroll or Grid layouts, and manage Static Image Slots below Curated Repair Services.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <DashboardRefreshButton
            onRefresh={() => fetchShowcase(true)}
            lastUpdated={lastUpdated}
            size="sm"
          />
          <Link
            to="/#homepage-products-showcase"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center rounded-xl h-9 px-3 text-xs font-bold gap-1.5 border border-[var(--border-default)] bg-[var(--surface-primary)] text-[var(--text-primary)] hover:bg-[var(--surface-hover)] transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View Homepage
          </Link>
          {canEdit && (
            <>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleOpenCreateSlot}
                className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" />
                + Add Static Image Slot
              </Button>
              <Button
                type="button"
                variant="accent"
                size="sm"
                onClick={handleOpenCreateSection}
                className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                + Create New Section
              </Button>
            </>
          )}
        </div>
      </div>

      {/* Role & Source Status Banner */}
      {(!canEdit || counts.unavailableSource > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-4 py-3">
          {counts.unavailableSource > 0 ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-300 font-semibold">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              {counts.unavailableSource} linked product or repair service item
              {counts.unavailableSource > 1 ? 's are' : ' is'} currently inactive/unpublished and hidden from the public homepage.
            </span>
          ) : (
            <span className="text-xs text-[var(--text-secondary)]">
              Inspecting homepage showcase sections and static promotional slots.
            </span>
          )}

          {!canEdit && (
            <Badge variant="outline" className="text-[11px] font-bold gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              Read-only for Receptionist · Admin required to publish changes
            </Badge>
          )}
        </div>
      )}

      {/* Navigation Tabs */}
      <div
        role="tablist"
        aria-label="Homepage Showcase Builder tabs"
        className="flex flex-wrap items-center gap-1.5 border-b border-[var(--border-default)] pb-3"
      >
        {(
          [
            { id: 'overview', label: 'Overview', icon: Layers },
            { id: 'sections', label: `Sections (${sections.length})`, icon: LayoutList },
            { id: 'static-slots', label: `Static Image Slots (${staticSlots.length})`, icon: ImageIcon },
            { id: 'preview', label: 'Live Preview', icon: Eye },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer',
                active
                  ? 'bg-[var(--text-primary)] text-[var(--surface-primary)] border-[var(--text-primary)]'
                  : 'bg-[var(--surface-primary)] text-[var(--text-secondary)] border-[var(--border-default)] hover:bg-[var(--surface-hover)]'
              )}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            {[
              { label: 'Total Sections', value: counts.totalSections, sub: `${counts.activeSections} active` },
              { label: 'Published Live', value: counts.publishedSections, sub: 'visible if active & populated' },
              { label: 'Product Sections', value: counts.productSections, sub: `${counts.existingProducts} catalog linked` },
              { label: 'Service Sections', value: counts.serviceSections, sub: `${counts.existingServices} services linked` },
              { label: 'Static Image Slots', value: counts.staticSlots, sub: `${counts.publishedStaticSlots} published` },
            ].map((stat) => (
              <Card
                key={stat.label}
                className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]"
              >
                <CardContent className="p-4 space-y-1">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                    {stat.label}
                  </p>
                  <p className="text-2xl font-black text-[var(--text-primary)] tabular-nums">
                    {stat.value}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">{stat.sub}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <Card className="lg:col-span-7 mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
              <CardContent className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
                      Homepage Section Sequence
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      Rendered in display order directly below Curated Repair Services.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setActiveTab('sections')}
                    className="rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Manage Sections
                  </Button>
                </div>

                {sections.length === 0 ? (
                  <p className="text-xs text-[var(--text-muted)] py-4">
                    No sections created yet. Click “+ Create New Section” to begin.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {sections.map((sec, idx) => (
                      <button
                        key={sec.id}
                        type="button"
                        onClick={() => {
                          setSelectedSectionId(sec.id);
                          setActiveTab('sections');
                        }}
                        className="w-full text-left p-3 rounded-xl border border-[var(--border-default)] hover:bg-[var(--surface-secondary)] flex items-center justify-between gap-3 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-7 h-7 rounded-lg bg-[var(--surface-secondary)] border border-[var(--border-default)] flex items-center justify-center text-xs font-black shrink-0">
                            #{idx + 1}
                          </span>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[var(--text-primary)] truncate">
                              {sec.title}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              {sec.sectionType === 'SERVICES' ? 'Services' : 'Products'} ·{' '}
                              {sec.layout === 'GRID' ? 'Normal Grid' : 'Horizontal Scroll'} ·{' '}
                              {sec.counts.active}/{sec.counts.total} active items
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <Badge variant="outline" className="text-[10px]">
                            {sec.isActive && sec.isPublished ? 'Live' : 'Draft / Off'}
                          </Badge>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="lg:col-span-5 mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
              <CardContent className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
                      Static Promotional Image Slots
                    </h3>
                    <p className="text-xs text-[var(--text-muted)]">
                      Displayed cleanly below showcase sections without image cropping.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setActiveTab('static-slots')}
                    className="rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Manage Slots
                  </Button>
                </div>

                {staticSlots.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-[var(--border-default)] p-5 text-center space-y-2">
                    <p className="text-xs text-[var(--text-muted)]">
                      No static image slots configured yet.
                    </p>
                    {canEdit && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleOpenCreateSlot}
                        className="rounded-xl text-xs font-bold cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5 mr-1" />
                        Add Static Slot
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {staticSlots.map((slot, idx) => (
                      <div
                        key={slot.id}
                        className="p-2.5 rounded-xl border border-[var(--border-default)] flex items-center gap-3"
                      >
                        <div className="w-16 h-11 rounded-lg border border-[var(--border-default)] bg-[var(--surface-secondary)] overflow-hidden flex items-center justify-center shrink-0">
                          <SafeImage
                            src={slot.imageUrl}
                            alt={slot.altText || slot.name}
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                            #{idx + 1} · {slot.name}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)] truncate">
                            {slot.isActive && slot.isPublished ? 'Published Live' : 'Hidden / Draft'}
                            {slot.destinationUrl ? ` · → ${slot.destinationUrl}` : ''}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: SECTIONS BUILDER */}
      {activeTab === 'sections' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 min-w-0">
          {/* Left: Section Directory */}
          <div className="lg:col-span-4 space-y-3 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
                Homepage Sections ({sections.length})
              </h3>
              {canEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleOpenCreateSection}
                  className="rounded-xl h-8 text-xs font-bold gap-1 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  New Section
                </Button>
              )}
            </div>

            {sections.length === 0 ? (
              <EmptyState
                icon={LayoutList}
                title="No Sections Yet"
                description="Create your first Product or Service showcase section."
                actionLabel={canEdit ? '+ Create New Section' : undefined}
                onAction={canEdit ? handleOpenCreateSection : undefined}
              />
            ) : (
              <div className="space-y-2.5" data-testid="showcase-sections-directory">
                {sections.map((section, idx) => {
                  const isSelected = activeSection?.id === section.id;
                  const TypeIcon = section.sectionType === 'SERVICES' ? Wrench : Package;
                  return (
                    <div
                      key={section.id}
                      draggable={canEdit}
                      onDragStart={() => setDraggedSectionId(section.id)}
                      onDragOver={(e) => {
                        if (canEdit) e.preventDefault();
                      }}
                      onDrop={() => handleDropOnSection(section.id)}
                      onDragEnd={() => setDraggedSectionId(null)}
                      onClick={() => setSelectedSectionId(section.id)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelectedSectionId(section.id);
                        }
                      }}
                      className={cn(
                        'mts-surface-card rounded-2xl border p-3.5 transition-all cursor-pointer space-y-2.5',
                        isSelected
                          ? 'border-slate-900 dark:border-amber-400 bg-[var(--surface-primary)] ring-1 ring-slate-900/15 dark:ring-amber-400/20'
                          : 'border-[var(--border-default)] bg-[var(--surface-primary)] hover:bg-[var(--surface-secondary)]',
                        draggedSectionId === section.id && 'opacity-60'
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2.5 min-w-0">
                          {canEdit && (
                            <GripVertical className="w-4 h-4 text-[var(--text-muted)] mt-1 shrink-0 cursor-grab" />
                          )}
                          <div className="w-8 h-8 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] flex items-center justify-center shrink-0">
                            <TypeIcon className="w-4 h-4 text-[var(--text-primary)]" />
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-extrabold text-[var(--text-primary)] truncate">
                              #{idx + 1} · {section.title}
                            </p>
                            <p className="text-[11px] text-[var(--text-muted)]">
                              {section.sectionType === 'SERVICES' ? 'Services' : 'Products'} ·{' '}
                              {section.layout === 'GRID' ? 'Grid' : 'Horizontal'} ·{' '}
                              {section.counts.total} item{section.counts.total === 1 ? '' : 's'}
                            </p>
                          </div>
                        </div>

                        <Badge
                          variant="outline"
                          className={cn(
                            'text-[10px] font-bold shrink-0',
                            section.isActive && section.isPublished
                              ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                              : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                          )}
                        >
                          {section.isActive && section.isPublished
                            ? 'Live'
                            : !section.isActive
                            ? 'Inactive'
                            : 'Draft'}
                        </Badge>
                      </div>

                      {canEdit && (
                        <div
                          className="flex items-center justify-between gap-1 pt-2 border-t border-[var(--border-subtle)]"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              disabled={mutatingOrder || idx === 0}
                              onClick={() => handleMoveSection(section.id, -1)}
                              aria-label={`Move ${section.title} up`}
                              className="h-7 w-7 rounded-lg cursor-pointer"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              disabled={mutatingOrder || idx === sections.length - 1}
                              onClick={() => handleMoveSection(section.id, 1)}
                              aria-label={`Move ${section.title} down`}
                              className="h-7 w-7 rounded-lg cursor-pointer"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </Button>
                          </div>

                          <div className="flex items-center gap-1">
                            <Tooltip content="Duplicate as Draft" side="top">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                disabled={busyKey === `dup:${section.id}`}
                                onClick={() => handleDuplicateSection(section)}
                                aria-label={`Duplicate ${section.title}`}
                                className="h-7 w-7 rounded-lg cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                              </Button>
                            </Tooltip>
                            <Tooltip content="Edit Section" side="top">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                onClick={() => handleOpenEditSection(section)}
                                aria-label={`Edit ${section.title}`}
                                className="h-7 w-7 rounded-lg cursor-pointer"
                              >
                                <Edit className="w-3.5 h-3.5" />
                              </Button>
                            </Tooltip>
                            <Tooltip content="Delete Section" side="top">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                onClick={() => setDeleteTarget({ kind: 'SECTION', section })}
                                aria-label={`Delete ${section.title}`}
                                className="h-7 w-7 rounded-lg text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </Tooltip>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Active Section Workspace */}
          <div className="lg:col-span-8 space-y-4 min-w-0">
            {!activeSection ? (
              <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
                <CardContent className="p-8 text-center">
                  <p className="text-sm text-[var(--text-muted)]">
                    Select or create a homepage section to configure its layout and items.
                  </p>
                </CardContent>
              </Card>
            ) : (
              <>
                <Card className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]">
                  <CardContent className="p-4 sm:p-5 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-3 border-b border-[var(--border-subtle)]">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-base sm:text-lg font-black text-[var(--text-primary)] truncate">
                            {activeSection.title}
                          </h3>
                          <Badge variant="outline" className="text-[10px] font-bold">
                            {activeSection.sectionType === 'SERVICES' ? 'Services Section' : 'Products Section'}
                          </Badge>
                          {activeSection.maxItems && (
                            <Badge variant="outline" className="text-[10px] font-semibold">
                              Max {activeSection.maxItems} displayed
                            </Badge>
                          )}
                        </div>
                        {activeSection.subtitle && (
                          <p className="text-xs text-[var(--text-secondary)]">
                            {activeSection.subtitle}
                          </p>
                        )}
                      </div>

                      {canEdit && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleOpenEditSection(activeSection)}
                          className="rounded-xl h-8 text-xs font-bold gap-1.5 shrink-0 cursor-pointer"
                        >
                          <Edit className="w-3.5 h-3.5" />
                          Edit Section Settings
                        </Button>
                      )}
                    </div>

                    {/* Quick Controls Bar: Layout + Visibility + Publish + Add Items */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-0.5">
                          <button
                            type="button"
                            disabled={!canEdit || busyKey === `section:${activeSection.id}`}
                            onClick={() =>
                              activeSection.layout !== 'HORIZONTAL' &&
                              handleQuickUpdateSection(activeSection, { layout: 'HORIZONTAL' })
                            }
                            className={cn(
                              'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-60',
                              activeSection.layout === 'HORIZONTAL'
                                ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xs'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                            )}
                          >
                            <Rows3 className="w-3.5 h-3.5" />
                            Horizontal
                          </button>
                          <button
                            type="button"
                            disabled={!canEdit || busyKey === `section:${activeSection.id}`}
                            onClick={() =>
                              activeSection.layout !== 'GRID' &&
                              handleQuickUpdateSection(activeSection, { layout: 'GRID' })
                            }
                            className={cn(
                              'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer disabled:opacity-60',
                              activeSection.layout === 'GRID'
                                ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] shadow-2xs'
                                : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                            )}
                          >
                            <LayoutGrid className="w-3.5 h-3.5" />
                            Normal Grid
                          </button>
                        </div>

                        <div className="flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5">
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            Active
                          </span>
                          <Switch
                            checked={activeSection.isActive}
                            disabled={!canEdit || busyKey === `section:${activeSection.id}`}
                            onCheckedChange={(checked) =>
                              handleQuickUpdateSection(activeSection, { isActive: checked })
                            }
                            aria-label="Toggle section active"
                          />
                        </div>

                        <div className="flex items-center gap-2 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 py-1.5">
                          <span className="text-xs font-semibold text-[var(--text-primary)]">
                            Published
                          </span>
                          <Switch
                            checked={activeSection.isPublished}
                            disabled={!canEdit || busyKey === `section:${activeSection.id}`}
                            onCheckedChange={(checked) =>
                              handleQuickUpdateSection(activeSection, { isPublished: checked })
                            }
                            aria-label="Toggle section published"
                          />
                        </div>
                      </div>

                      {canEdit && (
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={handleOpenAddExisting}
                            className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
                          >
                            {activeSection.sectionType === 'SERVICES' ? (
                              <Wrench className="w-3.5 h-3.5" />
                            ) : (
                              <ShoppingBag className="w-3.5 h-3.5" />
                            )}
                            {activeSection.sectionType === 'SERVICES'
                              ? '+ Add Existing Services'
                              : '+ Add Existing Products'}
                          </Button>
                          <Button
                            type="button"
                            variant="accent"
                            size="sm"
                            onClick={handleOpenManualCreate}
                            className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            + Add Manual Item
                          </Button>
                        </div>
                      )}
                    </div>
                  </CardContent>
                </Card>

                {/* Filter Bar inside Active Section */}
                {activeSection.items.length > 0 && (
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="relative flex-1 max-w-md">
                      <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <Input
                        value={itemSearch}
                        onChange={(e) => setItemSearch(e.target.value)}
                        placeholder={`Search items in "${activeSection.title}"...`}
                        className="pl-9 h-9 rounded-xl text-xs"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      {(
                        [
                          { id: 'ALL', label: `All (${activeSection.items.length})` },
                          {
                            id: 'EXISTING',
                            label:
                              activeSection.sectionType === 'SERVICES'
                                ? `Repair Catalog (${activeSection.counts.existingServices})`
                                : `Shop Catalog (${activeSection.counts.existingProducts})`,
                          },
                          { id: 'MANUAL', label: `Manual (${activeSection.counts.manualItems})` },
                        ] as const
                      ).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setItemSourceFilter(f.id)}
                          className={cn(
                            'px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer',
                            itemSourceFilter === f.id
                              ? 'bg-[var(--text-primary)] text-[var(--surface-primary)] border-[var(--text-primary)]'
                              : 'bg-[var(--surface-primary)] text-[var(--text-secondary)] border-[var(--border-default)] hover:bg-[var(--surface-hover)]'
                          )}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Section Items List */}
                {activeSection.items.length === 0 ? (
                  <EmptyState
                    icon={activeSection.sectionType === 'SERVICES' ? Wrench : Package}
                    title={`No Items in "${activeSection.title}"`}
                    description={
                      activeSection.sectionType === 'SERVICES'
                        ? 'Select active Repair Services or add a custom manual service card to populate this section.'
                        : 'Select Shop catalog products or add a custom manual product card to populate this section.'
                    }
                    actionLabel={
                      canEdit
                        ? activeSection.sectionType === 'SERVICES'
                          ? 'Add Existing Services'
                          : 'Add Existing Products'
                        : undefined
                    }
                    onAction={canEdit ? handleOpenAddExisting : undefined}
                  />
                ) : filteredActiveItems.length === 0 ? (
                  <EmptyState
                    icon={Search}
                    title="No Matching Items"
                    description="Clear your search query or source filter to view items in this section."
                    actionLabel="Clear Filters"
                    onAction={() => {
                      setItemSearch('');
                      setItemSourceFilter('ALL');
                    }}
                  />
                ) : (
                  <div className="space-y-3" data-testid="homepage-showcase-items-list">
                    {filteredActiveItems.map((item) => {
                      const globalIndex = activeSection.items.findIndex((i) => i.id === item.id);
                      const sourceUnavailable =
                        item.itemType !== 'MANUAL' && !item.isSourceAvailable;
                      const isServiceItem =
                        activeSection.sectionType === 'SERVICES' ||
                        item.itemType === 'EXISTING_SERVICE' ||
                        item.itemKind === 'SERVICE';
                      const catInfo = getCategoryInfo(item.category || '', item.title);
                      const CatIcon = catInfo.icon;

                      return (
                        <div
                          key={item.id}
                          draggable={canEdit && itemSourceFilter === 'ALL' && !itemSearch.trim()}
                          onDragStart={() => setDraggedItemId(item.id)}
                          onDragOver={(e) => {
                            if (canEdit && itemSourceFilter === 'ALL' && !itemSearch.trim()) {
                              e.preventDefault();
                            }
                          }}
                          onDrop={() => handleDropOnItem(item.id)}
                          onDragEnd={() => setDraggedItemId(null)}
                          className={cn(
                            'mts-surface-card rounded-2xl border bg-[var(--surface-primary)] p-3.5 transition-colors',
                            item.isActive && !sourceUnavailable
                              ? 'border-[var(--border-default)]'
                              : 'border-[var(--border-subtle)] opacity-85',
                            draggedItemId === item.id && 'ring-2 ring-[var(--accent-primary)]'
                          )}
                        >
                          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0 flex-1">
                              {canEdit && (
                                <div className="hidden sm:flex items-center justify-center pt-2 text-[var(--text-muted)] cursor-grab shrink-0">
                                  <GripVertical className="w-4 h-4" />
                                </div>
                              )}

                              <div className="w-8 h-8 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] flex items-center justify-center text-xs font-black text-[var(--text-primary)] shrink-0 mt-0.5">
                                #{globalIndex + 1}
                              </div>

                              <div className="w-14 h-14 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] overflow-hidden flex items-center justify-center shrink-0">
                                {item.imageUrl ? (
                                  <SafeImage
                                    src={item.imageUrl}
                                    alt={item.title}
                                    className="w-full h-full object-contain p-1"
                                  />
                                ) : isServiceItem ? (
                                  <CatIcon className={cn('w-5 h-5', catInfo.iconClass)} />
                                ) : (
                                  <Package className="w-5 h-5 text-[var(--text-muted)] opacity-50" />
                                )}
                              </div>

                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <h4 className="text-sm font-extrabold text-[var(--text-primary)] truncate max-w-full">
                                    {item.title}
                                  </h4>
                                  <Badge variant="outline" className="text-[10px] font-bold">
                                    {item.itemType === 'EXISTING_PRODUCT'
                                      ? 'Shop Product'
                                      : item.itemType === 'EXISTING_SERVICE'
                                      ? 'Repair Service'
                                      : 'Manual Item'}
                                  </Badge>
                                  <Badge
                                    variant="outline"
                                    className={cn(
                                      'text-[10px] font-bold',
                                      item.isActive
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                                        : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                                    )}
                                  >
                                    {item.isActive ? 'Active' : 'Hidden'}
                                  </Badge>
                                  {sourceUnavailable && (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] font-bold bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800"
                                    >
                                      Source {item.sourceStatus || 'Unavailable'} · Hidden Publicly
                                    </Badge>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
                                  {(item.brand || item.model) && (
                                    <span>{[item.brand, item.model].filter(Boolean).join(' ')}</span>
                                  )}
                                  {item.category && <span>{item.category}</span>}
                                  {item.showPrice && typeof item.price === 'number' && item.price > 0 ? (
                                    <span className="font-bold text-[var(--text-primary)]">
                                      {item.priceType === 'STARTING_FROM' ? 'From ' : ''}
                                      {formatNPR(item.price, { decimals: 0 })}
                                      {typeof item.originalPrice === 'number' &&
                                        item.originalPrice > item.price && (
                                          <span className="ml-1.5 text-[11px] font-normal text-[var(--text-muted)] line-through">
                                            {formatNPR(item.originalPrice, { decimals: 0 })}
                                          </span>
                                        )}
                                    </span>
                                  ) : item.priceType === 'ON_INSPECTION' ? (
                                    <span>On Inspection</span>
                                  ) : item.priceType === 'CONTACT_FOR_PRICE' ? (
                                    <span>Contact for Price</span>
                                  ) : item.priceLabel ? (
                                    <span>{item.priceLabel}</span>
                                  ) : null}
                                  {item.destinationUrl && (
                                    <span className="text-[11px] font-mono text-[var(--text-muted)] truncate max-w-[200px]">
                                      → {item.destinationUrl}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-[var(--border-subtle)]">
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                disabled={!canEdit || mutatingOrder || globalIndex <= 0}
                                onClick={() => handleMoveItem(item.id, -1)}
                                aria-label={`Move ${item.title} up`}
                                className="h-8 w-8 rounded-xl cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                disabled={
                                  !canEdit ||
                                  mutatingOrder ||
                                  globalIndex >= activeSection.items.length - 1
                                }
                                onClick={() => handleMoveItem(item.id, 1)}
                                aria-label={`Move ${item.title} down`}
                                className="h-8 w-8 rounded-xl cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </Button>

                              <div className="px-1 flex items-center">
                                <Switch
                                  checked={item.isActive}
                                  disabled={!canEdit || busyKey === `item:${item.id}`}
                                  onCheckedChange={() =>
                                    handleToggleItemStatus(activeSection.id, item)
                                  }
                                  aria-label={`Toggle ${item.title} active`}
                                />
                              </div>

                              {item.itemType === 'EXISTING_PRODUCT' ? (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => navigate('/dashboard/shop/products')}
                                  className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                                >
                                  <ShoppingBag className="w-3.5 h-3.5" />
                                  Catalog
                                </Button>
                              ) : item.itemType === 'EXISTING_SERVICE' ? (
                                canEdit && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleOpenEditItem(item)}
                                    className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                                  >
                                    <Images className="w-3.5 h-3.5" />
                                    Image
                                  </Button>
                                )
                              ) : (
                                canEdit && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => handleOpenEditItem(item)}
                                    className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                                  >
                                    <Edit className="w-3.5 h-3.5" />
                                    Edit
                                  </Button>
                                )
                              )}

                              {canEdit && (
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="icon"
                                  onClick={() =>
                                    setDeleteTarget({
                                      kind: 'ITEM',
                                      sectionId: activeSection.id,
                                      item,
                                    })
                                  }
                                  aria-label={`Remove ${item.title}`}
                                  className="h-8 w-8 rounded-xl text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: STATIC IMAGE SLOTS */}
      {activeTab === 'static-slots' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4">
            <div className="space-y-0.5">
              <h3 className="text-sm font-extrabold text-[var(--text-primary)]">
                Static Promotional Image Slots
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                Displayed cleanly below your active showcase sections with full natural proportions (no cropping), supporting optional mobile portrait overrides and click links.
              </p>
            </div>
            {canEdit && (
              <Button
                type="button"
                variant="accent"
                size="sm"
                onClick={handleOpenCreateSlot}
                className="rounded-xl h-9 text-xs font-bold gap-1.5 shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                + Add Static Image Slot
              </Button>
            )}
          </div>

          {staticSlots.length === 0 ? (
            <EmptyState
              icon={ImageIcon}
              title="No Static Image Slots Yet"
              description="Upload a promotional graphic or banner to display below your homepage Product and Service showcase sections."
              actionLabel={canEdit ? '+ Add Static Image Slot' : undefined}
              onAction={canEdit ? handleOpenCreateSlot : undefined}
            />
          ) : (
            <div className="space-y-3" data-testid="showcase-static-slots-list">
              {staticSlots.map((slot, idx) => (
                <Card
                  key={slot.id}
                  className="mts-surface-card rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)]"
                >
                  <CardContent className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 min-w-0 flex-1">
                      <div className="w-full sm:w-44 h-24 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] overflow-hidden flex items-center justify-center shrink-0">
                        <SafeImage
                          src={slot.imageUrl}
                          alt={slot.altText || slot.name}
                          className="w-full h-full object-contain"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-black text-[var(--text-muted)]">
                            #{idx + 1}
                          </span>
                          <h4 className="text-sm font-extrabold text-[var(--text-primary)] truncate">
                            {slot.name}
                          </h4>
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-[10px] font-bold',
                              slot.isActive && slot.isPublished
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                                : 'bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
                            )}
                          >
                            {slot.isActive && slot.isPublished
                              ? 'Published Live'
                              : !slot.isActive
                              ? 'Inactive'
                              : 'Draft'}
                          </Badge>
                          {slot.mobileImageUrl && (
                            <Badge variant="outline" className="text-[10px]">
                              Mobile Image Set
                            </Badge>
                          )}
                        </div>

                        {slot.heading && (
                          <p className="text-xs font-semibold text-[var(--text-primary)] truncate">
                            Caption: {slot.heading}
                          </p>
                        )}
                        {slot.description && (
                          <p className="text-xs text-[var(--text-muted)] line-clamp-2">
                            {slot.description}
                          </p>
                        )}
                        {slot.destinationUrl && (
                          <p className="text-[11px] font-mono text-[var(--text-muted)] truncate">
                            → {slot.destinationUrl}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 shrink-0 pt-2 md:pt-0 border-t md:border-t-0 border-[var(--border-subtle)]">
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        disabled={!canEdit || mutatingOrder || idx === 0}
                        onClick={() => handleMoveSlot(slot.id, -1)}
                        aria-label={`Move ${slot.name} up`}
                        className="h-8 w-8 rounded-xl cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        disabled={!canEdit || mutatingOrder || idx === staticSlots.length - 1}
                        onClick={() => handleMoveSlot(slot.id, 1)}
                        aria-label={`Move ${slot.name} down`}
                        className="h-8 w-8 rounded-xl cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </Button>

                      <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
                        <span className="text-[11px] font-semibold">Active</span>
                        <Switch
                          checked={slot.isActive}
                          disabled={!canEdit || busyKey === `slot:${slot.id}`}
                          onCheckedChange={(checked) =>
                            handleToggleSlotFlag(slot, { isActive: checked })
                          }
                          aria-label={`Toggle ${slot.name} active`}
                        />
                      </div>

                      <div className="flex items-center gap-1.5 px-2 py-1 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
                        <span className="text-[11px] font-semibold">Publish</span>
                        <Switch
                          checked={slot.isPublished}
                          disabled={!canEdit || busyKey === `slot:${slot.id}`}
                          onCheckedChange={(checked) =>
                            handleToggleSlotFlag(slot, { isPublished: checked })
                          }
                          aria-label={`Toggle ${slot.name} published`}
                        />
                      </div>

                      {canEdit && (
                        <>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenEditSlot(slot)}
                            className="h-8 rounded-xl text-xs font-bold gap-1 cursor-pointer"
                          >
                            <Edit className="w-3.5 h-3.5" />
                            Edit
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            onClick={() => setDeleteTarget({ kind: 'SLOT', slot })}
                            aria-label={`Delete ${slot.name}`}
                            className="h-8 w-8 rounded-xl text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </>
                      )}
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 4: LIVE PREVIEW */}
      {activeTab === 'preview' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-[var(--text-primary)] mr-1">
                Viewport:
              </span>
              {(
                [
                  { id: 'mobile', label: 'Mobile (390px)', icon: Smartphone },
                  { id: 'tablet', label: 'Tablet (768px)', icon: Tablet },
                  { id: 'desktop', label: 'Desktop (Full)', icon: Monitor },
                ] as const
              ).map((vp) => {
                const VpIcon = vp.icon;
                return (
                  <button
                    key={vp.id}
                    type="button"
                    onClick={() => setPreviewViewport(vp.id)}
                    className={cn(
                      'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer',
                      previewViewport === vp.id
                        ? 'bg-[var(--surface-primary)] text-[var(--text-primary)] border-[var(--text-primary)]'
                        : 'border-[var(--border-default)] text-[var(--text-secondary)] hover:bg-[var(--surface-primary)]'
                    )}
                  >
                    <VpIcon className="w-3.5 h-3.5" />
                    {vp.label}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)]">
                Include Active Drafts
              </span>
              <Switch
                checked={previewIncludeDrafts}
                onCheckedChange={setPreviewIncludeDrafts}
                aria-label="Include active draft sections in preview"
              />
            </div>
          </div>

          <div className="overflow-x-auto pb-4">
            <div
              className={cn(
                'mx-auto rounded-3xl border border-[var(--border-default)] bg-[#F8FAFC] dark:bg-[#090D16] p-4 sm:p-6 lg:p-8 space-y-12 transition-all',
                previewViewport === 'mobile'
                  ? 'w-[390px] max-w-full'
                  : previewViewport === 'tablet'
                  ? 'w-[768px] max-w-full'
                  : 'w-full'
              )}
            >
              {previewSections.length === 0 && previewSlots.length === 0 ? (
                <div className="py-12 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#1E293B] dark:text-[#F8FAFC]">
                    Nothing Visible in Public Homepage Showcase
                  </p>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Activate and publish at least one populated section or static image slot to preview it here.
                  </p>
                </div>
              ) : (
                <>
                  {previewSections.map((sec) => (
                    <HomepageShowcaseSectionView
                      key={sec.id}
                      section={sec}
                      failedImageKeys={previewFailedKeys}
                      onImageError={handlePreviewImageError}
                    />
                  ))}

                  {previewSlots.length > 0 && (
                    <ShowcaseStaticSlotsBlock
                      slots={previewSlots}
                      failedImageKeys={previewFailedKeys}
                      onImageError={handlePreviewImageError}
                    />
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* MODALS & CONFIRMATION */}
      <ShowcaseSectionFormDialog
        open={sectionModalOpen}
        onOpenChange={setSectionModalOpen}
        editingSection={editingSection}
        saving={savingSection}
        onSubmit={handleSubmitSectionForm}
      />

      <ShowcaseExistingProductPickerDialog
        open={productPickerOpen}
        onOpenChange={setProductPickerOpen}
        sectionTitle={activeSection?.title || 'Section'}
        products={catalogProducts}
        categories={catalogCategories}
        loadingCatalog={loadingCatalog}
        existingProductIdsInSection={existingProductIdsInActiveSection}
        submitting={addingExisting}
        onAddProducts={handleAddSelectedProducts}
      />

      <ShowcaseExistingServicePickerDialog
        open={servicePickerOpen}
        onOpenChange={setServicePickerOpen}
        sectionTitle={activeSection?.title || 'Section'}
        services={catalogServices}
        loadingServices={loadingServices}
        existingServiceIdsInSection={existingServiceIdsInActiveSection}
        submitting={addingExisting}
        onAddServices={handleAddSelectedServices}
      />

      <ShowcaseManualItemDialog
        open={manualDialogOpen}
        onOpenChange={setManualDialogOpen}
        sectionType={activeSection?.sectionType || 'PRODUCTS'}
        editingItem={editingItem}
        catalogProducts={catalogProducts}
        mediaAssets={mediaAssets}
        loadingMedia={loadingMedia}
        onRequestMediaLibrary={handleRequestMediaLibrary}
        saving={savingManualItem}
        onSubmit={handleSubmitManualItem}
      />

      <ShowcaseStaticSlotDialog
        open={slotDialogOpen}
        onOpenChange={setSlotDialogOpen}
        editingSlot={editingSlot}
        mediaAssets={mediaAssets}
        loadingMedia={loadingMedia}
        onRequestMediaLibrary={handleRequestMediaLibrary}
        saving={savingSlot}
        onSubmit={handleSubmitSlot}
      />

      <DestructiveConfirmDialog
        open={Boolean(deleteTarget)}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={deleteCopy.title}
        description={deleteCopy.description}
        confirmButtonText={deleteCopy.label}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
}
