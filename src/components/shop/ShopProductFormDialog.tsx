import React, { useState, useEffect, useRef } from 'react';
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
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { api } from '@/services/api';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import {
  slugifyShopText,
  SHOP_AVAILABILITY_LABELS,
  SHOP_PRODUCT_STATUS_LABELS,
  type ShopAvailabilityStatus,
  type ShopCategoryRecord,
  type ShopMediaRecord,
  type ShopProductFaqItem,
  type ShopProductImage,
  type ShopProductRecord,
  type ShopProductSpecItem,
  type ShopProductStatus,
  type ShopRoleCapabilities,
} from '@/types/shop';
import {
  buildDefaultShopProductSeo,
  validateShopProductSeoAeo,
  resolveAbsoluteSeoImageUrl,
  SITE_URL,
} from '@/lib/seo';
import { uploadOptimizedShopImage } from '@/lib/shopImageOptimizer';
import {
  Loader2,
  Upload,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  Star,
  Image as ImageIcon,
  Images,
  SlidersHorizontal,
  DollarSign,
  FileText,
  Check,
  RefreshCw,
  SearchCheck,
  Globe,
  HelpCircle,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';

interface ShopProductFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: ShopProductRecord | null;
  categories: ShopCategoryRecord[];
  capabilities: ShopRoleCapabilities;
  onSaved: (saved: ShopProductRecord) => void;
  initialTab?: FormTab;
}

type FormTab = 'basic' | 'images' | 'specs' | 'pricing' | 'seo';

