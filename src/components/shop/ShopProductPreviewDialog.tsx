import React, { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { formatNPR } from '@/lib/format';
import {
  SHOP_AVAILABILITY_LABELS,
  SHOP_PRODUCT_STATUS_LABELS,
  type ShopProductRecord,
} from '@/types/shop';
import {
  Package,
  ShieldCheck,
  MessageCircle,
  Tag,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Layers,
  Box,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { SafeImage } from '@/components/common/SafeImage';

interface ShopProductPreviewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  product: ShopProductRecord | null;
  onEdit?: (product: ShopProductRecord) => void;
}

export function ShopProductPreviewDialog({
  open,
  onOpenChange,
  product,
  onEdit,
}: ShopProductPreviewDialogProps) {
  const gallery = product?.galleryImages?.length
    ? product.galleryImages
    : product?.imageUrl
    ? [{ id: 'main', url: product.imageUrl, altText: product.name, sortOrder: 0, isMain: true }]
    : [];

  const [selectedImageUrl, setSelectedImageUrl] = useState<string>('');

  useEffect(() => {
    if (product) {
      const main = gallery.find((g) => g.isMain)?.url || gallery[0]?.url || product.imageUrl || '';
      setSelectedImageUrl(main);
    }
  }, [product, open]);

  if (!product) return null;

  const activeImg = gallery.find((g) => g.url === selectedImageUrl) || gallery[0];
  const specs = product.specifications || { items: [] };
  const hasWarranty = Boolean(specs.warrantyInfo && specs.warrantyInfo.trim());
  const isPublished = product.status === 'PUBLISHED';

  const statusTone =
    product.status === 'PUBLISHED'
      ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
      : product.status === 'DRAFT'
      ? 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
      : product.status === 'UNPUBLISHED'
      ? 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700'
      : 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-24px)] max-w-4xl max-h-[90dvh] flex flex-col p-0 overflow-hidden rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100">
        <DialogHeader className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-8">
            <div className="min-w-0">
              <DialogTitle className="text-base sm:text-lg font-extrabold text-zinc-900 dark:text-white truncate">
                Product Preview · {product.name}
              </DialogTitle>
              <DialogDescription className="text-xs text-zinc-500 dark:text-zinc-400">
                Slug: /{product.slug} {product.sku ? `· SKU: ${product.sku}` : ''}
              </DialogDescription>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className={cn('text-[11px] font-bold rounded-lg px-2.5 py-0.5', statusTone)}>
                {SHOP_PRODUCT_STATUS_LABELS[product.status]}
              </Badge>
              {onEdit && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    onOpenChange(false);
                    onEdit(product);
                  }}
                  className="rounded-xl h-8 text-xs font-bold border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 hover:bg-zinc-900 hover:text-white dark:hover:bg-white dark:hover:text-zinc-950 cursor-pointer"
                >
                  Edit Product
                </Button>
              )}
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!isPublished && (
            <div className="rounded-2xl border border-amber-300/70 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 px-4 py-3 flex items-start gap-3">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
                <span className="font-bold">Internal Preview Only:</span> This product is currently{' '}
                <span className="font-bold">{SHOP_PRODUCT_STATUS_LABELS[product.status]}</span> and is hidden from the public storefront until published.
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Gallery Column */}
            <div className="space-y-3">
              <div className="aspect-square rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 overflow-hidden flex items-center justify-center relative">
                <SafeImage
                  src={activeImg?.url}
                  optimize={{ width: 800 }}
                  alt={activeImg?.altText || product.name}
                  className="w-full h-full object-contain p-2"
                  fallback={
                    <div className="flex flex-col items-center gap-2 text-zinc-400 dark:text-zinc-500">
                      <Package className="w-12 h-12 opacity-40" />
                      <span className="text-xs font-medium">
                        {activeImg?.url ? 'Image unavailable' : 'No product image uploaded'}
                      </span>
                    </div>
                  }
                />
                {product.isFeatured && (
                  <Badge className="absolute top-3 left-3 bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 text-[10px] font-bold rounded-md">
                    Featured
                  </Badge>
                )}
              </div>

              {activeImg?.caption && (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 italic px-1">
                  {activeImg.caption}
                </p>
              )}

              {gallery.length > 1 && (
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2">
                  {gallery.map((img, idx) => (
                    <button
                      key={img.id || `${img.url}-${idx}`}
                      type="button"
                      onClick={() => setSelectedImageUrl(img.url)}
                      className={cn(
                        'aspect-square rounded-xl border overflow-hidden bg-zinc-50 dark:bg-zinc-900 transition-all cursor-pointer',
                        selectedImageUrl === img.url
                          ? 'border-zinc-950 dark:border-white ring-2 ring-zinc-950/20 dark:ring-white/25'
                          : 'border-zinc-200 dark:border-zinc-800 opacity-75 hover:opacity-100'
                      )}
                    >
                      <SafeImage
                        src={img.url}
                        optimize={{ width: 200 }}
                        alt={img.altText || product.name}
                        className="w-full h-full object-cover"
                        fallback={<Package className="w-5 h-5 text-zinc-400 opacity-50 mx-auto my-auto" />}
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Details Column */}
            <div className="space-y-4 min-w-0">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline" className="text-[11px] font-bold rounded-lg border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300">
                    {product.category || 'Uncategorized'}
                  </Badge>
                  {product.brand && (
                    <Badge variant="secondary" className="text-[11px] font-semibold rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200">
                      {product.brand}
                    </Badge>
                  )}
                  {product.model && (
                    <Badge variant="secondary" className="text-[11px] font-semibold rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-800 dark:text-zinc-200">
                      {product.model}
                    </Badge>
                  )}
                </div>
                <h2 className="text-xl sm:text-2xl font-black text-zinc-900 dark:text-white tracking-tight leading-snug">
                  {product.name}
                </h2>
                {product.shortDescription && (
                  <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    {product.shortDescription}
                  </p>
                )}
              </div>

              {/* Price & Availability Card */}
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/90 p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                      Display Pricing (Enquiry Catalog)
                    </p>
                    {product.showPublicPrice ? (
                      <div className="flex items-baseline gap-2 flex-wrap mt-1">
                        <span className="text-2xl font-black text-zinc-950 dark:text-white">
                          {formatNPR(product.discountPrice && product.discountPrice > 0 ? product.discountPrice : product.price)}
                        </span>
                        {product.discountPrice && product.discountPrice > 0 && product.discountPrice < product.price && (
                          <span className="text-xs line-through text-zinc-400 dark:text-zinc-500 font-semibold">
                            {formatNPR(product.price)}
                          </span>
                        )}
                        {product.priceLabel && (
                          <span className="text-xs font-semibold text-zinc-600 dark:text-zinc-300">
                            · {product.priceLabel}
                          </span>
                        )}
                      </div>
                    ) : (
                      <p className="text-base font-extrabold text-zinc-900 dark:text-white mt-1">
                        {product.priceLabel || 'Enquire for Price'}
                      </p>
                    )}
                  </div>

                  <Badge
                    variant="outline"
                    className={cn(
                      'text-[11px] font-bold rounded-lg shrink-0',
                      product.availabilityStatus === 'OUT_OF_STOCK'
                        ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
                    )}
                  >
                    {SHOP_AVAILABILITY_LABELS[product.availabilityStatus]}
                  </Badge>
                </div>

                {product.trackStock && (
                  <div className="text-xs text-zinc-600 dark:text-zinc-300 flex items-center gap-1.5">
                    <Box className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500" />
                    <span>Stock recorded: <strong className="text-zinc-900 dark:text-white">{product.stockQuantity} units</strong></span>
                  </div>
                )}

                <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                  <span className="flex items-center gap-1.5">
                    <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                    <span>{product.customEnquiryMessage || 'Enquire via WhatsApp or in-store visit (no online checkout).'}</span>
                  </span>
                </div>
              </div>

              {(product.fullDescription || product.description) && (
                <div className="space-y-1.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
                    Full Description
                  </h4>
                  <p className="text-xs sm:text-sm text-zinc-700 dark:text-zinc-300 whitespace-pre-line leading-relaxed">
                    {product.fullDescription || product.description}
                  </p>
                </div>
              )}

              {/* Structured Specifications */}
              {(specs.items?.length > 0 ||
                specs.deviceCompatibility ||
                specs.condition ||
                specs.qualityGrade ||
                specs.packageContents ||
                specs.technicalDetails ||
                hasWarranty ||
                specs.notes) && (
                <div className="space-y-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5" />
                    Specifications & Technical Details
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {specs.deviceCompatibility && (
                      <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                        <span className="text-[10px] font-bold uppercase text-zinc-500 dark:text-zinc-400 block">Compatibility</span>
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">{specs.deviceCompatibility}</span>
                      </div>
                    )}
                    {specs.condition && (
                      <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                        <span className="text-[10px] font-bold uppercase text-zinc-500 dark:text-zinc-400 block">Condition</span>
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">{specs.condition}</span>
                      </div>
                    )}
                    {specs.qualityGrade && (
                      <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                        <span className="text-[10px] font-bold uppercase text-zinc-500 dark:text-zinc-400 block">Quality / Grade</span>
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">{specs.qualityGrade}</span>
                      </div>
                    )}
                    {specs.packageContents && (
                      <div className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800">
                        <span className="text-[10px] font-bold uppercase text-zinc-500 dark:text-zinc-400 block">Package Contents</span>
                        <span className="font-semibold text-zinc-900 dark:text-zinc-100">{specs.packageContents}</span>
                      </div>
                    )}
                    {hasWarranty && (
                      <div className="p-2.5 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 sm:col-span-2 flex items-start gap-2">
                        <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                        <div>
                          <span className="text-[10px] font-bold uppercase text-emerald-700 dark:text-emerald-400 block">Warranty</span>
                          <span className="font-semibold text-zinc-900 dark:text-zinc-100">{specs.warrantyInfo}</span>
                        </div>
                      </div>
                    )}
                    {specs.items?.map((spec) => (
                      <div
                        key={spec.id}
                        className="p-2.5 rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-2"
                      >
                        <span className="text-zinc-500 dark:text-zinc-400 font-medium truncate">{spec.name}</span>
                        <span className="font-bold text-zinc-900 dark:text-zinc-100 text-right">{spec.value}</span>
                      </div>
                    ))}
                  </div>
                  {specs.technicalDetails && (
                    <p className="text-xs text-zinc-700 dark:text-zinc-300 bg-zinc-50 dark:bg-zinc-900 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 whitespace-pre-line">
                      {specs.technicalDetails}
                    </p>
                  )}
                  {specs.notes && (
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 italic px-1">
                      Note: {specs.notes}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
