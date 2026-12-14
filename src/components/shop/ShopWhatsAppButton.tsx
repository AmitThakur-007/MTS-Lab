import React from 'react';
import { MessageCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  buildShopWhatsAppEnquiryPayload,
  type ShopEnquirySource,
  type ShopProductRecord,
  type ShopWhatsappSettingsConfig,
} from '@/types/shop';

interface ShopWhatsAppButtonProps {
  product: Pick<
    ShopProductRecord,
    'id' | 'name' | 'slug' | 'sku' | 'category' | 'customEnquiryMessage'
  >;
  source: ShopEnquirySource;
  label?: string;
  whatsappConfig?: Partial<ShopWhatsappSettingsConfig> | null;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function ShopWhatsAppButton({
  product,
  source,
  label,
  whatsappConfig,
  className,
  size = 'md',
}: ShopWhatsAppButtonProps) {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : undefined;

  const resolvedLabel = label || whatsappConfig?.ctaButtonLabel || 'Enquire on WhatsApp';

  const payload = buildShopWhatsAppEnquiryPayload({
    productName: product.name,
    productSlug: product.slug,
    productId: product.id,
    sku: product.sku,
    customEnquiryMessage: product.customEnquiryMessage,
    origin,
    whatsappNumber: whatsappConfig?.whatsappNumber,
    messageTemplate: whatsappConfig?.defaultMessageTemplate,
  });

  const handleTrackInitiation = () => {
    if (whatsappConfig?.enableInitiationTracking === false) {
      return;
    }
    try {
      if (typeof fetch !== 'function') return;
      void fetch('/api/public/shop/enquiries/track', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({
          productId: product.id,
          productTitle: product.name,
          productSlug: product.slug,
          productSku: product.sku || null,
          productUrl: payload.productUrl,
          categoryName: product.category || null,
          whatsappMessage: payload.message,
          source,
        }),
      }).catch(() => undefined);
    } catch {
      // Never block customer navigation to WhatsApp
    }
  };

  return (
    <a
      href={payload.whatsappUrl}
      target="_blank"
      rel="noopener noreferrer"
      onClick={handleTrackInitiation}
      className={cn(
        'inline-flex items-center justify-center gap-2 font-semibold rounded-xl transition-all duration-200 cursor-pointer select-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1E293B] dark:focus-visible:ring-[#CBD5E1] focus-visible:ring-offset-2 dark:focus-visible:ring-offset-[#090D16]',
        'bg-[#16a34a] hover:bg-[#15803d] dark:bg-[#25d366] dark:hover:bg-[#1fb958] text-white dark:text-[#081018] shadow-xs active:scale-[0.99]',
        size === 'sm' && 'min-h-[38px] px-3.5 py-2 text-xs',
        size === 'md' && 'min-h-[44px] px-4 py-2 text-xs sm:text-sm',
        size === 'lg' && 'min-h-[48px] px-5 py-3 text-sm sm:text-base rounded-2xl',
        className
      )}
    >
      <MessageCircle className={cn(size === 'lg' ? 'w-5 h-5' : 'w-4 h-4', 'shrink-0')} aria-hidden="true" />
      <span className="truncate">{resolvedLabel}</span>
    </a>
  );
}

