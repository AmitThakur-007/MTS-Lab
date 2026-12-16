import React, { useEffect, useState } from 'react';
import {
  getLocalWebpSource,
  optimizeImageUrl,
  type OptimizeImageOptions,
} from '@/lib/imageOptimization';

export interface SafeImageProps
  extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  src?: string | null;
  fallback?: React.ReactNode;
  optimize?: OptimizeImageOptions | false;
  useLocalWebp?: boolean;
}

export function SafeImage({
  src,
  fallback = null,
  optimize,
  useLocalWebp = false,
  alt = '',
  referrerPolicy = 'no-referrer',
  onError,
  ...rest
}: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  const normalizedSrc =
    typeof src === 'string' && src.trim()
      ? optimize === false
        ? src.trim()
        : optimizeImageUrl(src, optimize)
      : '';

  useEffect(() => {
    setFailed(false);
  }, [normalizedSrc]);

  if (!normalizedSrc || failed) {
    return <>{fallback}</>;
  }

  const webpSource = useLocalWebp ? getLocalWebpSource(src) : undefined;
  const imgElement = (
    <img
      {...rest}
      src={normalizedSrc}
      alt={alt}
      referrerPolicy={referrerPolicy}
      onError={(e) => {
        setFailed(true);
        onError?.(e);
      }}
    />
  );

  if (webpSource) {
    return (
      <picture className="contents">
        <source srcSet={webpSource} type="image/webp" />
        {imgElement}
      </picture>
    );
  }

  return imgElement;
}