export function ShopProductFormDialog({
  open,
  onOpenChange,
  product,
  categories,
  capabilities,
  onSaved,
  initialTab = 'basic',
}: ShopProductFormDialogProps) {
  const isEditing = Boolean(product?.id);
  const [activeTab, setActiveTab] = useState<FormTab>(initialTab);
  const [submitting, setSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);

  // Media library picker state
  const [showMediaPicker, setShowMediaPicker] = useState(false);
  const [libraryAssets, setLibraryAssets] = useState<ShopMediaRecord[]>([]);
  const [loadingLibrary, setLoadingLibrary] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetIdxRef = useRef<number | null>(null);

  // Basic Info
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [sku, setSku] = useState('');
  const [categoryId, setCategoryId] = useState<string>('');
  const [categoryName, setCategoryName] = useState<string>('General');
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [shortDescription, setShortDescription] = useState('');
  const [fullDescription, setFullDescription] = useState('');
  const [status, setStatus] = useState<ShopProductStatus>('DRAFT');
  const [isFeatured, setIsFeatured] = useState(false);
  const [isBestSeller, setIsBestSeller] = useState(false);

  // Images
  const [galleryImages, setGalleryImages] = useState<ShopProductImage[]>([]);

  // Specifications
  const [specItems, setSpecItems] = useState<ShopProductSpecItem[]>([]);
  const [deviceCompatibility, setDeviceCompatibility] = useState('');
  const [technicalDetails, setTechnicalDetails] = useState('');
  const [packageContents, setPackageContents] = useState('');
  const [condition, setCondition] = useState('');
  const [qualityGrade, setQualityGrade] = useState('');
  const [warrantyInfo, setWarrantyInfo] = useState('');
  const [notes, setNotes] = useState('');

  // Price & Availability
  const [showPublicPrice, setShowPublicPrice] = useState(false);
  const [price, setPrice] = useState<string>('0');
  const [discountPrice, setDiscountPrice] = useState<string>('');
  const [priceLabel, setPriceLabel] = useState('');
  const [availabilityStatus, setAvailabilityStatus] = useState<ShopAvailabilityStatus>('IN_STOCK');
  const [trackStock, setTrackStock] = useState(false);
  const [stockQuantity, setStockQuantity] = useState<string>('0');
  const [customEnquiryMessage, setCustomEnquiryMessage] = useState('');

  // SEO & AEO
  const [seoTitle, setSeoTitle] = useState('');
  const [seoMetaDescription, setSeoMetaDescription] = useState('');
  const [seoCanonicalUrl, setSeoCanonicalUrl] = useState('');
  const [focusKeyword, setFocusKeyword] = useState('');
  const [secondaryKeywords, setSecondaryKeywords] = useState('');
  const [ogTitle, setOgTitle] = useState('');
  const [ogDescription, setOgDescription] = useState('');
  const [ogImageUrl, setOgImageUrl] = useState('');
  const [noIndex, setNoIndex] = useState(false);
  const [aeoDirectAnswer, setAeoDirectAnswer] = useState('');
  const [aeoFaqs, setAeoFaqs] = useState<ShopProductFaqItem[]>([]);

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialTab || 'basic');
    setShowMediaPicker(false);

    if (product) {
      setSlugTouched(true);
      setName(product.name || '');
      setSlug(product.slug || '');
      setSku(product.sku || '');
      setCategoryId(product.categoryId || '');
      setCategoryName(product.category || categories[0]?.name || 'General');
      setBrand(product.brand || '');
      setModel(product.model || '');
      setShortDescription(product.shortDescription || '');
      setFullDescription(product.fullDescription || product.description || '');
      setStatus(product.status || 'DRAFT');
      setIsFeatured(Boolean(product.isFeatured));
      setIsBestSeller(Boolean(product.isBestSeller));

      const initialGallery = product.galleryImages?.length
        ? product.galleryImages
        : product.imageUrl
        ? [{ id: `img-${Date.now()}`, url: product.imageUrl, altText: product.name, caption: '', sortOrder: 0, isMain: true }]
        : [];
      setGalleryImages(initialGallery);

      const sp = product.specifications || { items: [] };
      setSpecItems(Array.isArray(sp.items) ? sp.items : []);
      setDeviceCompatibility(sp.deviceCompatibility || '');
      setTechnicalDetails(sp.technicalDetails || '');
      setPackageContents(sp.packageContents || '');
      setCondition(sp.condition || '');
      setQualityGrade(sp.qualityGrade || '');
      setWarrantyInfo(sp.warrantyInfo || '');
      setNotes(sp.notes || '');

      setShowPublicPrice(Boolean(product.showPublicPrice));
      setPrice(product.price != null ? String(product.price) : '0');
      setDiscountPrice(product.discountPrice != null && product.discountPrice > 0 ? String(product.discountPrice) : '');
      setPriceLabel(product.priceLabel || '');
      setAvailabilityStatus(product.availabilityStatus || 'IN_STOCK');
      setTrackStock(Boolean(product.trackStock));
      setStockQuantity(product.stockQuantity != null ? String(product.stockQuantity) : '0');
      setCustomEnquiryMessage(product.customEnquiryMessage || '');

      setSeoTitle(product.seoTitle || '');
      setSeoMetaDescription(product.seoMetaDescription || '');
      setSeoCanonicalUrl(product.seoCanonicalUrl || '');
      setFocusKeyword(product.focusKeyword || '');
      setSecondaryKeywords(product.secondaryKeywords || '');
      setOgTitle(product.ogTitle || '');
      setOgDescription(product.ogDescription || '');
      setOgImageUrl(product.ogImageUrl || '');
      setNoIndex(Boolean(product.noIndex));
      setAeoDirectAnswer(product.aeoDirectAnswer || '');
      setAeoFaqs(Array.isArray(product.aeoFaqs) ? product.aeoFaqs : []);
    } else {
      const defaultCat = categories.find((c) => !c.isArchived && c.status === 'ACTIVE') || categories[0];
      setSlugTouched(false);
      setName('');
      setSlug('');
      setSku('');
      setCategoryId(defaultCat?.id || '');
      setCategoryName(defaultCat?.name || 'General');
      setBrand('');
      setModel('');
      setShortDescription('');
      setFullDescription('');
      setStatus('DRAFT');
      setIsFeatured(false);
      setIsBestSeller(false);
      setGalleryImages([]);
      setSpecItems([]);
      setDeviceCompatibility('');
      setTechnicalDetails('');
      setPackageContents('');
      setCondition('');
      setQualityGrade('');
      setWarrantyInfo('');
      setNotes('');
      setShowPublicPrice(false);
      setPrice('0');
      setDiscountPrice('');
      setPriceLabel('');
      setAvailabilityStatus('IN_STOCK');
      setTrackStock(false);
      setStockQuantity('0');
      setCustomEnquiryMessage('');

      setSeoTitle('');
      setSeoMetaDescription('');
      setSeoCanonicalUrl('');
      setFocusKeyword('');
      setSecondaryKeywords('');
      setOgTitle('');
      setOgDescription('');
      setOgImageUrl('');
      setNoIndex(false);
      setAeoDirectAnswer('');
      setAeoFaqs([]);
    }
  }, [open, product, categories, initialTab]);

  const handleNameChange = (val: string) => {
    setName(val);
    if (!slugTouched && !isEditing) {
      setSlug(slugifyShopText(val));
    }
  };

  const handleCategoryChange = (selectedId: string) => {
    setCategoryId(selectedId);
    const match = categories.find((c) => c.id === selectedId);
    if (match) {
      setCategoryName(match.name);
    }
  };

  const handleFileUploadChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (files.length === 0) return;

    const replaceIdx = replaceTargetIdxRef.current;
    replaceTargetIdxRef.current = null;

    setUploadingImage(true);
    try {
      if (replaceIdx !== null && files[0]) {
        const media = await uploadOptimizedShopImage(files[0], {
          entityType: 'PRODUCT',
          entityId: product?.id || null,
          altText: galleryImages[replaceIdx]?.altText || name || 'Product image',
          caption: galleryImages[replaceIdx]?.caption || '',
        });
        setGalleryImages((prev) =>
          prev.map((img, i) =>
            i === replaceIdx
              ? {
                  ...img,
                  mediaId: media.id,
                  url: media.url,
                  altText: img.altText || media.altText || name || 'Product image',
                }
              : img
          )
        );
        toast.success('Image replaced & optimized');
      } else {
        const uploadedItems: ShopProductImage[] = [];
        for (let i = 0; i < files.length; i++) {
          const media = await uploadOptimizedShopImage(files[i], {
            entityType: 'PRODUCT',
            entityId: product?.id || null,
            altText: name || files[i].name.replace(/\.[^.]+$/, ''),
          });
          uploadedItems.push({
            id: `img-${Date.now()}-${i}`,
            mediaId: media.id,
            url: media.url,
            altText: media.altText || name || 'Product image',
            caption: media.caption || '',
            sortOrder: galleryImages.length + i,
            isMain: galleryImages.length === 0 && i === 0,
          });
        }
        setGalleryImages((prev) => {
          const next = [...prev, ...uploadedItems];
          if (!next.some((item) => item.isMain) && next.length > 0) {
            next[0] = { ...next[0], isMain: true };
          }
          return next.map((item, idx) => ({ ...item, sortOrder: idx }));
        });
        toast.success(`Uploaded ${uploadedItems.length} optimized image${uploadedItems.length > 1 ? 's' : ''}`);
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to upload image');
    } finally {
      setUploadingImage(false);
    }
  };

  const openMediaLibraryPicker = async () => {
    setShowMediaPicker((prev) => !prev);
    if (libraryAssets.length > 0) return;
    setLoadingLibrary(true);
    try {
      const res = await api.get<{ media: ShopMediaRecord[] }>('/shop/media?limit=60');
      setLibraryAssets(res.media || []);
    } catch (err: any) {
      toast.error(err?.message || 'Unable to load media library');
    } finally {
      setLoadingLibrary(false);
    }
  };

  const addMediaFromLibrary = (asset: ShopMediaRecord) => {
    setGalleryImages((prev) => {
      if (prev.some((g) => g.url === asset.url)) {
        toast.info('This image is already in the gallery');
        return prev;
      }
      const next: ShopProductImage[] = [
        ...prev,
        {
          id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          mediaId: asset.id,
          url: asset.url,
          altText: asset.altText || name || 'Product image',
          caption: asset.caption || '',
          sortOrder: prev.length,
          isMain: prev.length === 0,
        },
      ];
      return next;
    });
    toast.success('Added image from Media Library');
  };

  const setMainImage = (idx: number) => {
    setGalleryImages((prev) =>
      prev.map((img, i) => ({
        ...img,
        isMain: i === idx,
      }))
    );
  };

  const moveImage = (idx: number, direction: -1 | 1) => {
    const targetIdx = idx + direction;
    setGalleryImages((prev) => {
      if (targetIdx < 0 || targetIdx >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(targetIdx, 0, moved);
      return copy.map((img, i) => ({ ...img, sortOrder: i }));
    });
  };

  const removeImage = (idx: number) => {
    setGalleryImages((prev) => {
      const remaining = prev.filter((_, i) => i !== idx);
      if (remaining.length > 0 && !remaining.some((img) => img.isMain)) {
        remaining[0] = { ...remaining[0], isMain: true };
      }
      return remaining.map((img, i) => ({ ...img, sortOrder: i }));
    });
  };

  const addSpecRow = () => {
    setSpecItems((prev) => [
      ...prev,
      { id: `spec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, name: '', value: '' },
    ]);
  };

  const updateSpecRow = (id: string, field: 'name' | 'value', val: string) => {
    setSpecItems((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: val } : row)));
  };

  const removeSpecRow = (id: string) => {
    setSpecItems((prev) => prev.filter((row) => row.id !== id));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setActiveTab('basic');
      toast.error('Product title is required.');
      return;
    }

    const parsedPrice = Number(price || 0);
    const parsedDiscount = discountPrice.trim() ? Number(discountPrice) : null;
    const parsedStock = Number(stockQuantity || 0);

    if (showPublicPrice && (!Number.isFinite(parsedPrice) || parsedPrice < 0)) {
      setActiveTab('pricing');
      toast.error('Please enter a valid non-negative price.');
      return;
    }

    const mainImg = galleryImages.find((img) => img.isMain) || galleryImages[0] || null;

    const payload: Record<string, any> = {
      name: name.trim(),
      slug: (slug.trim() || slugifyShopText(name)).trim(),
      sku: sku.trim() || null,
      categoryId: categoryId || null,
      category: categoryName || 'General',
      brand: brand.trim() || null,
      model: model.trim() || null,
      shortDescription: shortDescription.trim() || null,
      fullDescription: fullDescription.trim() || null,
      isFeatured,
      isBestSeller,
      imageUrl: mainImg?.url || null,
      galleryImages: galleryImages.map((img, idx) => ({ ...img, sortOrder: idx })),
      specifications: {
        items: specItems.filter((s) => s.name.trim() || s.value.trim()),
        deviceCompatibility: deviceCompatibility.trim() || undefined,
        technicalDetails: technicalDetails.trim() || undefined,
        packageContents: packageContents.trim() || undefined,
        condition: condition.trim() || undefined,
        qualityGrade: qualityGrade.trim() || undefined,
        warrantyInfo: warrantyInfo.trim() || undefined,
        notes: notes.trim() || undefined,
      },
      showPublicPrice,
      price: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : 0,
      discountPrice: parsedDiscount !== null && Number.isFinite(parsedDiscount) && parsedDiscount > 0 ? parsedDiscount : null,
      priceLabel: priceLabel.trim() || null,
      availabilityStatus,
      trackStock,
      stockQuantity: Number.isFinite(parsedStock) && parsedStock >= 0 ? Math.trunc(parsedStock) : 0,
      customEnquiryMessage: customEnquiryMessage.trim() || null,
      seoTitle: seoTitle.trim() || null,
      seoMetaDescription: seoMetaDescription.trim() || null,
      seoCanonicalUrl: seoCanonicalUrl.trim() || null,
      focusKeyword: focusKeyword.trim() || null,
      secondaryKeywords: secondaryKeywords.trim() || null,
      ogTitle: ogTitle.trim() || null,
      ogDescription: ogDescription.trim() || null,
      ogImageUrl: ogImageUrl.trim() || null,
      noIndex,
      aeoDirectAnswer: aeoDirectAnswer.trim() || null,
      aeoFaqs: aeoFaqs
        .filter((item) => item.question.trim() && item.answer.trim())
        .map((item, idx) => ({
          id: item.id || `faq-${Date.now()}-${idx}`,
          question: item.question.trim(),
          answer: item.answer.trim(),
        })),
    };

    if (capabilities.canPublishProducts) {
      payload.status = status;
    }

    setSubmitting(true);
    try {
      const response = isEditing
        ? await api.put<{ product: ShopProductRecord }>(`/shop/products/${product!.id}`, payload)
        : await api.post<{ product: ShopProductRecord }>('/shop/products', payload);

      toast.success(isEditing ? 'Product updated successfully' : 'Product created successfully');
      onSaved(response.product);
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save product');
    } finally {
      setSubmitting(false);
    }
  };

  const addFaqRow = () => {
    setAeoFaqs((prev) => [
      ...prev,
      { id: `faq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, question: '', answer: '' },
    ]);
  };

  const updateFaqRow = (id: string, field: 'question' | 'answer', val: string) => {
    setAeoFaqs((prev) => prev.map((row) => (row.id === id ? { ...row, [field]: val } : row)));
  };

  const removeFaqRow = (id: string) => {
    setAeoFaqs((prev) => prev.filter((row) => row.id !== id));
  };

  const mainGalleryImg = galleryImages.find((img) => img.isMain) || galleryImages[0] || null;
  const resolvedSlug = (slug.trim() || slugifyShopText(name || 'product')).trim();

  const handleAutoGenerateSeo = () => {
    if (!name.trim()) {
      toast.error('Enter a Product Title first to generate SEO & AEO defaults.');
      return;
    }
    const defaults = buildDefaultShopProductSeo({
      name: name.trim(),
      slug: resolvedSlug,
      sku: sku.trim() || null,
      category: categoryName,
      brand: brand.trim() || null,
      model: model.trim() || null,
      shortDescription: shortDescription.trim() || null,
      fullDescription: fullDescription.trim() || null,
      imageUrl: mainGalleryImg?.url || null,
      ogImageUrl: ogImageUrl.trim() || null,
      price: Number(price || 0),
      discountPrice: discountPrice.trim() ? Number(discountPrice) : null,
      showPublicPrice,
      specifications: {
        deviceCompatibility: deviceCompatibility.trim() || undefined,
      },
    });
    setSeoTitle(defaults.seoTitle);
    setSeoMetaDescription(defaults.seoMetaDescription);
    setSeoCanonicalUrl(defaults.seoCanonicalUrl);
    setOgTitle(defaults.ogTitle);
    setOgDescription(defaults.ogDescription);
    if (!ogImageUrl.trim() && mainGalleryImg?.url) {
      setOgImageUrl(mainGalleryImg.url);
    }
    setAeoDirectAnswer(defaults.aeoDirectAnswer);
    if (!focusKeyword.trim()) {
      setFocusKeyword([brand.trim(), model.trim() || name.trim()].filter(Boolean).join(' ').trim());
    }
    toast.success('Generated SEO & AEO defaults from product details');
  };

  const advisorySeo = validateShopProductSeoAeo({
    name: name.trim() || 'Product Preview',
    slug: resolvedSlug,
    sku: sku.trim() || null,
    category: categoryName,
    brand: brand.trim() || null,
    model: model.trim() || null,
    shortDescription: shortDescription.trim() || null,
    imageUrl: mainGalleryImg?.url || null,
    galleryImages,
    seoTitle: seoTitle.trim() || null,
    seoMetaDescription: seoMetaDescription.trim() || null,
    focusKeyword: focusKeyword.trim() || null,
    ogImageUrl: ogImageUrl.trim() || mainGalleryImg?.url || null,
    aeoDirectAnswer: aeoDirectAnswer.trim() || null,
    aeoFaqs,
    specifications: {
      deviceCompatibility: deviceCompatibility.trim() || undefined,
      qualityGrade: qualityGrade.trim() || undefined,
      items: specItems,
    },
  });

  const serpTitlePreview = seoTitle.trim() || `${name.trim() || 'Product Title'} | MTS Lab Kathmandu`;
  const serpUrlPreview = seoCanonicalUrl.trim() || `${SITE_URL}/shop/${resolvedSlug}`;
  const serpDescPreview =
    seoMetaDescription.trim() ||
    shortDescription.trim() ||
    'Genuine smartphone components and accessories inspected at MTS Lab New Road, Kathmandu.';
  const socialImagePreview = resolveAbsoluteSeoImageUrl(ogImageUrl.trim() || mainGalleryImg?.url);

  const tabs: Array<{ id: FormTab; label: string; icon: React.ComponentType<any> }> = [
    { id: 'basic', label: 'Basic Info', icon: FileText },
    { id: 'images', label: `Images (${galleryImages.length})`, icon: Images },
    { id: 'specs', label: 'Specifications', icon: SlidersHorizontal },
    { id: 'pricing', label: 'Price & Stock', icon: DollarSign },
    { id: 'seo', label: 'SEO & AEO', icon: SearchCheck },
  ];

  return (
    <Dialog open={open} onOpenChange={(val) => !submitting && onOpenChange(val)}>
      <DialogContent className="w-[calc(100vw-24px)] max-w-4xl max-h-[92dvh] flex flex-col p-0 overflow-hidden rounded-3xl border border-[var(--border-default)] bg-[var(--modal-surface)]">
        <DialogHeader className="px-5 py-4 border-b border-[var(--border-default)] bg-[var(--surface-secondary)] shrink-0">
          <DialogTitle className="text-base sm:text-lg font-extrabold text-[var(--text-primary)]">
            {isEditing ? `Edit Product · ${product?.name}` : 'Add New Shop Product'}
          </DialogTitle>
          <DialogDescription className="text-xs text-[var(--text-muted)]">
            {capabilities.canPublishProducts
              ? 'Manage storefront details, media gallery, flexible specifications, and publishing status.'
              : 'Add or update product details and images. Publishing and archival require Admin approval.'}
          </DialogDescription>
        </DialogHeader>

        {/* Section Tabs */}
        <div className="px-5 pt-3 pb-2 border-b border-[var(--border-subtle)] bg-[var(--surface-primary)] flex items-center gap-1.5 overflow-x-auto shrink-0">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold transition-colors whitespace-nowrap cursor-pointer',
                  active
                    ? 'bg-[var(--nav-active-bg)] text-[var(--nav-active-text)] border border-[var(--nav-active-border)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]'
                )}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} className="flex-1 flex flex-col min-h-0">
          <div className="flex-1 overflow-y-auto p-5 space-y-5">
            {activeTab === 'basic' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="shop-prod-name" className="text-xs font-bold">
                      Product Title <span className="text-rose-500">*</span>
                    </Label>
                    <Input
                      id="shop-prod-name"
                      value={name}
                      onChange={(e) => handleNameChange(e.target.value)}
                      placeholder="e.g. iPhone 15 Pro OLED Original Display Assembly"
                      className="rounded-xl h-10"
                      required
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-slug" className="text-xs font-bold">
                      Unique Product Slug
                    </Label>
                    <div className="flex gap-1.5">
                      <Input
                        id="shop-prod-slug"
                        value={slug}
                        onChange={(e) => {
                          setSlugTouched(true);
                          setSlug(slugifyShopText(e.target.value));
                        }}
                        placeholder="iphone-15-pro-oled-display"
                        className="rounded-xl h-10 font-mono text-xs"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="icon"
                        onClick={() => {
                          setSlugTouched(false);
                          setSlug(slugifyShopText(name));
                        }}
                        title="Regenerate slug from title"
                        className="h-10 w-10 rounded-xl shrink-0 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-sku" className="text-xs font-bold">
                      SKU / Product Code
                    </Label>
                    <Input
                      id="shop-prod-sku"
                      value={sku}
                      onChange={(e) => setSku(e.target.value)}
                      placeholder="e.g. MTS-DISP-IP15P"
                      className="rounded-xl h-10 font-mono text-xs uppercase"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-category" className="text-xs font-bold">
                      Category
                    </Label>
                    <select
                      id="shop-prod-category"
                      value={categoryId}
                      onChange={(e) => handleCategoryChange(e.target.value)}
                      className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                    >
                      <option value="">{categoryName || 'General'}</option>
                      {categories.map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                          {cat.status !== 'ACTIVE' ? ` (${cat.status})` : ''}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-status" className="text-xs font-bold">
                      Product Status
                    </Label>
                    {capabilities.canPublishProducts ? (
                      <select
                        id="shop-prod-status"
                        value={status}
                        onChange={(e) => setStatus(e.target.value as ShopProductStatus)}
                        className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                      >
                        {(['DRAFT', 'PUBLISHED', 'UNPUBLISHED', 'ARCHIVED'] as ShopProductStatus[]).map((st) => (
                          <option key={st} value={st}>
                            {SHOP_PRODUCT_STATUS_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-secondary)] px-3 flex items-center justify-between text-xs">
                        <span className="font-bold text-[var(--text-primary)]">
                          {SHOP_PRODUCT_STATUS_LABELS[status]}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)]">Admin approval required</span>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-brand" className="text-xs font-bold">
                      Brand
                    </Label>
                    <Input
                      id="shop-prod-brand"
                      value={brand}
                      onChange={(e) => setBrand(e.target.value)}
                      placeholder="e.g. Apple, Samsung, Anker"
                      className="rounded-xl h-10"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-model" className="text-xs font-bold">
                      Model
                    </Label>
                    <Input
                      id="shop-prod-model"
                      value={model}
                      onChange={(e) => setModel(e.target.value)}
                      placeholder="e.g. iPhone 15 Pro / A2848"
                      className="rounded-xl h-10"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="shop-prod-short-desc" className="text-xs font-bold">
                    Short Description
                  </Label>
                  <Textarea
                    id="shop-prod-short-desc"
                    value={shortDescription}
                    onChange={(e) => setShortDescription(e.target.value)}
                    placeholder="Concise summary for catalog cards and search previews..."
                    rows={2}
                    className="rounded-xl resize-y"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="shop-prod-full-desc" className="text-xs font-bold">
                    Full Description
                  </Label>
                  <Textarea
                    id="shop-prod-full-desc"
                    value={fullDescription}
                    onChange={(e) => setFullDescription(e.target.value)}
                    placeholder="Detailed engineering overview, installation notes, and key highlights..."
                    rows={4}
                    className="rounded-xl resize-y"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="flex items-center justify-between p-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
                    <div>
                      <p className="text-xs font-bold text-[var(--text-primary)]">Featured Product</p>
                      <p className="text-[11px] text-[var(--text-muted)]">Highlight in storefront featured slots</p>
                    </div>
                    <Switch checked={isFeatured} onCheckedChange={setIsFeatured} />
                  </div>
                  <div className="flex items-center justify-between p-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
                    <div>
                      <p className="text-xs font-bold text-[var(--text-primary)]">Popular / Best Seller</p>
                      <p className="text-[11px] text-[var(--text-muted)]">Display best-seller badge on catalog</p>
                    </div>
                    <Switch checked={isBestSeller} onCheckedChange={setIsBestSeller} />
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'images' && (
              <div className="space-y-4">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  multiple
                  className="hidden"
                  onChange={handleFileUploadChange}
                />

                <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl border border-dashed border-[var(--border-default)] bg-[var(--surface-secondary)]">
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      Product Main & Gallery Images
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Supports JPG, PNG, WEBP, GIF up to 5MB. Automatically optimized on upload.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={openMediaLibraryPicker}
                      className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
                    >
                      <Images className="w-3.5 h-3.5" />
                      {showMediaPicker ? 'Hide Library' : 'Choose from Library'}
                    </Button>
                    <Button
                      type="button"
                      variant="accent"
                      size="sm"
                      disabled={uploadingImage}
                      onClick={() => {
                        replaceTargetIdxRef.current = null;
                        fileInputRef.current?.click();
                      }}
                      className="rounded-xl h-9 text-xs font-bold gap-1.5 cursor-pointer"
                    >
                      {uploadingImage ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                      {uploadingImage ? 'Uploading...' : 'Upload Images'}
                    </Button>
                  </div>
                </div>

                {showMediaPicker && (
                  <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-3 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[var(--text-primary)]">Select from Media Library</span>
                      {loadingLibrary && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--text-muted)]" />}
                    </div>
                    {!loadingLibrary && libraryAssets.length === 0 ? (
                      <p className="text-xs text-[var(--text-muted)] py-3 text-center">
                        No media assets found in library yet. Upload an image above to add it.
                      </p>
                    ) : (
                      <div className="grid grid-cols-3 sm:grid-cols-5 md:grid-cols-6 gap-2 max-h-48 overflow-y-auto pr-1">
                        {libraryAssets.map((asset) => {
                          const alreadyAdded = galleryImages.some((g) => g.url === asset.url);
                          return (
                            <button
                              key={asset.id}
                              type="button"
                              onClick={() => addMediaFromLibrary(asset)}
                              className={cn(
                                'relative aspect-square rounded-xl border overflow-hidden bg-[var(--surface-primary)] group cursor-pointer',
                                alreadyAdded
                                  ? 'border-[var(--accent-primary)] ring-2 ring-[var(--accent-primary)]/30'
                                  : 'border-[var(--border-default)] hover:border-[var(--accent-primary)]'
                              )}
                              title={asset.fileName || asset.altText || 'Select image'}
                            >
                              <img
                                src={asset.url}
                                alt={asset.altText || asset.fileName || 'Library image'}
                                className="w-full h-full object-cover"
                              />
                              {alreadyAdded && (
                                <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[var(--accent-primary)] text-white flex items-center justify-center">
                                  <Check className="w-3 h-3" />
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}

                {galleryImages.length === 0 ? (
                  <div className="py-10 rounded-2xl border border-dashed border-[var(--border-default)] text-center space-y-2">
                    <ImageIcon className="w-9 h-9 mx-auto text-[var(--text-muted)] opacity-50" />
                    <p className="text-xs font-semibold text-[var(--text-secondary)]">No images added yet</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Upload a main product image and any additional gallery photos.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {galleryImages.map((img, idx) => (
                      <div
                        key={img.id || `${img.url}-${idx}`}
                        className="p-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] flex flex-col sm:flex-row gap-3 items-start"
                      >
                        <div className="relative w-full sm:w-24 h-36 sm:h-24 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)] overflow-hidden shrink-0">
                          <img
                            src={img.url}
                            alt={img.altText || name || 'Product preview'}
                            className="w-full h-full object-contain p-1"
                          />
                          {img.isMain && (
                            <Badge className="absolute top-1.5 left-1.5 bg-[var(--accent-primary)] text-white text-[9px] font-bold px-1.5 py-0 rounded-md">
                              Main
                            </Badge>
                          )}
                        </div>

                        <div className="flex-1 min-w-0 w-full space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div className="space-y-1">
                              <Label className="text-[11px] font-bold text-[var(--text-muted)]">Alt Text</Label>
                              <Input
                                value={img.altText || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setGalleryImages((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, altText: val } : item))
                                  );
                                }}
                                placeholder="Describe image for accessibility & SEO"
                                className="h-8 text-xs rounded-lg"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[11px] font-bold text-[var(--text-muted)]">Optional Caption</Label>
                              <Input
                                value={img.caption || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setGalleryImages((prev) =>
                                    prev.map((item, i) => (i === idx ? { ...item, caption: val } : item))
                                  );
                                }}
                                placeholder="Optional display caption"
                                className="h-8 text-xs rounded-lg"
                              />
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                            {!img.isMain && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setMainImage(idx)}
                                className="h-7 px-2.5 text-[11px] rounded-lg font-semibold gap-1 cursor-pointer"
                              >
                                <Star className="w-3 h-3" /> Set as Main
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                replaceTargetIdxRef.current = idx;
                                fileInputRef.current?.click();
                              }}
                              className="h-7 px-2.5 text-[11px] rounded-lg font-semibold cursor-pointer"
                            >
                              Replace
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              disabled={idx === 0}
                              onClick={() => moveImage(idx, -1)}
                              title="Move up"
                              className="h-7 w-7 rounded-lg cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="icon"
                              disabled={idx === galleryImages.length - 1}
                              onClick={() => moveImage(idx, 1)}
                              title="Move down"
                              className="h-7 w-7 rounded-lg cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => removeImage(idx)}
                              className="h-7 px-2 text-[11px] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-lg ml-auto cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 mr-1" /> Remove
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {activeTab === 'specs' && (
              <div className="space-y-4">
                <p className="text-xs text-[var(--text-muted)]">
                  All specification fields are optional — fill only what applies to this product.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="shop-spec-compat" className="text-xs font-bold">
                      Device Compatibility
                    </Label>
                    <Input
                      id="shop-spec-compat"
                      value={deviceCompatibility}
                      onChange={(e) => setDeviceCompatibility(e.target.value)}
                      placeholder="e.g. iPhone 15 Pro (A2848, A3101)"
                      className="rounded-xl h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="shop-spec-condition" className="text-xs font-bold">
                      Product Condition
                    </Label>
                    <Input
                      id="shop-spec-condition"
                      value={condition}
                      onChange={(e) => setCondition(e.target.value)}
                      placeholder="e.g. Brand New / Original Pull"
                      className="rounded-xl h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="shop-spec-grade" className="text-xs font-bold">
                      Quality or Grade
                    </Label>
                    <Input
                      id="shop-spec-grade"
                      value={qualityGrade}
                      onChange={(e) => setQualityGrade(e.target.value)}
                      placeholder="e.g. Service Pack / Soft OLED / OEM"
                      className="rounded-xl h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="shop-spec-pkg" className="text-xs font-bold">
                      Package Contents
                    </Label>
                    <Input
                      id="shop-spec-pkg"
                      value={packageContents}
                      onChange={(e) => setPackageContents(e.target.value)}
                      placeholder="e.g. Display module + waterproof adhesive"
                      className="rounded-xl h-10"
                    />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="shop-spec-warranty" className="text-xs font-bold">
                      Warranty Information (Optional — only when applicable)
                    </Label>
                    <Input
                      id="shop-spec-warranty"
                      value={warrantyInfo}
                      onChange={(e) => setWarrantyInfo(e.target.value)}
                      placeholder="Leave blank if no warranty applies, or specify exact terms"
                      className="rounded-xl h-10"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="shop-spec-tech" className="text-xs font-bold">
                    Technical Details
                  </Label>
                  <Textarea
                    id="shop-spec-tech"
                    value={technicalDetails}
                    onChange={(e) => setTechnicalDetails(e.target.value)}
                    placeholder="Additional technical measurements, voltages, connector types..."
                    rows={3}
                    className="rounded-xl resize-y"
                  />
                </div>

                {/* Flexible Custom Specification Rows */}
                <div className="space-y-2.5 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-[var(--text-primary)]">Custom Specifications</p>
                      <p className="text-[11px] text-[var(--text-muted)]">Add structured name/value specification pairs</p>
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={addSpecRow}
                      className="rounded-xl h-8 text-xs font-bold gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Row
                    </Button>
                  </div>

                  {specItems.map((row) => (
                    <div key={row.id} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-center">
                      <Input
                        value={row.name}
                        onChange={(e) => updateSpecRow(row.id, 'name', e.target.value)}
                        placeholder="Specification name (e.g. Refresh Rate)"
                        className="rounded-xl h-9 text-xs"
                      />
                      <Input
                        value={row.value}
                        onChange={(e) => updateSpecRow(row.id, 'value', e.target.value)}
                        placeholder="Specification value (e.g. 120Hz ProMotion)"
                        className="rounded-xl h-9 text-xs"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeSpecRow(row.id)}
                        className="h-9 w-9 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        aria-label="Remove specification"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  ))}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="shop-spec-notes" className="text-xs font-bold">
                    Additional Product Notes
                  </Label>
                  <Textarea
                    id="shop-spec-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Internal handling notes or customer guidance..."
                    rows={2}
                    className="rounded-xl resize-y"
                  />
                </div>
              </div>
            )}

            {activeTab === 'pricing' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
                  <div>
                    <p className="text-xs font-bold text-[var(--text-primary)]">Show Public Display Price</p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Prices are shown for reference & enquiry only — no online checkout or cart is implied.
                    </p>
                  </div>
                  <Switch checked={showPublicPrice} onCheckedChange={setShowPublicPrice} />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-price" className="text-xs font-bold">
                      Display Price (NPR) {showPublicPrice ? '' : '(Optional)'}
                    </Label>
                    <Input
                      id="shop-prod-price"
                      type="number"
                      min="0"
                      step="0.01"
                      value={price}
                      onChange={(e) => setPrice(e.target.value)}
                      className="rounded-xl h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-discount" className="text-xs font-bold">
                      Discounted Display Price (Optional)
                    </Label>
                    <Input
                      id="shop-prod-discount"
                      type="number"
                      min="0"
                      step="0.01"
                      value={discountPrice}
                      onChange={(e) => setDiscountPrice(e.target.value)}
                      placeholder="Leave blank if none"
                      className="rounded-xl h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-price-label" className="text-xs font-bold">
                      Price Label
                    </Label>
                    <Input
                      id="shop-prod-price-label"
                      value={priceLabel}
                      onChange={(e) => setPriceLabel(e.target.value)}
                      placeholder="e.g. Starting from / Call for Bulk Rate / Enquire"
                      className="rounded-xl h-10"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-avail" className="text-xs font-bold">
                      Availability Status
                    </Label>
                    <select
                      id="shop-prod-avail"
                      value={availabilityStatus}
                      onChange={(e) => setAvailabilityStatus(e.target.value as ShopAvailabilityStatus)}
                      className="w-full h-10 rounded-xl border border-[var(--border-default)] bg-[var(--surface-primary)] px-3 text-sm text-[var(--text-primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                    >
                      {(Object.keys(SHOP_AVAILABILITY_LABELS) as ShopAvailabilityStatus[]).map((av) => (
                        <option key={av} value={av}>
                          {SHOP_AVAILABILITY_LABELS[av]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="p-3.5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-bold text-[var(--text-primary)]">Track Stock Quantity</p>
                      <p className="text-[11px] text-[var(--text-muted)]">Enable unit count tracking for this product</p>
                    </div>
                    <Switch checked={trackStock} onCheckedChange={setTrackStock} />
                  </div>
                  {trackStock && (
                    <div className="space-y-1.5 pt-1">
                      <Label htmlFor="shop-prod-stock" className="text-xs font-bold">
                        Available Stock Quantity
                      </Label>
                      <Input
                        id="shop-prod-stock"
                        type="number"
                        min="0"
                        step="1"
                        value={stockQuantity}
                        onChange={(e) => setStockQuantity(e.target.value)}
                        className="rounded-xl h-10 max-w-xs"
                      />
                    </div>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="shop-prod-enquiry-msg" className="text-xs font-bold">
                    Custom Enquiry Message
                  </Label>
                  <Textarea
                    id="shop-prod-enquiry-msg"
                    value={customEnquiryMessage}
                    onChange={(e) => setCustomEnquiryMessage(e.target.value)}
                    placeholder="e.g. Message our desk on WhatsApp to confirm fitting availability at Pakosadak lab."
                    rows={2}
                    className="rounded-xl resize-y"
                  />
                </div>
              </div>
            )}

            {activeTab === 'seo' && (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
                  <div className="space-y-0.5">
                    <p className="text-xs font-extrabold text-[var(--text-primary)]">
                      Search & Answer Engine Optimization
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Customize search metadata, Open Graph cards, indexing directives, and AEO FAQ answers.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleAutoGenerateSeo}
                    className="rounded-xl h-8 text-xs font-bold gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 text-cyan-500" />
                    Auto-Generate Defaults
                  </Button>
                </div>

                {/* Google SERP & Social Preview + Advisory Check Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                  <div className="lg:col-span-7 space-y-3">
                    <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-4 space-y-1.5">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)] flex items-center gap-1.5">
                        <Globe className="w-3 h-3 text-cyan-500" />
                        Live Google Search Snippet Preview
                      </p>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400 truncate font-mono">
                        {serpUrlPreview}
                      </p>
                      <p className="text-sm sm:text-base font-bold text-blue-700 dark:text-blue-400 leading-snug line-clamp-2">
                        {serpTitlePreview}
                      </p>
                      <p className="text-xs text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                        {serpDescPreview}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] p-3 flex items-center gap-3">
                      <div className="w-16 h-16 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-secondary)] overflow-hidden shrink-0">
                        <img
                          src={socialImagePreview}
                          alt={name || 'Social preview'}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                          Open Graph Social Share Card
                        </p>
                        <p className="text-xs font-bold text-[var(--text-primary)] truncate">
                          {ogTitle.trim() || serpTitlePreview}
                        </p>
                        <p className="text-[11px] text-[var(--text-secondary)] line-clamp-2">
                          {ogDescription.trim() || serpDescPreview}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="lg:col-span-5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)] p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-extrabold text-[var(--text-primary)]">
                        Advisory SEO / AEO Check
                      </span>
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] font-bold rounded-md px-2 py-0.5',
                          advisorySeo.severity === 'INFO'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                            : advisorySeo.severity === 'MEDIUM'
                            ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
                            : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                        )}
                      >
                        {advisorySeo.advisoryScore}/100 (Advisory Only)
                      </Badge>
                    </div>
                    {advisorySeo.issues.length === 0 ? (
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-300 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                        All advisory metadata & AEO checks look complete.
                      </p>
                    ) : (
                      <ul className="space-y-1 max-h-28 overflow-y-auto pr-1">
                        {advisorySeo.issues.map((issue, idx) => (
                          <li key={idx} className="text-[11px] text-[var(--text-secondary)] flex items-start gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
                            <span>{issue}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>

                {/* Core SEO Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5 sm:col-span-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="shop-prod-seo-title" className="text-xs font-bold">
                        SEO Title
                      </Label>
                      <span className="text-[10px] text-[var(--text-muted)] font-mono">
                        {seoTitle.length}/68 chars
                      </span>
                    </div>
                    <Input
                      id="shop-prod-seo-title"
                      value={seoTitle}
                      onChange={(e) => setSeoTitle(e.target.value)}
                      placeholder="Leave blank to use global product SEO template"
                      className="rounded-xl h-10"
                    />
                  </div>

                  <div className="space-y-1.5 sm:col-span-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor="shop-prod-seo-desc" className="text-xs font-bold">
                        Meta Description
                      </Label>
                      <span className="text-[10px] text-[var(--text-muted)] font-mono">
                        {seoMetaDescription.length}/158 chars
                      </span>
                    </div>
                    <Textarea
                      id="shop-prod-seo-desc"
                      value={seoMetaDescription}
                      onChange={(e) => setSeoMetaDescription(e.target.value)}
                      placeholder="Concise search snippet summarizing product, compatibility & MTS Lab enquiry..."
                      rows={2}
                      className="rounded-xl resize-y"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-focus-kw" className="text-xs font-bold">
                      Focus Keyword
                    </Label>
                    <Input
                      id="shop-prod-focus-kw"
                      value={focusKeyword}
                      onChange={(e) => setFocusKeyword(e.target.value)}
                      placeholder="e.g. iphone 15 pro oled display nepal"
                      className="rounded-xl h-10"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-sec-kw" className="text-xs font-bold">
                      Secondary Keywords
                    </Label>
                    <Input
                      id="shop-prod-sec-kw"
                      value={secondaryKeywords}
                      onChange={(e) => setSecondaryKeywords(e.target.value)}
                      placeholder="Comma-separated related terms"
                      className="rounded-xl h-10"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-canonical" className="text-xs font-bold">
                      Canonical URL Override (Optional)
                    </Label>
                    <Input
                      id="shop-prod-canonical"
                      value={seoCanonicalUrl}
                      onChange={(e) => setSeoCanonicalUrl(e.target.value)}
                      placeholder={`${SITE_URL}/shop/${resolvedSlug}`}
                      className="rounded-xl h-10 font-mono text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-og-img" className="text-xs font-bold">
                      Open Graph Image URL (Optional)
                    </Label>
                    <Input
                      id="shop-prod-og-img"
                      value={ogImageUrl}
                      onChange={(e) => setOgImageUrl(e.target.value)}
                      placeholder="Defaults to main product gallery image"
                      className="rounded-xl h-10 font-mono text-xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-og-title" className="text-xs font-bold">
                      Open Graph Title (Optional)
                    </Label>
                    <Input
                      id="shop-prod-og-title"
                      value={ogTitle}
                      onChange={(e) => setOgTitle(e.target.value)}
                      placeholder="Defaults to SEO Title"
                      className="rounded-xl h-10"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-og-desc" className="text-xs font-bold">
                      Open Graph Description (Optional)
                    </Label>
                    <Input
                      id="shop-prod-og-desc"
                      value={ogDescription}
                      onChange={(e) => setOgDescription(e.target.value)}
                      placeholder="Defaults to Meta Description"
                      className="rounded-xl h-10"
                    />
                  </div>
                </div>

                {/* Indexing directive */}
                <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-secondary)]">
                  <div>
                    <p className="text-xs font-bold text-[var(--text-primary)]">
                      Exclude from Search Indexing (noindex, nofollow)
                    </p>
                    <p className="text-[11px] text-[var(--text-muted)]">
                      Keeps this product accessible by direct URL while excluding it from search engines and sitemap.xml.
                    </p>
                  </div>
                  <Switch checked={noIndex} onCheckedChange={setNoIndex} />
                </div>

                {/* AEO Direct Answer & FAQs */}
                <div className="space-y-3 pt-2 border-t border-[var(--border-subtle)]">
                  <div className="space-y-1.5">
                    <Label htmlFor="shop-prod-aeo-answer" className="text-xs font-bold flex items-center gap-1.5">
                      <HelpCircle className="w-3.5 h-3.5 text-cyan-500" />
                      AEO Concise Product Summary (Direct Answer)
                    </Label>
                    <Textarea
                      id="shop-prod-aeo-answer"
                      value={aeoDirectAnswer}
                      onChange={(e) => setAeoDirectAnswer(e.target.value)}
                      placeholder="Clear factual answer describing compatibility, key highlights, and WhatsApp enquiry availability at MTS Lab Kathmandu..."
                      rows={3}
                      className="rounded-xl resize-y"
                    />
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-bold text-[var(--text-primary)]">
                          Product FAQs (Generates FAQPage Schema)
                        </p>
                        <p className="text-[11px] text-[var(--text-muted)]">
                          Only factual authored FAQs are rendered visibly on the product page and in structured JSON-LD.
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={addFaqRow}
                        className="rounded-xl h-8 text-xs font-bold gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add FAQ
                      </Button>
                    </div>

                    {aeoFaqs.map((faq) => (
                      <div
                        key={faq.id}
                        className="p-3 rounded-2xl border border-[var(--border-default)] bg-[var(--surface-primary)] space-y-2"
                      >
                        <div className="flex items-center gap-2">
                          <Input
                            value={faq.question}
                            onChange={(e) => updateFaqRow(faq.id, 'question', e.target.value)}
                            placeholder="Question (e.g. Which iPhone models support this display?)"
                            className="rounded-xl h-9 text-xs flex-1"
                          />
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => removeFaqRow(faq.id)}
                            className="h-9 w-9 rounded-xl text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 shrink-0 cursor-pointer"
                            aria-label="Remove FAQ"
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                        <Textarea
                          value={faq.answer}
                          onChange={(e) => updateFaqRow(faq.id, 'answer', e.target.value)}
                          placeholder="Accurate answer based strictly on product specifications and MTS Lab workshop policy..."
                          rows={2}
                          className="rounded-xl text-xs resize-y"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="px-5 py-3.5 border-t border-[var(--border-default)] bg-[var(--surface-secondary)] flex flex-col sm:flex-row gap-2 justify-end shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
              className="rounded-xl h-10 px-4 text-xs sm:text-sm font-bold cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="accent"
              disabled={submitting || uploadingImage}
              className="rounded-xl h-10 px-5 text-xs sm:text-sm font-bold gap-2 cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Check className="w-4 h-4" />
                  {isEditing ? 'Save Changes' : 'Create Product'}
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
